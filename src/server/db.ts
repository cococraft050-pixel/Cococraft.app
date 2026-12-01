import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AdminOrder, Inquiry, OrderItem, Product, ShopSettings } from '../types.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Wall Art',
  image TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT UNIQUE NOT NULL,
  token TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT (datetime('now','+5 hours')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  method TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  rate TEXT NOT NULL,
  total_pkr INTEGER NOT NULL,
  payment TEXT NOT NULL DEFAULT 'unpaid',
  status TEXT NOT NULL DEFAULT 'new',
  reference TEXT UNIQUE,
  checkout_id TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS order_items(
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS jazzcash_txns(
  txn_ref TEXT PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  amount_paisa INTEGER NOT NULL,
  response_code TEXT
);
CREATE TABLE IF NOT EXISTS inquiries(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created TEXT NOT NULL DEFAULT (datetime('now','+5 hours')),
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  message TEXT NOT NULL
);
`;

const SEED_COLLECTIONS = [
  {
    name: 'Botanical & Floral Collection',
    category: 'Wall Art',
    description:
      'Inspired by nature, leaves, flowers and organic shapes. Rich colors and raised textures make these designs beautiful statement pieces for homes and creative spaces.',
    image: '/src/assets/images/collection_botanical_1796103241917.jpg',
    price_cents: 2500,
    stock: 5,
  },
  {
    name: 'Abstract & Landscape Collection',
    category: 'Wall Art',
    description:
      'A beautiful combination of flowing shapes, warm earthy shades, mountains, rivers and artistic patterns.',
    image: '/src/assets/images/collection_landscape_1796103242271.jpg',
    price_cents: 4000,
    stock: 5,
  },
  {
    name: 'Portrait & Artistic Collection',
    category: 'Textile Portraits',
    description:
      'Expressive textile portraits featuring colorful details, layered textures and creative interpretations of human beauty.',
    image: '/src/assets/images/collection_portrait_1796103242501.jpg',
    price_cents: 6000,
    stock: 5,
  },
  {
    name: 'Handmade Greeting Cards',
    category: 'Paper & Needlework',
    description:
      'Special handmade cards for celebrations and memorable occasions, featuring decorative needlework, elegant lettering and personalized details.',
    image: '/src/assets/images/collection_greeting_cards_1796103243235.jpg',
    price_cents: 800,
    stock: 5,
  },
];

const DEFAULT_SETTINGS: Record<string, string> = {
  usd_pkr: '280',
  delivery_usd: '2',
  jazzcash_number: 'DEMO - do not pay',
  easypaisa_number: 'DEMO - do not pay',
  wallet_title: 'DEMO',
  bank_details: 'DEMO - do not pay',
  demo_mode: '1',
};

export class ShopDatabase {
  public readonly db: Database.Database;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.setup();
  }

  private setup(): void {
    this.db.exec(SCHEMA);
    const insertSetting = this.db.prepare(
      'INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)',
    );
    const hasProducts = this.db.prepare('SELECT 1 FROM products LIMIT 1').get();
    const tx = this.db.transaction(() => {
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        insertSetting.run(key, value);
      }
      if (!hasProducts) {
        const insertProduct = this.db.prepare(
          'INSERT INTO products(name, description, category, image, price_cents, stock, active) VALUES (?, ?, ?, ?, ?, ?, 1)',
        );
        for (const item of SEED_COLLECTIONS) {
          insertProduct.run(
            item.name,
            item.description,
            item.category,
            item.image,
            item.price_cents,
            item.stock,
          );
        }
      }
    });
    tx();
  }

  getSettings(): ShopSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const map: Record<string, string> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      if (row.key !== 'admin_hash') {
        map[row.key] = row.value;
      }
    }
    return {
      usd_pkr: map.usd_pkr,
      delivery_usd: map.delivery_usd,
      jazzcash_number: map.jazzcash_number,
      easypaisa_number: map.easypaisa_number,
      wallet_title: map.wallet_title,
      bank_details: map.bank_details,
      demo_mode: map.demo_mode,
    };
  }

  hasAdminHash(): boolean {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = 'admin_hash'")
      .get() as { value: string } | undefined;
    return Boolean(row && row.value.includes(':'));
  }

  setAdminPassword(password: string): void {
    const salt = crypto.randomBytes(16);
    const digest = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const stored = `${salt.toString('hex')}:${digest.toString('hex')}`;
    this.db
      .prepare("INSERT OR REPLACE INTO settings(key, value) VALUES ('admin_hash', ?)")
      .run(stored);
  }

  claimAdminPasswordAtomic(password: string): boolean {
    const salt = crypto.randomBytes(16);
    const digest = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const stored = `${salt.toString('hex')}:${digest.toString('hex')}`;
    const result = this.db
      .prepare("INSERT OR IGNORE INTO settings(key, value) VALUES ('admin_hash', ?)")
      .run(stored);
    return result.changes === 1;
  }

  verifyAdminPassword(password: string): boolean {
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPassword) {
      const a = crypto.createHash('sha256').update(password, 'utf8').digest();
      const b = crypto.createHash('sha256').update(envPassword, 'utf8').digest();
      return crypto.timingSafeEqual(a, b);
    }
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = 'admin_hash'")
      .get() as { value: string } | undefined;
    if (!row || !row.value.includes(':')) {
      return false;
    }
    const [saltHex, digestHex] = row.value.split(':');
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(digestHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    if (actual.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(actual, expected);
  }

  getActiveProducts(): Product[] {
    return this.db
      .prepare('SELECT * FROM products WHERE active = 1 ORDER BY id')
      .all() as Product[];
  }

  getAllProducts(): Product[] {
    return this.db.prepare('SELECT * FROM products ORDER BY id').all() as Product[];
  }

  getAdminOrders(): AdminOrder[] {
    const orders = this.db
      .prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200')
      .all() as Array<Omit<AdminOrder, 'items'>>;
    const items = this.db.prepare('SELECT * FROM order_items').all() as OrderItem[];
    const itemsByOrder = new Map<number, OrderItem[]>();
    for (const item of items) {
      const list = itemsByOrder.get(item.order_id) || [];
      list.push(item);
      itemsByOrder.set(item.order_id, list);
    }
    return orders.map((order) => ({
      ...order,
      items: itemsByOrder.get(order.id) || [],
    }));
  }

  getInquiries(): Inquiry[] {
    return this.db
      .prepare('SELECT * FROM inquiries ORDER BY id DESC LIMIT 100')
      .all() as Inquiry[];
  }
}
