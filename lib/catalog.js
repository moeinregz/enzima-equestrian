import { taxonomy, productPlacement } from '../public/taxonomy.js';

export const categories = Object.fromEntries(Object.entries(taxonomy).map(([id, entry]) => [id, entry.title]));
export const partners = ['torob', 'snappmarket', 'digikala', 'basalam'];
export const demoProducts = [
  { id: 'helmet', category: 'rider', subcategory: 'helmets', name: 'کلاه سوارکاری کلاسیک', detail: 'روکش مات و بند قابل تنظیم', price: 4250000 },
  { id: 'saddle', category: 'saddles', subcategory: 'new', name: 'زین چرمی انگلیسی', detail: 'چرم قهوه‌ای با نشیمن فرم‌دار', price: 18750000 },
  { id: 'supplement', category: 'care', subcategory: 'supplements', name: 'مکمل مراقبت از سم اسب', detail: 'مکمل تغذیه‌ای برای مراقبت روزانه از سم', price: 1680000 },
].map(product => ({ ...product, image: '/assets/' + product.id + '.webp', stock: 0, active: true }));

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const validSku = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,59}$/.test(value);

export function requiredText(value, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new RequestError(400, 'طول یکی از فیلدهای متنی نامعتبر است.');
  }
  return value.trim();
}

export function productInput(body) {
  const { id, category, price, stock, active } = body;
  const subcategory = body.subcategory || null;
  if (!validSku(id) || !Object.hasOwn(categories, category) ||
    !Number.isSafeInteger(price) || price < 100 || price > 100_000_000_000 ||
    !Number.isSafeInteger(stock) || stock < 0 || stock > 1_000_000 || typeof active !== 'boolean') {
    throw new RequestError(400, 'شناسه، دسته، قیمت، موجودی یا وضعیت نامعتبر است.');
  }
  if (subcategory !== null && (typeof subcategory !== 'string' || !Object.hasOwn(taxonomy[category].groups, subcategory))) {
    throw new RequestError(400, 'زیرگروه انتخاب‌شده به این دسته تعلق ندارد.');
  }
  const image = requiredText(body.image, 1, 1500);
  let externalImage;
  try { externalImage = new URL(image); } catch {}
  if (!/^\/assets\/[a-z\d_.-]+$/i.test(image) &&
    !(externalImage?.protocol === 'https:' && !externalImage.username && !externalImage.password)) {
    throw new RequestError(400, 'نشانی تصویر باید HTTPS یا مسیر معتبر assets باشد.');
  }
  return { id, category, subcategory, price, stock, active, image, name: requiredText(body.name, 2, 140), detail: requiredText(body.detail, 2, 3000) };
}

export function orderInput(body) {
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30) {
    throw new RequestError(400, 'اقلام سبد خرید نامعتبرند.');
  }
  const seen = new Set();
  for (const item of body.items) {
    if (!validSku(item?.id) || seen.has(item.id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      throw new RequestError(400, 'شناسه یا تعداد اقلام سبد خرید نامعتبر است.');
    }
    seen.add(item.id);
  }
  const phone = requiredText(body.phone, 11, 11).replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
  if (!/^09\d{9}$/.test(phone)) throw new RequestError(400, 'شمارهٔ همراه را با ۰۹ وارد کنید.');
  return { items: body.items.map(({ id, quantity }) => ({ id, quantity })), customer: {
    name: requiredText(body.name, 2, 100), phone, address: requiredText(body.address, 10, 500)
  }};
}

export function exportProduct(product, origin) {
  return {
    sku: product.id, title: product.name, description: product.detail,
    category: categories[productPlacement(product).category], price: product.price * 10, currency: 'IRR',
    stock: product.stock, available: product.active && product.stock > 0, active: product.active,
    url: new URL('/product/' + product.id, origin).href,
    image_url: new URL(product.image, origin).href
  };
}

export const escapeHtml = value => String(value).replace(/[&<>"']/g, symbol =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[symbol]);
