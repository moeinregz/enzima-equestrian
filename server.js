import express from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ObjectId } from 'mongodb';
import { demoProducts, escapeHtml, exportProduct, orderInput, partners, productInput, requiredText, RequestError, validSku } from './lib/catalog.js';
import { taxonomy } from './public/taxonomy.js';
import { stories } from './lib/journal.js';
import { database } from './lib/database.js';
import { gateway, markPaid, paymentConfig } from './lib/payment.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '24kb' }));
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  next();
});
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function origin() {
  const value = process.env.SITE_URL || (process.env.NODE_ENV !== 'production' ? 'http://localhost:3000' : '');
  if (!value) throw new RequestError(503, 'آدرس اصلی فروشگاه تنظیم نشده است.');
  const url = new URL(value);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new RequestError(503, 'آدرس اصلی فروشگاه باید HTTPS باشد.');
  }
  return url.origin;
}

function admin(req, _res, next) {
  const token = process.env.ADMIN_TOKEN;
  if (!token || token.length < 32) throw new RequestError(503, 'دسترسی مدیریت تنظیم نشده است.');
  const hash = value => createHash('sha256').update(value).digest();
  if (!timingSafeEqual(hash(req.get('Authorization') || ''), hash('Bearer ' + token))) {
    throw new RequestError(401, 'کلید مدیریت معتبر نیست.');
  }
  next();
}

async function listProducts(filter = {}) {
  const { products } = await database();
  return products.find(filter, { projection: { _id: 0 } }).sort({ id: 1 }).toArray();
}

app.get('/api/catalog', async (_req, res) => {
  const demo = !process.env.MONGODB_URI;
  let payment;
  if (!demo) {
    try { payment = paymentConfig(); }
    catch (error) {
      if (!(error instanceof RequestError)) throw error;
      console.error('Payment configuration:', error.message);
    }
  }
  res.json({
    products: demo ? demoProducts : await listProducts({ active: true }),
    demo, checkout: Boolean(payment), shipping: payment?.shipping ?? null
  });
});

app.get('/api/journal', (_req, res) => res.json({ stories }));

const reviewCookie = 'enzima_buyer';
const reviewWindow = 90 * 24 * 60 * 60 * 1000;
const buyerHash = token => createHash('sha256').update(token).digest('hex');
const readBuyer = req => req.get('Cookie')?.match(/(?:^|;\s*)enzima_buyer=([a-f0-9]{64})(?=;|$)/)?.[1];
const sandboxReviews = () => process.env.ZARINPAL_SANDBOX === 'true';

async function reviewableOrder({ orders, comments }, token) {
  if (!token) return null;
  return orders.aggregate([
    { $match: { buyerHash: buyerHash(token), status: 'paid', sandbox: sandboxReviews(),
      paidAt: { $gte: new Date(Date.now() - reviewWindow) } } },
    { $sort: { paidAt: -1 } },
    { $lookup: { from: comments.collectionName, localField: '_id', foreignField: 'orderId', as: 'reviews' } },
    { $match: { 'reviews.0': { $exists: false } } },
    { $limit: 1 },
    { $project: { _id: 1 } }
  ]).next();
}

app.get('/api/comments', async (req, res) => {
  if (!process.env.MONGODB_URI) return res.json({ enabled: false, canReview: false, comments: [] });
  const db = await database();
  const [published, order] = await Promise.all([
    db.comments.find({ status: 'approved', verifiedPurchase: true, sandbox: sandboxReviews() }, {
      projection: { _id: 0, name: 1, text: 1, createdAt: 1 }
    }).sort({ createdAt: -1, _id: -1 }).limit(50).toArray(),
    reviewableOrder(db, readBuyer(req))
  ]);
  res.json({ enabled: true, canReview: Boolean(order), order: order?._id, comments: published });
});

app.post('/api/comments', async (req, res) => {
  const token = readBuyer(req);
  if (!token) throw new RequestError(403, 'ثبت نظر برای خریداران تأییدشده امکان‌پذیر است.');
  const id = req.body?.order;
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) throw new RequestError(400, 'سفارش نامعتبر است.');
  const name = requiredText(req.body?.name, 2, 60);
  const text = requiredText(req.body?.text, 5, 1200);
  const { orders, comments } = await database();
  const order = await orders.findOne({ _id: new ObjectId(id), buyerHash: buyerHash(token), status: 'paid',
    sandbox: sandboxReviews(), paidAt: { $gte: new Date(Date.now() - reviewWindow) } }, { projection: { _id: 1 } });
  if (!order) throw new RequestError(403, 'سفارش پرداخت‌شده‌ای برای ثبت این نظر یافت نشد.');
  try {
    await comments.insertOne({ orderId: order._id, verifiedPurchase: true, sandbox: sandboxReviews(),
      name, text, status: 'pending', createdAt: new Date() });
  } catch (error) {
    if (error.code === 11000) throw new RequestError(409, 'برای این خرید قبلاً نظر ثبت شده است.');
    throw error;
  }
  res.status(201).json({ pending: true });
});

app.get('/api/admin/comments', admin, async (req, res) => {
  const status = req.query.status ?? 'pending';
  if (!['pending', 'approved', 'rejected'].includes(status)) throw new RequestError(400, 'وضعیت دیدگاه نامعتبر است.');
  const { comments } = await database();
  res.json(await comments.find({ status, verifiedPurchase: true, sandbox: sandboxReviews() }).sort({ createdAt: -1, _id: -1 }).limit(50).toArray());
});

app.patch('/api/admin/comments/:id', admin, async (req, res) => {
  const { id } = req.params;
  const { status, previous } = req.body ?? {};
  if (!/^[a-f0-9]{24}$/.test(id) || !['approved', 'rejected'].includes(status) ||
    !['pending', 'approved', 'rejected'].includes(previous)) {
    throw new RequestError(400, 'درخواست بررسی دیدگاه نامعتبر است.');
  }
  const { comments } = await database();
  const result = await comments.updateOne({ _id: new ObjectId(id), status: previous, verifiedPurchase: true, sandbox: sandboxReviews() },
    { $set: { status, moderatedAt: new Date() } });
  if (!result.matchedCount) throw new RequestError(409, 'دیدگاه تغییر کرده است. فهرست را دوباره بارگیری کنید.');
  res.json({ status });
});

app.get('/api/admin/products', admin, async (_req, res) => res.json(await listProducts()));
app.put('/api/admin/products/:id', admin, async (req, res) => {
  const product = productInput({ ...req.body, id: req.params.id });
  const { products } = await database();
  if (req.body.create === true) {
    await products.insertOne({ ...product, version: 1, updatedAt: new Date() });
    return res.status(201).json(product);
  }
  const { version } = req.body;
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new RequestError(400, 'فهرست محصولات را دوباره بارگیری کنید.');
  }
  const updated = await products.updateOne(
    { id: product.id, version },
    { $set: { ...product, updatedAt: new Date() }, $inc: { version: 1 } }
  );
  if (!updated.matchedCount) throw new RequestError(409, 'محصول تغییر کرده است. فهرست را دوباره بارگیری کنید.');
  res.json(product);
});

app.get('/api/admin/orders', admin, async (_req, res) => {
  const { orders } = await database();
  res.json(await orders.find({}, { projection: { authority: 0, buyerHash: 0 } }).sort({ createdAt: -1 }).limit(50).toArray());
});

app.get('/api/feeds/:partner', async (req, res) => {
  if (!partners.includes(req.params.partner)) throw new RequestError(404, 'سرویس یافت نشد.');
  const site = origin();
  const products = (await listProducts({ active: true })).map(p => exportProduct(p, site));
  res.json({ version: 1, partner: req.params.partner, products });
});

app.post('/api/admin/channels/:partner/:id', admin, async (req, res) => {
  const { partner, id } = req.params;
  if (!partners.includes(partner) || !validSku(id)) throw new RequestError(404, 'سرویس یا محصول یافت نشد.');
  const prefix = 'CHANNEL_' + partner.toUpperCase();
  const endpoint = process.env[prefix + '_URL'];
  const token = process.env[prefix + '_TOKEN'];
  if (!endpoint || !token) throw new RequestError(503, 'رابط واسط این سرویس تنظیم نشده است.');
  const target = new URL(endpoint);
  if (target.protocol !== 'https:' || target.username || target.password) throw new RequestError(503, 'نشانی واسط باید HTTPS باشد.');
  const { products } = await database();
  const product = await products.findOne({ id });
  if (!product) throw new RequestError(404, 'محصول یافت نشد.');
  const response = await fetch(target, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ version: 1, partner, product: exportProduct(product, origin()) })
  }).catch(() => null);
  if (!response?.ok) throw new RequestError(502, 'واسط ارسال محصول درخواست را نپذیرفت.');
  res.json({ acceptedByAdapter: true });
});

app.get('/product/:id', async (req, res) => {
  if (!validSku(req.params.id)) throw new RequestError(404, 'محصول یافت نشد.');
  const { products } = await database();
  const product = await products.findOne({ id: req.params.id, active: true });
  if (!product) throw new RequestError(404, 'محصول یافت نشد.');
  const exported = exportProduct(product, origin());
  const name = escapeHtml(product.name);
  const detail = escapeHtml(product.detail);
  const image = escapeHtml(exported.image_url);
  const structured = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Product', sku: product.id, name: product.name,
    description: product.detail, image: exported.image_url, category: exported.category,
    offers: { '@type': 'Offer', priceCurrency: 'IRR', price: exported.price, url: exported.url,
      availability: 'https://schema.org/' + (exported.available ? 'InStock' : 'OutOfStock') }
  }).replace(/</g, '\\u003c');
  res.type('html').send(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${name} | انسینا</title><link rel="canonical" href="${escapeHtml(exported.url)}"><link rel="stylesheet" href="/style.css">
    <script type="application/ld+json">${structured}</script><main class="wrap catalog"><article class="product detail-page"><img src="${image}" alt="${name}">
    <div class="product-copy"><h1>${name}</h1><p>${detail}</p><p class="price">${product.price.toLocaleString('fa-IR')} تومان</p>
    <p>${exported.available ? 'موجود' : 'ناموجود'}</p><a class="primary" href="/?product=${product.id}#products">مشاهده در فروشگاه</a></div></article></main></html>`);
});

app.post('/api/checkout', async (req, res) => {
  const config = paymentConfig();
  if (!config) throw new RequestError(503, 'درگاه پرداخت تنظیم نشده است.');
  const site = origin();
  const { items, customer } = orderInput(req.body || {});
  const db = await database();
  const records = await db.products.find({ id: { $in: items.map(item => item.id) }, active: true }).toArray();
  const lines = items.map(item => {
    const product = records.find(({ id }) => id === item.id);
    if (!product || product.stock < item.quantity) throw new RequestError(409, 'موجودی یکی از محصولات تغییر کرده است.');
    return { ...item, name: product.name, price: product.price };
  });
  const total = lines.reduce((sum, item) => sum + item.price * item.quantity, config.shipping);
  if (req.body.expectedTotal !== total) throw new RequestError(409, 'مبلغ سفارش تغییر کرده است. صفحه را دوباره بارگیری کنید.');
  const id = new ObjectId();
  const buyer = readBuyer(req) || randomBytes(32).toString('hex');
  await db.orders.insertOne({ _id: id, buyerHash: buyerHash(buyer), items: lines, customer, total, shipping: config.shipping, status: 'initiating', createdAt: new Date() });
  try {
    const result = await gateway(config, 'request', {
      amount: total * 10, currency: 'IRR', description: 'سفارش انسینا ' + id,
      callback_url: site + '/api/payment/callback?order=' + id
    });
    if (result.code !== 100 || !/^[a-zA-Z0-9]{10,100}$/.test(result.authority || '')) {
      throw new RequestError(502, 'درگاه پرداخت لینک معتبر برنگرداند.');
    }
    await db.orders.updateOne({ _id: id, status: 'initiating' }, { $set: { authority: result.authority, status: 'pending', sandbox: config.sandbox } });
    res.cookie(reviewCookie, buyer, {
      httpOnly: true, secure: new URL(site).protocol === 'https:', sameSite: 'lax', path: '/api', maxAge: reviewWindow
    });
    res.json({ redirect: config.payHost + '/pg/StartPay/' + result.authority, order: String(id) });
  } catch (error) {
    await db.orders.updateOne({ _id: id, status: 'initiating' }, { $set: { status: 'initiation_failed' } });
    throw error;
  }
});

app.get('/api/payment/status/:id', async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new RequestError(404, 'سفارش یافت نشد.');
  const { orders } = await database();
  const order = await orders.findOne({ _id: new ObjectId(req.params.id) }, { projection: { status: 1 } });
  if (!order) throw new RequestError(404, 'سفارش یافت نشد.');
  res.json({ paid: ['paid', 'paid_review'].includes(order.status) });
});

app.get('/api/payment/callback', async (req, res) => {
  const { order, Authority: authority, Status: status } = req.query;
  if (typeof order !== 'string' || !/^[a-f0-9]{24}$/.test(order) || typeof authority !== 'string' || !/^[a-zA-Z0-9]{10,100}$/.test(authority)) {
    return res.redirect(303, '/?payment=invalid');
  }
  const db = await database();
  const record = await db.orders.findOne({ _id: new ObjectId(order), authority });
  if (!record) return res.redirect(303, '/?payment=invalid');
  if (record.status === 'paid' || record.status === 'paid_review') return res.redirect(303, '/?payment=paid&order=' + order);
  if (status !== 'OK') return res.redirect(303, '/?payment=cancelled');
  const config = paymentConfig();
  if (!config || config.sandbox !== record.sandbox) throw new RequestError(503, 'تنظیمات درگاه سفارش تغییر کرده است.');
  const result = await gateway(config, 'verify', { authority, amount: record.total * 10 });
  if (![100, 101].includes(result.code)) return res.redirect(303, '/?payment=invalid');
  await markPaid(db, record, result.ref_id == null ? null : String(result.ref_id));
  res.redirect(303, '/?payment=paid&order=' + order);
});

app.get('/category/:category', (req, res, next) => {
  if (!Object.hasOwn(taxonomy, req.params.category)) return next();
  res.sendFile(fileURLToPath(new URL('./public/index.html', import.meta.url)));
});

app.use(express.static(fileURLToPath(new URL('./public/', import.meta.url))));
app.use((req, res) => res.status(404).json({ error: 'مسیر یافت نشد.' }));
app.use((error, _req, res, _next) => {
  if (error.code === 11000) return res.status(409).json({ error: 'شناسه قبلاً ثبت شده است.' });
  if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
  if (error.status === 400 || error.status === 413) return res.status(error.status).json({ error: 'بدنهٔ درخواست نامعتبر است.' });
  console.error(error.name, error.code);
  res.status(500).json({ error: 'خطای داخلی فروشگاه.' });
});

export default app;
if (process.argv[1] === fileURLToPath(import.meta.url) && !process.env.VERCEL) {
  app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
}
