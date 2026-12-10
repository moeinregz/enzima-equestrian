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
    await Promise.all([
      products.createIndex({ id: 1 }, { unique: true }),
      orders.createIndex({ authority: 1 }, { unique: true, sparse: true }),
      orders.createIndex({ createdAt: -1 })
    ]);
    return { client, products, orders };
  } catch (error) {
    await client.close();
    throw error;
  }
}
