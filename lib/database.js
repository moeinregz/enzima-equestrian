import { MongoClient } from 'mongodb';
import { RequestError } from './catalog.js';

let connection;
export async function database() {
  if (!process.env.MONGODB_URI) throw new RequestError(503, 'پایگاه داده تنظیم نشده است.');
  connection ??= connect().catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function connect() {
  const client = new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 8, serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DB || 'enzima');
    const products = db.collection('products');
    const orders = db.collection('orders');
    const comments = db.collection('store_comments');
    await Promise.all([
      products.createIndex({ id: 1 }, { unique: true }),
      orders.createIndex({ authority: 1 }, { unique: true, sparse: true }),
      orders.createIndex({ createdAt: -1 }),
      orders.createIndex({ buyerHash: 1, status: 1, sandbox: 1, paidAt: -1 }),
      comments.createIndex({ orderId: 1 }, { unique: true, sparse: true }),
      comments.createIndex({ status: 1, createdAt: -1 })
    ]);
    return { client, products, orders, comments };
  } catch (error) {
    await client.close();
    throw error;
  }
}
