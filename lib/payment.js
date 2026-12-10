import { RequestError } from './catalog.js';

export function paymentConfig() {
  if (!process.env.ZARINPAL_MERCHANT_ID) return null;
  const sandbox = process.env.ZARINPAL_SANDBOX === 'true';
  const shipping = Number(process.env.SHIPPING_TOMAN);
  if (!process.env.SHIPPING_TOMAN || !Number.isSafeInteger(shipping) || shipping < 0 || shipping > 100_000_000) {
    throw new RequestError(503, 'هزینهٔ ارسال فروشگاه تنظیم نشده است.');
  }
  return {
    shipping, sandbox, merchant: process.env.ZARINPAL_MERCHANT_ID,
    apiHost: sandbox ? 'https://sandbox.zarinpal.com' : 'https://api.zarinpal.com',
    payHost: sandbox ? 'https://sandbox.zarinpal.com' : 'https://www.zarinpal.com'
  };
}

export async function gateway(config, operation, fields) {
  let response;
  try {
    response = await fetch(config.apiHost + '/pg/v4/payment/' + operation + '.json', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ merchant_id: config.merchant, ...fields })
    });
  } catch {
    throw new RequestError(502, 'ارتباط با درگاه پرداخت برقرار نشد.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.data?.code) throw new RequestError(502, 'درگاه پرداخت درخواست را تأیید نکرد.');
  return result.data;
}

export async function markPaid(db, order, reference) {
  await db.client.withSession(session => session.withTransaction(async () => {
    const filter = { _id: order._id, status: 'pending' };
    if (!await db.orders.findOne(filter, { session })) return;
    const available = await db.products.find({ id: { $in: order.items.map(item => item.id) } }, { session }).toArray();
    const canFulfill = order.items.every(item => available.some(product =>
      product.id === item.id && product.stock >= item.quantity));
    if (canFulfill) {
      await db.products.bulkWrite(order.items.map(item => ({
        updateOne: { filter: { id: item.id }, update: { $inc: { stock: -item.quantity, version: 1 }, $set: { updatedAt: new Date() } } }
      })), { session });
    }
    await db.orders.updateOne(filter, { $set: {
      status: canFulfill ? 'paid' : 'paid_review', reference, paidAt: new Date()
    }}, { session });
  }));
}
