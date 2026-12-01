"""SQLite storage for CocoCraft."""
import hashlib
import hmac
import secrets
import sqlite3
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
  image TEXT NOT NULL, price_cents INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, order_no TEXT UNIQUE NOT NULL, token TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT (datetime('now','+5 hours')),
  name TEXT, phone TEXT, email TEXT, address TEXT,
  method TEXT NOT NULL, total_cents INTEGER NOT NULL, rate TEXT NOT NULL,
  total_pkr INTEGER NOT NULL,
  payment TEXT NOT NULL DEFAULT 'unpaid',  -- unpaid, review, paid, refund_due
  status TEXT NOT NULL DEFAULT 'new',      -- new, making, shipped, delivered, cancelled
  reference TEXT UNIQUE,                   -- customer's transaction ID
  checkout_id TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS order_items(
  order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL,
  name TEXT NOT NULL, qty INTEGER NOT NULL, price_cents INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jazzcash_txns(
  txn_ref TEXT PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
  amount_paisa INTEGER NOT NULL, response_code TEXT);
CREATE TABLE IF NOT EXISTS inquiries(
  id INTEGER PRIMARY KEY, created TEXT NOT NULL DEFAULT (datetime('now','+5 hours')),
  name TEXT, contact TEXT, message TEXT);
"""

# Collections and wording are taken from the CocoCraft portfolio.
COLLECTIONS = [
    ("Botanical & Floral Collection",
     "Inspired by nature, leaves, flowers and organic shapes. Rich colors and raised "
     "textures make these designs beautiful statement pieces for homes and creative spaces.",
     "botanical.jpg", 2500),
    ("Abstract & Landscape Collection",
     "A beautiful combination of flowing shapes, warm earthy shades, mountains, rivers "
     "and artistic patterns.", "landscape.jpg", 4000),
    ("Portrait & Artistic Collection",
     "Expressive textile portraits featuring colorful details, layered textures and "
     "creative interpretations of human beauty.", "portrait.jpg", 6000),
    ("Handmade Greeting Cards",
     "Special handmade cards for celebrations and memorable occasions, featuring "
     "decorative needlework, elegant lettering and personalized details.",
     "greeting-cards.jpg", 800),
]

DEFAULT_SETTINGS = {
    "usd_pkr": "", "delivery_usd": "0", "jazzcash_number": "",
    "easypaisa_number": "", "wallet_title": "", "bank_details": "",
}


class Database:
    def __init__(self, path):
        self.path = str(path)

    @contextmanager
    def connect(self, write=False):
        con = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys=ON")
        try:
            con.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield con
            con.execute("COMMIT")
        except BaseException:
            if con.in_transaction:
                con.execute("ROLLBACK")
            raise
        finally:
            con.close()

    def setup(self, demo=False):
        con = sqlite3.connect(self.path)
        con.executescript(SCHEMA)
        con.close()
        with self.connect(write=True) as c:
            for key, value in DEFAULT_SETTINGS.items():
                c.execute("INSERT OR IGNORE INTO settings VALUES(?,?)", (key, value))
            if not c.execute("SELECT 1 FROM products").fetchone():
                for name, text, image, sample_cents in COLLECTIONS:
                    c.execute(
                        "INSERT INTO products(name,description,image,price_cents,stock) "
                        "VALUES(?,?,?,?,?)",
                        (name, text, image, sample_cents if demo else 0, 5 if demo else 0))
            if demo:
                for key, value in {
                        "usd_pkr": "280", "delivery_usd": "2",
                        "jazzcash_number": "DEMO - do not pay",
                        "easypaisa_number": "DEMO - do not pay",
                        "wallet_title": "DEMO", "bank_details": "DEMO - do not pay"}.items():
                    c.execute("UPDATE settings SET value=? WHERE key=?", (value, key))

    def settings(self):
        with self.connect() as c:
            return {r["key"]: r["value"] for r in c.execute("SELECT * FROM settings")}

    def set_admin_password(self, password=None):
        password = password or secrets.token_urlsafe(12)
        salt = secrets.token_bytes(16)
        digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
        with self.connect(write=True) as c:
            c.execute("INSERT OR REPLACE INTO settings VALUES('admin_hash',?)",
                      (salt.hex() + ":" + digest.hex(),))
        return password

    def check_admin_password(self, password):
        stored = self.settings().get("admin_hash", "")
        if ":" not in stored:
            return False
        salt, digest = stored.split(":")
        test = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt),
                              n=2**14, r=8, p=1)
        return hmac.compare_digest(test.hex(), digest)
