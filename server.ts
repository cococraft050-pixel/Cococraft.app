import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ShopDatabase } from './src/server/db.ts';
import {
  PAID_CODES,
  buildCheckoutFields,
  getJazzCashConfig,
  newTxnRef,
  verifyJazzCashReturn,
} from './src/server/jazzcash.ts';
import type { OrderItem, OrderPublic, PaymentMethod, Product, ShopSettings } from './src/types.ts';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new ShopDatabase(path.join(DATA_DIR, 'cococraft.db'));

const STATUSES = ['new', 'making', 'shipped', 'delivered', 'cancelled'] as const;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const sessions = new Map<string, number>();
const loginFailures = new Map<string, number[]>();

class HttpError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function toCents(input: unknown): number {
  const raw = String(input ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new HttpError(400, 'Enter a valid amount.');
  }
  const [whole, frac = ''] = raw.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isFinite(cents) || cents < 0 || cents > 10_000_000) {
    throw new HttpError(400, 'Amount is out of range.');
  }
  return cents;
}

function toPkr(cents: number, rateStr: string): number {
  const rate = Number(rateStr);
  if (!Number.isFinite(rate) || rate <= 0) {
    return 0;
  }
  return Math.round((cents * rate) / 100);
}

function toInt(input: unknown, min = 0, max = 1_000_000_000): number {
  const raw = String(input ?? '').trim();
  if (!/^-?\d+$/.test(raw)) {
    throw new HttpError(400, 'Invalid number.');
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    throw new HttpError(400, 'Number out of range.');
  }
  return num;
}

function cleanField(input: unknown, label: string, maxLen: number, required = true): string {
  const val = String(input ?? '').trim();
  if (required && !val) {
    throw new HttpError(400, `Please enter ${label}.`);
  }
  if (val.length > maxLen) {
    throw new HttpError(400, `${label} is too long.`);
  }
  return val;
}

function availableMethods(settings: ShopSettings): PaymentMethod[] {
  const ready: PaymentMethod[] = [];
  if (getJazzCashConfig() || settings.jazzcash_number.trim()) {
    ready.push('jazzcash');
  }
  if (settings.easypaisa_number.trim()) {
    ready.push('easypaisa');
  }
  if (settings.bank_details.trim()) {
    ready.push('bank');
  }
  return ready;
}

function savePhoto(dataUrl: string): string | null {
  if (!dataUrl) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new HttpError(400, 'The photo could not be read.');
  }
  const b64 = dataUrl.slice(commaIdx + 1);
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) {
    throw new HttpError(400, 'The photo could not be read.');
  }
  const raw = Buffer.from(b64, 'base64');
  if (raw.length === 0 || raw.length > 4_000_000) {
    throw new HttpError(413, 'The photo must be under 4 MB.');
  }
  let ext: string;
  if (raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff) {
    ext = '.jpg';
  } else if (
    raw.length >= 8 &&
    raw[0] === 0x89 &&
    raw[1] === 0x50 &&
    raw[2] === 0x4e &&
    raw[3] === 0x47 &&
    raw[4] === 0x0d &&
    raw[5] === 0x0a &&
    raw[6] === 0x1a &&
    raw[7] === 0x0a
  ) {
    ext = '.png';
  } else {
    throw new HttpError(400, 'Use a JPG or PNG photo.');
  }
  const fileName = crypto.randomBytes(12).toString('hex') + ext;
  const target = path.resolve(UPLOADS_DIR, fileName);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new HttpError(400, 'Invalid upload path.');
  }
  fs.writeFileSync(target, raw);
  return `/uploads/${fileName}`;
}

function safeTokenCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function isValidAdminToken(token: string): boolean {
  if (!token) return false;
  const exp = sessions.get(token);
  if (!exp) return false;
  if (exp < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isValidAdminToken(token)) {
    next(new HttpError(401, 'Please log in as admin to continue.'));
    return;
  }
  next();
}

function findOrderByNoAndToken(orderNo: string, token: string) {
  if (!/^CC-[0-9A-F]{8}$/.test(orderNo)) {
    throw new HttpError(404, 'Order not found.');
  }
  const order = db.db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo) as
    | {
        id: number;
        order_no: string;
        token: string;
        created: string;
        name: string;
        phone: string;
        email: string;
        address: string;
        method: PaymentMethod;
        total_cents: number;
        rate: string;
        total_pkr: number;
        payment: 'unpaid' | 'review' | 'paid' | 'refund_due';
        status: 'new' | 'making' | 'shipped' | 'delivered' | 'cancelled';
        reference: string | null;
      }
    | undefined;
  if (!order || !safeTokenCompare(order.token, token)) {
    throw new HttpError(404, 'Order not found.');
  }
  return order;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Serve uploaded product images safely
  app.get('/uploads/:name', (req, res, next) => {
    const name = req.params.name;
    if (!/^[\w-]+\.(jpg|png)$/.test(name)) {
      res.status(404).end();
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, name);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved, (err) => {
      if (err) next(err);
    });
  });

  // Public storefront state
  app.get('/api/storefront', (_req, res) => {
    const settings = db.getSettings();
    const products = db.getActiveProducts();
    res.json({
      products,
      settings: {
        usd_pkr: settings.usd_pkr,
        delivery_cents: toCents(settings.delivery_usd || '0'),
        available_methods: availableMethods(settings),
        jazzcash_gateway: Boolean(getJazzCashConfig()),
        demo_mode: settings.demo_mode === '1',
      },
    });
  });

  // Checkout
  app.post('/api/checkout', (req, res, next) => {
    try {
      const settings = db.getSettings();
      const methods = availableMethods(settings);
      const method = String(req.body?.method || '') as PaymentMethod;
      if (!methods.includes(method) || !settings.usd_pkr) {
        throw new HttpError(400, 'Choose an available payment method.');
      }
      const checkoutId = cleanField(req.body?.checkout_id, 'checkout ID', 64);
      const name = cleanField(req.body?.name, 'your name', 100);
      const phone = cleanField(req.body?.phone, 'your phone number', 30);
      const email = cleanField(req.body?.email, 'email', 100, false);
      const address = cleanField(req.body?.address, 'your delivery address', 500);
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 30) {
        throw new HttpError(400, 'Your bag is empty.');
      }

      // Normalize requested quantities per product
      const qtyByProduct = new Map<number, number>();
      for (const entry of rawItems) {
        const pid = toInt(entry?.productId, 1);
        const qty = toInt(entry?.qty, 1, 99);
        qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
      }

      const runTx = db.db.transaction(() => {
        const existing = db.db
          .prepare('SELECT order_no, token FROM orders WHERE checkout_id = ?')
          .get(checkoutId) as { order_no: string; token: string } | undefined;
        if (existing) {
          return { orderNo: existing.order_no, token: existing.token };
        }

        const lines: Array<{ product: Product; qty: number }> = [];
        for (const [pid, qty] of qtyByProduct.entries()) {
          const p = db.db
            .prepare('SELECT * FROM products WHERE id = ? AND active = 1 AND price_cents > 0')
            .get(pid) as Product | undefined;
          if (!p) {
            throw new HttpError(400, 'An item in your bag is no longer available.');
          }
          lines.push({ product: p, qty });
        }

        for (const { product, qty } of lines) {
          const updated = db.db
            .prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?')
            .run(qty, product.id, qty);
          if (updated.changes === 0) {
            throw new HttpError(409, `Not enough stock for ${product.name}.`);
          }
        }

        const deliveryCents = toCents(settings.delivery_usd || '0');
        const subtotalCents = lines.reduce(
          (sum, { product, qty }) => sum + product.price_cents * qty,
          0,
        );
        const totalCents = subtotalCents + deliveryCents;
        const totalPkr = toPkr(totalCents, settings.usd_pkr);
        const orderNo = 'CC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        const token = crypto.randomBytes(24).toString('base64url');

        const insertOrder = db.db
          .prepare(
            `INSERT INTO orders(order_no, token, name, phone, email, address, method, total_cents, rate, total_pkr, checkout_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            orderNo,
            token,
            name,
            phone,
            email,
            address,
            method,
            totalCents,
            settings.usd_pkr,
            totalPkr,
            checkoutId,
          );
        const orderId = Number(insertOrder.lastInsertRowid);
        const insertItem = db.db.prepare(
          'INSERT INTO order_items(order_id, product_id, name, qty, price_cents) VALUES (?, ?, ?, ?, ?)',
        );
        for (const { product, qty } of lines) {
          insertItem.run(orderId, product.id, product.name, qty, product.price_cents);
        }
        return { orderNo, token };
      });

      const result = runTx();
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Order lookup
  app.get('/api/orders/:orderNo', (req, res, next) => {
    try {
      const token = String(req.query.t || '');
      const order = findOrderByNoAndToken(req.params.orderNo.toUpperCase(), token);
      const items = db.db
        .prepare('SELECT * FROM order_items WHERE order_id = ?')
        .all(order.id) as OrderItem[];
      const settings = db.getSettings();
      const gateway = Boolean(getJazzCashConfig());

      const payload: OrderPublic = {
        order_no: order.order_no,
        created: order.created,
        name: order.name,
        method: order.method,
        total_cents: order.total_cents,
        rate: order.rate,
        total_pkr: order.total_pkr,
        payment: order.payment,
        status: order.status,
        reference: order.reference ? order.reference.split(':').slice(1).join(':') : null,
        items,
        payment_instructions: {
          gateway_enabled: order.method === 'jazzcash' && gateway,
          jazzcash_number: order.method === 'jazzcash' ? settings.jazzcash_number : undefined,
          easypaisa_number: order.method === 'easypaisa' ? settings.easypaisa_number : undefined,
          wallet_title: order.method !== 'bank' ? settings.wallet_title : undefined,
          bank_details: order.method === 'bank' ? settings.bank_details : undefined,
        },
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  // Submit manual transaction ID
  app.post('/api/orders/:orderNo/reference', (req, res, next) => {
    try {
      const token = String(req.body?.t || '');
      const order = findOrderByNoAndToken(req.params.orderNo.toUpperCase(), token);
      const rawRef = cleanField(req.body?.reference, 'the transaction ID', 60);
      const ref = rawRef.replace(/\s+/g, '').toUpperCase();
      if (!/^[A-Z0-9-]{5,40}$/.test(ref)) {
        throw new HttpError(400, 'A transaction ID has 5 to 40 letters or numbers.');
      }
      if (order.method === 'jazzcash' && getJazzCashConfig()) {
        throw new HttpError(400, 'Please use the JazzCash payment button.');
      }
      if (order.payment !== 'unpaid' || order.status === 'cancelled') {
        throw new HttpError(400, 'This order does not accept a transaction ID right now.');
      }
      try {
        db.db
          .prepare(
            "UPDATE orders SET reference = ?, payment = 'review' WHERE id = ? AND payment = 'unpaid' AND status != 'cancelled'",
          )
          .run(`${order.method}:${ref}`, order.id);
      } catch (err: unknown) {
        if (err instanceof Error && err.message.includes('UNIQUE')) {
          throw new HttpError(409, 'That transaction ID has already been used.');
        }
        throw err;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // JazzCash gateway initiation
  app.post('/api/orders/:orderNo/jazzcash', (req, res, next) => {
    try {
      const token = String(req.body?.t || '');
      const order = findOrderByNoAndToken(req.params.orderNo.toUpperCase(), token);
      const cfg = getJazzCashConfig();
      if (
        !cfg ||
        order.method !== 'jazzcash' ||
        order.payment !== 'unpaid' ||
        order.status === 'cancelled'
      ) {
        throw new HttpError(400, 'This order cannot be paid with JazzCash.');
      }
      const ref = newTxnRef();
      const paisa = order.total_pkr * 100;
      db.db
        .prepare('INSERT INTO jazzcash_txns(txn_ref, order_id, amount_paisa) VALUES (?, ?, ?)')
        .run(ref, order.id, paisa);
      const fields = buildCheckoutFields(cfg, ref, order.order_no, paisa);
      res.json({ url: cfg.url, fields });
    } catch (err) {
      next(err);
    }
  });

  // JazzCash gateway return callback
  app.post('/jazzcash/return', (req, res, next) => {
    try {
      const cfg = getJazzCashConfig();
      const fields = (req.body || {}) as Record<string, string>;
      if (!cfg || !verifyJazzCashReturn(fields, cfg)) {
        throw new HttpError(400, 'Payment response could not be verified.');
      }
      const runTx = db.db.transaction(() => {
        const txn = db.db
          .prepare('SELECT * FROM jazzcash_txns WHERE txn_ref = ?')
          .get(fields.pp_TxnRefNo || '') as
          | { txn_ref: string; order_id: number; amount_paisa: number }
          | undefined;
        if (
          !txn ||
          fields.pp_Amount !== String(txn.amount_paisa) ||
          fields.pp_MerchantID !== cfg.merchant_id ||
          fields.pp_TxnCurrency !== 'PKR'
        ) {
          throw new HttpError(400, 'Payment details do not match the order.');
        }
        const code = String(fields.pp_ResponseCode || '');
        db.db
          .prepare('UPDATE jazzcash_txns SET response_code = ? WHERE txn_ref = ?')
          .run(code, txn.txn_ref);
        if (PAID_CODES.has(code)) {
          db.db
            .prepare(
              "UPDATE orders SET payment = CASE WHEN status = 'cancelled' THEN 'refund_due' ELSE 'paid' END WHERE id = ? AND payment = 'unpaid'",
            )
            .run(txn.order_id);
        }
        return db.db
          .prepare('SELECT order_no, token FROM orders WHERE id = ?')
          .get(txn.order_id) as { order_no: string; token: string };
      });
      const order = runTx();
      res.redirect(303, `/order/${order.order_no}?t=${encodeURIComponent(order.token)}`);
    } catch (err) {
      next(err);
    }
  });

  // Custom order inquiry
  app.post('/api/inquiries', (req, res, next) => {
    try {
      const name = cleanField(req.body?.name, 'your name', 100);
      const contact = cleanField(req.body?.contact, 'your phone or email', 100);
      const message = cleanField(req.body?.message, 'your idea', 1000);
      db.db
        .prepare('INSERT INTO inquiries(name, contact, message) VALUES (?, ?, ?)')
        .run(name, contact, message);
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Admin auth status
  app.get('/api/admin/auth-status', (req, res) => {
    const envPassword = Boolean((process.env.ADMIN_PASSWORD || '').trim());
    const configured = envPassword || db.hasAdminHash();
    const token = extractBearerToken(req);
    const authenticated = isValidAdminToken(token);
    res.json({
      configured,
      authenticated,
      usesEnvPassword: envPassword,
    });
  });

  // First-run admin password claim (only when ADMIN_PASSWORD is unset and no hash exists)
  app.post('/api/admin/claim', (req, res, next) => {
    try {
      if ((process.env.ADMIN_PASSWORD || '').trim() || db.hasAdminHash()) {
        throw new HttpError(409, 'Admin password is already configured.');
      }
      const password = cleanField(req.body?.password, 'an admin password', 128);
      if (password.length < 8) {
        throw new HttpError(400, 'Choose a password of at least 8 characters.');
      }
      const claimed = db.claimAdminPasswordAtomic(password);
      if (!claimed) {
        throw new HttpError(409, 'Admin password is already configured.');
      }
      const token = crypto.randomBytes(32).toString('base64url');
      sessions.set(token, Date.now() + SESSION_TTL_MS);
      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  });

  // Admin login (rate-limited)
  app.post('/api/admin/login', (req, res, next) => {
    try {
      const ip = req.ip || 'unknown';
      const cutoff = Date.now() - 15 * 60 * 1000;
      const recent = (loginFailures.get(ip) || []).filter((t) => t > cutoff);
      if (recent.length >= 5) {
        throw new HttpError(429, 'Too many attempts. Wait 15 minutes.');
      }
      const password = String(req.body?.password || '');
      if (!db.verifyAdminPassword(password)) {
        loginFailures.set(ip, [...recent, Date.now()]);
        throw new HttpError(403, 'Wrong password.');
      }
      loginFailures.delete(ip);
      const token = crypto.randomBytes(32).toString('base64url');
      sessions.set(token, Date.now() + SESSION_TTL_MS);
      res.json({ token });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Admin dashboard data
  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    res.json({
      orders: db.getAdminOrders(),
      products: db.getAllProducts(),
      settings: db.getSettings(),
      inquiries: db.getInquiries(),
    });
  });

  // Admin settings update
  app.post('/api/admin/settings', requireAdmin, (req, res, next) => {
    try {
      const rate = cleanField(req.body?.usd_pkr, 'the exchange rate', 20, false);
      if (rate) {
        const rateCents = toCents(rate);
        if (rateCents <= 0) {
          throw new HttpError(400, 'The exchange rate must be above zero.');
        }
      }
      const deliveryCents = toCents(req.body?.delivery_usd || '0');
      const updates: Record<string, string> = {
        usd_pkr: rate,
        delivery_usd: (deliveryCents / 100).toFixed(2).replace(/\.00$/, ''),
        jazzcash_number: cleanField(req.body?.jazzcash_number, 'JazzCash number', 500, false),
        easypaisa_number: cleanField(req.body?.easypaisa_number, 'Easypaisa number', 500, false),
        wallet_title: cleanField(req.body?.wallet_title, 'Wallet account name', 500, false),
        bank_details: cleanField(req.body?.bank_details, 'Bank details', 500, false),
        demo_mode: req.body?.demo_mode ? '1' : '0',
      };
      const stmt = db.db.prepare('INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)');
      const tx = db.db.transaction(() => {
        for (const [key, value] of Object.entries(updates)) {
          stmt.run(key, value);
        }
      });
      tx();
      res.json({ ok: true, settings: db.getSettings() });
    } catch (err) {
      next(err);
    }
  });

  // Admin create or update product
  app.post('/api/admin/products', requireAdmin, (req, res, next) => {
    try {
      const id = req.body?.id ? toInt(req.body.id, 0) : 0;
      const name = cleanField(req.body?.name, 'a name', 100);
      const description = cleanField(req.body?.description, 'a description', 1000);
      const category = cleanField(req.body?.category || 'Wall Art', 'category', 60);
      const priceCents = toCents(req.body?.price ?? '0');
      const stock = toInt(req.body?.stock ?? 0, 0, 10000);
      const active = req.body?.active ? 1 : 0;
      const uploadedImage = savePhoto(String(req.body?.photoDataUrl || ''));

      if (id > 0) {
        db.db
          .prepare(
            'UPDATE products SET name = ?, description = ?, category = ?, price_cents = ?, stock = ?, active = ? WHERE id = ?',
          )
          .run(name, description, category, priceCents, stock, active, id);
        if (uploadedImage) {
          db.db.prepare('UPDATE products SET image = ? WHERE id = ?').run(uploadedImage, id);
        }
      } else {
        const fallbackImage = '/src/assets/images/collection_botanical_1796103241917.jpg';
        db.db
          .prepare(
            'INSERT INTO products(name, description, category, price_cents, stock, active, image) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .run(name, description, category, priceCents, stock, active, uploadedImage || fallbackImage);
      }
      res.json({ ok: true, products: db.getAllProducts() });
    } catch (err) {
      next(err);
    }
  });

  // Admin order state transitions
  app.post('/api/admin/orders/:id/action', requireAdmin, (req, res, next) => {
    try {
      const oid = toInt(req.params.id, 1);
      const action = String(req.body?.action || '');
      const runTx = db.db.transaction(() => {
        const order = db.db.prepare('SELECT * FROM orders WHERE id = ?').get(oid) as
          | { id: number; payment: string; status: string }
          | undefined;
        if (!order) {
          throw new HttpError(404, 'Order not found.');
        }
        if (action === 'approve' && order.payment === 'review') {
          db.db
            .prepare(
              "UPDATE orders SET payment = CASE WHEN status = 'cancelled' THEN 'refund_due' ELSE 'paid' END WHERE id = ?",
            )
            .run(oid);
        } else if (action === 'reject' && order.payment === 'review') {
          db.db
            .prepare("UPDATE orders SET payment = 'unpaid', reference = NULL WHERE id = ?")
            .run(oid);
        } else if (action === 'cancelled' && (order.status === 'new' || order.status === 'making')) {
          const nextPayment = order.payment === 'paid' ? 'refund_due' : order.payment;
          db.db
            .prepare("UPDATE orders SET status = 'cancelled', payment = ? WHERE id = ?")
            .run(nextPayment, oid);
          const items = db.db
            .prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?')
            .all(oid) as Array<{ product_id: number; qty: number }>;
          const restore = db.db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
          for (const item of items) {
            restore.run(item.qty, item.product_id);
          }
        } else if (
          (action === 'making' || action === 'shipped' || action === 'delivered') &&
          order.payment === 'paid' &&
          order.status !== 'cancelled' &&
          STATUSES.indexOf(action) > STATUSES.indexOf(order.status as (typeof STATUSES)[number])
        ) {
          db.db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(action, oid);
        } else {
          throw new HttpError(400, 'That change is not allowed.');
        }
      });
      runTx();
      res.json({ ok: true, orders: db.getAdminOrders() });
    } catch (err) {
      next(err);
    }
  });

  // Error handler for API routes
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      if (req.path.startsWith('/api/')) {
        res.status(err.status).json({ error: err.message });
      } else {
        res.status(err.status).send(err.message);
      }
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`CocoCraft listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CocoCraft server:', err);
  process.exit(1);
});
