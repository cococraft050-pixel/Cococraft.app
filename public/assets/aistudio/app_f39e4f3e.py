"""CocoCraft - online shop and admin dashboard. Python 3.10+, no extra packages.

    python app.py --demo     try it with SAMPLE prices (separate demo database)
    python app.py            your real shop (set prices in the admin dashboard)
"""
import argparse
import base64
import binascii
import html
import json
import os
import re
import secrets
import sqlite3
import time
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from http.cookies import CookieError, SimpleCookie
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, quote, urlsplit
from wsgiref.simple_server import WSGIServer, make_server

import jazzcash
from db import Database

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
UPLOADS = ROOT / "uploads"
EMAIL = "cococraft050@gmail.com"
WHATSAPP = "923068822504"
METHODS = {"jazzcash": "JazzCash", "easypaisa": "Easypaisa", "bank": "Bank Transfer"}
STATUSES = ["new", "making", "shipped", "delivered", "cancelled"]
TYPES = {".jpg": "image/jpeg", ".png": "image/png", ".css": "text/css",
         ".js": "text/javascript", ".webmanifest": "application/manifest+json"}


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def e(value):
    return html.escape(str(value), quote=True)


def usd(cents):
    return f"${cents / 100:,.2f}"


def to_cents(text):
    try:
        value = Decimal(str(text).strip())
        if not value.is_finite() or not 0 <= value <= 100000:
            raise InvalidOperation
    except InvalidOperation:
        raise HttpError(400, "Enter a valid amount.")
    return int((value * 100).quantize(Decimal(1), ROUND_HALF_UP))


def to_pkr(cents, rate):
    return int((Decimal(cents) * Decimal(rate) / 100).quantize(Decimal(1), ROUND_HALF_UP))


def to_int(text, low=0, high=10**9):
    try:
        number = int(str(text))
    except ValueError:
        raise HttpError(400, "Invalid number.")
    if not low <= number <= high:
        raise HttpError(400, "Number out of range.")
    return number


class Request:
    def __init__(self, env):
        self.method = env["REQUEST_METHOD"]
        self.path = env.get("PATH_INFO", "/")
        self.ip = env.get("REMOTE_ADDR", "")
        self.query = {k: v[0] for k, v in parse_qs(env.get("QUERY_STRING", "")).items()}
        self.cookies = SimpleCookie()
        try:
            self.cookies.load(env.get("HTTP_COOKIE", ""))
        except CookieError:
            pass
        self.form = {}
        if self.method == "POST":
            length = to_int(env.get("CONTENT_LENGTH") or 0)
            if length > 6_000_000:
                raise HttpError(413, "That upload is too large (4 MB photo maximum).")
            body = env["wsgi.input"].read(length).decode("utf-8", "replace")
            self.form = {k: v[0] for k, v in
                         parse_qs(body, keep_blank_values=True).items()}

    def cookie(self, name):
        return self.cookies[name].value if name in self.cookies else ""

    def field(self, name, label, limit=200, required=True):
        value = self.form.get(name, "").strip()
        if required and not value:
            raise HttpError(400, f"Please enter {label}.")
        if len(value) > limit:
            raise HttpError(400, f"{label} is too long.")
        return value


class Response:
    def __init__(self, body="", status="200 OK", ctype="text/html; charset=utf-8"):
        self.body = body.encode() if isinstance(body, str) else body
        self.status = status
        self.headers = [("Content-Type", ctype)]
        self.form_action = "'self'"

    def cookie(self, name, value, max_age=86400 * 7):
        secure = "; Secure" if os.environ.get("PUBLIC_URL", "").startswith("https") else ""
        self.headers.append(("Set-Cookie", f"{name}={value}; Path=/; Max-Age={max_age}; "
                                           f"HttpOnly; SameSite=Lax{secure}"))
        return self


def redirect(url):
    response = Response("", "303 See Other")
    response.headers.append(("Location", url))
    return response


class App:
    def __init__(self, db, demo=False):
        self.db, self.demo = db, demo
        self.sessions = {}   # admin session id -> (expiry, csrf token)
        self.failures = {}   # ip -> recent failed login times

    # ---------- layout ----------
    def page(self, title, content, status="200 OK"):
        banner = ('<p class="demo">DEMO MODE: sample prices. Do not send money.</p>'
                  if self.demo else "")
        return Response(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)} | CocoCraft</title>
<meta name="theme-color" content="#4a6e48">
<link rel="manifest" href="/static/manifest.webmanifest">
<link rel="apple-touch-icon" href="/static/icon-192.png">
<link rel="stylesheet" href="/static/style.css"></head><body>
<header><a href="/"><img src="/static/logo.jpg" alt="CocoCraft"></a>
<nav><a href="/">Shop</a><a href="/cart">Bag</a><a href="/custom">Custom order</a>
<a href="/about">About</a></nav></header>{banner}<main>{content}</main>
<footer>Handmade Art. Made with Heart.<br>Lahore, Pakistan ·
<a href="https://wa.me/{WHATSAPP}">WhatsApp</a> · <a href="mailto:{EMAIL}">Email</a>
</footer></body></html>""", status)

    # ---------- shop ----------
    def home(self, req):
        with self.db.connect() as c:
            products = c.execute("SELECT * FROM products WHERE active=1 ORDER BY id").fetchall()
        cards = "".join(
            f'<a class="card" href="/product/{p["id"]}"><img src="/image/{e(p["image"])}" '
            f'alt="{e(p["name"])}"><h3>{e(p["name"])}</h3>'
            f'<p>{usd(p["price_cents"]) if p["price_cents"] else "Price on request"}</p></a>'
            for p in products)
        return self.page("Shop", f"""<section class="hero"><h1>Handmade needle art,
made with heart.</h1><p>Punch needle and textured art, wall décor, portraits and greeting
cards.</p></section><div class="grid">{cards}</div>""")

    def product(self, req, pid):
        with self.db.connect() as c:
            p = c.execute("SELECT * FROM products WHERE id=? AND active=1", (pid,)).fetchone()
        if not p:
            raise HttpError(404, "Product not found.")
        if p["price_cents"] and p["stock"]:
            action = (f'<p class="price">{usd(p["price_cents"])}</p>'
                      f'<form method="post" action="/cart"><input type="hidden" name="id" '
                      f'value="{p["id"]}"><label>Quantity<input type="number" name="qty" '
                      f'value="1" min="1" max="{p["stock"]}"></label>'
                      f'<button>Add to bag</button></form>')
        else:
            text = quote(f"Hello CocoCraft, I am interested in: {p['name']}")
            action = (f'<p>Made to order.</p><a class="button" '
                      f'href="https://wa.me/{WHATSAPP}?text={text}">Ask the price on WhatsApp</a>')
        return self.page(p["name"], f'<article><img class="big" src="/image/{e(p["image"])}" '
                         f'alt=""><h1>{e(p["name"])}</h1><p>{e(p["description"])}</p>'
                         f'{action}</article>')

    def read_cart(self, req):
        cart = {}
        for part in req.cookie("cart").split("."):
            match = re.fullmatch(r"(\d{1,9})-(\d{1,3})", part)
            if match and int(match[2]):
                cart[int(match[1])] = int(match[2])
        return cart

    def cart_lines(self, con, cart):
        lines = []
        for pid, qty in cart.items():
            p = con.execute("SELECT * FROM products WHERE id=? AND active=1 "
                            "AND price_cents>0", (pid,)).fetchone()
            if p:
                lines.append((p, qty))
        return lines

    def update_cart(self, req):
        cart = self.read_cart(req)
        pid = to_int(req.form.get("id"), 1)
        qty = to_int(req.form.get("qty"), 0, 99)
        if qty:
            cart[pid] = qty
        else:
            cart.pop(pid, None)
        value = ".".join(f"{k}-{v}" for k, v in list(cart.items())[:30])
        return redirect("/cart").cookie("cart", value)

    def available_methods(self, settings):
        ready = []
        if jazzcash.config() or settings["jazzcash_number"]:
            ready.append("jazzcash")
        if settings["easypaisa_number"]:
            ready.append("easypaisa")
        if settings["bank_details"]:
            ready.append("bank")
        return ready

    def cart(self, req):
        settings = self.db.settings()
        with self.db.connect() as c:
            lines = self.cart_lines(c, self.read_cart(req))
        if not lines:
            return self.page("Bag", '<h1>Your bag is empty</h1><a href="/">Browse the shop</a>')
        rows = "".join(
            f'<div class="row"><span>{e(p["name"])} × {q}</span><b>{usd(p["price_cents"]*q)}</b>'
            f'<form method="post" action="/cart"><input type="hidden" name="id" value="{p["id"]}">'
            f'<input type="hidden" name="qty" value="0"><button class="link">Remove</button>'
            f'</form></div>' for p, q in lines)
        delivery = to_cents(settings["delivery_usd"])
        total = sum(p["price_cents"] * q for p, q in lines) + delivery
        methods = self.available_methods(settings)
        if not settings["usd_pkr"] or not methods:
            checkout = "<p>Online checkout is not open yet. Please order on WhatsApp.</p>"
        else:
            options = "".join(
                f'<label class="choice"><input type="radio" name="method" value="{m}" required>'
                f' {METHODS[m]}</label>' for m in methods)
            checkout = f"""<h2>Checkout</h2><form method="post" action="/checkout">
<input type="hidden" name="checkout_id" value="{secrets.token_hex(16)}">
<label>Full name<input name="name" required maxlength="100"></label>
<label>Phone<input name="phone" type="tel" required maxlength="30"></label>
<label>Email (optional)<input name="email" type="email" maxlength="100"></label>
<label>Delivery address<textarea name="address" required maxlength="500"></textarea></label>
<fieldset><legend>Payment method</legend>{options}</fieldset>
<button>Place order</button></form>"""
        pkr = (f"<p>You pay about <b>Rs {to_pkr(total, settings['usd_pkr']):,}</b> "
               f"(1 USD = Rs {e(settings['usd_pkr'])})</p>" if settings["usd_pkr"] else "")
        return self.page("Bag", f'<h1>Your bag</h1>{rows}<div class="row"><span>Delivery</span>'
                         f'<b>{usd(delivery)}</b></div><div class="row total"><span>Total</span>'
                         f'<b>{usd(total)}</b></div>{pkr}{checkout}')

    def checkout(self, req):
        settings = self.db.settings()
        method = req.form.get("method", "")
        if method not in self.available_methods(settings) or not settings["usd_pkr"]:
            raise HttpError(400, "Choose an available payment method.")
        checkout_id = req.field("checkout_id", "checkout ID", 64)
        name = req.field("name", "your name", 100)
        phone = req.field("phone", "your phone number", 30)
        email = req.field("email", "email", 100, required=False)
        address = req.field("address", "your address", 500)
        with self.db.connect(write=True) as c:
            old = c.execute("SELECT * FROM orders WHERE checkout_id=?", (checkout_id,)).fetchone()
            if old:   # the button was pressed twice: show the same order
                return redirect(f'/order/{old["order_no"]}?t={old["token"]}')
            lines = self.cart_lines(c, self.read_cart(req))
            if not lines:
                raise HttpError(400, "Your bag is empty.")
            for p, qty in lines:
                done = c.execute("UPDATE products SET stock=stock-? WHERE id=? AND stock>=?",
                                 (qty, p["id"], qty)).rowcount
                if not done:
                    raise HttpError(409, f"Not enough stock for {p['name']}.")
            # Totals are always calculated here, never taken from the browser.
            total = (sum(p["price_cents"] * q for p, q in lines)
                     + to_cents(settings["delivery_usd"]))
            order_no = "CC-" + secrets.token_hex(4).upper()
            token = secrets.token_urlsafe(24)
            order_id = c.execute(
                "INSERT INTO orders(order_no,token,name,phone,email,address,method,"
                "total_cents,rate,total_pkr,checkout_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (order_no, token, name, phone, email, address, method, total,
                 settings["usd_pkr"], to_pkr(total, settings["usd_pkr"]), checkout_id)).lastrowid
            for p, qty in lines:
                c.execute("INSERT INTO order_items VALUES(?,?,?,?,?)",
                          (order_id, p["id"], p["name"], qty, p["price_cents"]))
        return redirect(f"/order/{order_no}?t={token}").cookie("cart", "", 0)

    def find_order(self, order_no, token):
        with self.db.connect() as c:
            order = c.execute("SELECT * FROM orders WHERE order_no=?", (order_no,)).fetchone()
        if not order or not secrets.compare_digest(order["token"].encode(), token.encode()):
            raise HttpError(404, "Order not found.")
        return order

    def order(self, req, order_no):
        o = self.find_order(order_no, req.query.get("t", ""))
        s = self.db.settings()
        link = f"/order/{o['order_no']}"
        body = (f"<h1>Order {e(o['order_no'])}</h1><p>Total {usd(o['total_cents'])} = "
                f"<b>Rs {o['total_pkr']:,}</b></p><p>Payment method: {METHODS[o['method']]}<br>"
                f"Payment: <b>{e(o['payment'].replace('_', ' '))}</b><br>"
                f"Order: <b>{e(o['status'])}</b></p>"
                "<p>Save this page's link to check your order later.</p>")
        if o["payment"] == "unpaid" and o["status"] != "cancelled":
            if o["method"] == "jazzcash" and jazzcash.config():
                body += (f'<form method="post" action="{link}/jazzcash">'
                         f'<input type="hidden" name="t" value="{e(o["token"])}">'
                         "<button>Pay with JazzCash</button></form>")
            else:
                if o["method"] == "bank":
                    where = e(s["bank_details"])
                else:
                    where = (f"{METHODS[o['method']]} number: {e(s[o['method'] + '_number'])}\n"
                             f"Account name: {e(s['wallet_title'])}")
                body += (f'<div class="box"><p>1. Send <b>Rs {o["total_pkr"]:,}</b> to:</p>'
                         f"<pre>{where}</pre><p>2. Enter the transaction ID below.</p>"
                         f'<form method="post" action="{link}/reference">'
                         f'<input type="hidden" name="t" value="{e(o["token"])}">'
                         '<label>Transaction ID<input name="reference" required maxlength="60">'
                         "</label><button>Submit for checking</button></form></div>")
        elif o["payment"] == "review":
            body += "<p>We will check your payment and confirm your order.</p>"
        return self.page("Your order", body)

    def reference(self, req, order_no):
        o = self.find_order(order_no, req.form.get("t", ""))
        ref = re.sub(r"\s+", "", req.field("reference", "the transaction ID", 60)).upper()
        if not re.fullmatch(r"[A-Z0-9\-]{5,40}", ref):
            raise HttpError(400, "A transaction ID has 5 to 40 letters or numbers.")
        if o["method"] == "jazzcash" and jazzcash.config():
            raise HttpError(400, "Please use the JazzCash payment button.")
        try:
            with self.db.connect(write=True) as c:
                # Only marks it for review. The owner confirms the money arrived.
                c.execute("UPDATE orders SET reference=?, payment='review' WHERE id=? "
                          "AND payment='unpaid' AND status!='cancelled'",
                          (f"{o['method']}:{ref}", o["id"]))
        except sqlite3.IntegrityError:
            raise HttpError(409, "That transaction ID has already been used.")
        return redirect(f"/order/{order_no}?t={o['token']}")

    # ---------- JazzCash gateway ----------
    def jazzcash_start(self, req, order_no):
        o = self.find_order(order_no, req.form.get("t", ""))
        cfg = jazzcash.config()
        if (not cfg or o["method"] != "jazzcash" or o["payment"] != "unpaid"
                or o["status"] == "cancelled"):
            raise HttpError(400, "This order cannot be paid with JazzCash.")
        ref, paisa = jazzcash.new_txn_ref(), o["total_pkr"] * 100
        with self.db.connect(write=True) as c:
            c.execute("INSERT INTO jazzcash_txns(txn_ref,order_id,amount_paisa) VALUES(?,?,?)",
                      (ref, o["id"], paisa))
        fields = jazzcash.checkout_fields(cfg, ref, o["order_no"], paisa)
        inputs = "".join(f'<input type="hidden" name="{e(k)}" value="{e(v)}">'
                         for k, v in fields.items())
        response = self.page("JazzCash", f'<h1>Continue to JazzCash</h1><form method="post" '
                             f'action="{e(cfg["url"])}">{inputs}<button>Continue</button></form>')
        host = urlsplit(cfg["url"])
        response.form_action = f"'self' {host.scheme}://{host.netloc}"
        return response

    def jazzcash_return(self, req):
        cfg, f = jazzcash.config(), req.form
        if not cfg or not jazzcash.verify(f, cfg):
            raise HttpError(400, "Payment response could not be verified.")
        with self.db.connect(write=True) as c:
            txn = c.execute("SELECT * FROM jazzcash_txns WHERE txn_ref=?",
                            (f.get("pp_TxnRefNo", ""),)).fetchone()
            if (not txn or f.get("pp_Amount") != str(txn["amount_paisa"])
                    or f.get("pp_MerchantID") != cfg["merchant_id"]
                    or f.get("pp_TxnCurrency") != "PKR"):
                raise HttpError(400, "Payment details do not match the order.")
            code = f.get("pp_ResponseCode", "")
            c.execute("UPDATE jazzcash_txns SET response_code=? WHERE txn_ref=?",
                      (code, txn["txn_ref"]))
            if code in jazzcash.PAID_CODES:
                c.execute("UPDATE orders SET payment=CASE WHEN status='cancelled' "
                          "THEN 'refund_due' ELSE 'paid' END WHERE id=? AND payment='unpaid'",
                          (txn["order_id"],))
            o = c.execute("SELECT * FROM orders WHERE id=?", (txn["order_id"],)).fetchone()
        return redirect(f"/order/{o['order_no']}?t={o['token']}")

    # ---------- custom orders and about ----------
    def custom(self, req):
        if req.method == "POST":
            values = (req.field("name", "your name", 100),
                      req.field("contact", "your phone or email", 100),
                      req.field("message", "your idea", 1000))
            with self.db.connect(write=True) as c:
                c.execute("INSERT INTO inquiries(name,contact,message) VALUES(?,?,?)", values)
            return self.page("Thank you", "<h1>Thank you!</h1><p>We will contact you soon.</p>")
        return self.page("Custom order", """<h1>Have a creative idea in mind?</h1>
<p>We welcome personalized designs, decorative textile artwork and bulk orders.</p>
<form method="post"><label>Name<input name="name" required maxlength="100"></label>
<label>Phone or email<input name="contact" required maxlength="100"></label>
<label>Your idea<textarea name="message" required maxlength="1000"></textarea></label>
<button>Send request</button></form>""")

    def about(self, req):
        return self.page("About", f"""<h1>Welcome to CocoCraft, where creativity meets
craftsmanship.</h1><p>We are a creative handmade-art business specializing in beautiful
needle-art and textured textile creations. Every design reflects creativity, patience,
detail and the beauty of handmade work.</p><h2>Our vision</h2><p>To share the beauty of
handmade art with customers around the world.</p><h2>Contact us</h2><p>Founder: Kanwal
Manzoor<br>Lahore, Pakistan<br><a href="mailto:{EMAIL}">{EMAIL}</a><br>
<a href="https://wa.me/{WHATSAPP}">+92 306 8822504</a></p>""")

    # ---------- admin ----------
    def session(self, req):
        data = self.sessions.get(req.cookie("admin"))
        return data if data and data[0] > time.time() else None

    def login(self, req):
        if req.method == "POST":
            recent = [t for t in self.failures.get(req.ip, []) if t > time.time() - 900]
            if len(recent) >= 5:
                raise HttpError(429, "Too many attempts. Wait 15 minutes.")
            if self.db.check_admin_password(req.form.get("password", "")):
                sid = secrets.token_urlsafe(32)
                self.sessions[sid] = (time.time() + 8 * 3600, secrets.token_urlsafe(24))
                self.failures.pop(req.ip, None)
                return redirect("/admin").cookie("admin", sid, 8 * 3600)
            self.failures[req.ip] = recent + [time.time()]
            raise HttpError(403, "Wrong password.")
        return self.page("Admin login", '<h1>Admin login</h1><form method="post">'
                         '<label>Password<input type="password" name="password" required>'
                         "</label><button>Log in</button></form>")

    def admin(self, req):
        session = self.session(req)
        if not session:
            return redirect("/admin/login")
        token = f'<input type="hidden" name="csrf" value="{session[1]}">'
        s = self.db.settings()
        with self.db.connect() as c:
            orders = c.execute("SELECT * FROM orders ORDER BY id DESC LIMIT 200").fetchall()
            items = c.execute("SELECT * FROM order_items").fetchall()
            products = c.execute("SELECT * FROM products ORDER BY id").fetchall()
            asks = c.execute("SELECT * FROM inquiries ORDER BY id DESC LIMIT 100").fetchall()

        def button(oid, action, label):
            return (f'<form method="post" action="/admin/order">{token}<input type="hidden" '
                    f'name="id" value="{oid}"><button name="action" value="{action}">{label}'
                    "</button></form>")

        order_html = ""
        for o in orders:
            what = ", ".join(f"{e(i['name'])} × {i['qty']}" for i in items
                             if i["order_id"] == o["id"])
            buttons = ""
            if o["payment"] == "review":
                buttons += (button(o["id"], "approve", "Money received")
                            + button(o["id"], "reject", "Reject ID"))
            if o["status"] != "cancelled":
                allowed = ["making", "shipped", "delivered"] if o["payment"] == "paid" else []
                buttons += "".join(button(o["id"], x, x.title()) for x in allowed
                                   if STATUSES.index(x) > STATUSES.index(o["status"]))
                if o["status"] in ("new", "making"):
                    buttons += button(o["id"], "cancelled", "Cancel")
            order_html += (
                f'<div class="box"><b>{e(o["order_no"])}</b> · {e(o["created"])}<br>{what}<br>'
                f'{e(o["name"])} · {e(o["phone"])} · {e(o["email"])}<br>{e(o["address"])}<br>'
                f'{METHODS[o["method"]]} · Rs {o["total_pkr"]:,} ({usd(o["total_cents"])})<br>'
                f'ID: {e((o["reference"] or "-").split(":", 1)[-1])}<br>Payment: <b>'
                f'{e(o["payment"])}</b> · Order: <b>{e(o["status"])}</b>'
                f'<div class="actions">{buttons}</div></div>')

        def product_form(p):
            pid = p["id"] if p else 0
            name = e(p["name"]) if p else ""
            text = e(p["description"]) if p else ""
            price = f'{p["price_cents"] / 100:.2f}' if p else ""
            stock = p["stock"] if p else 1
            shown = "checked" if not p or p["active"] else ""
            return (f'<form class="box" method="post" action="/admin/product">{token}'
                    f'<input type="hidden" name="id" value="{pid}">'
                    f'<label>Name<input name="name" value="{name}" required></label>'
                    f'<label>Description<textarea name="description" required>{text}</textarea>'
                    f'</label><label>Price (USD)<input name="price" value="{price}" required>'
                    f'</label><label>Stock<input type="number" name="stock" min="0" '
                    f'value="{stock}"></label><label>Photo (JPG or PNG)<input type="file" '
                    f'accept="image/jpeg,image/png" data-photo></label>'
                    f'<input type="hidden" name="photo"><label class="choice"><input '
                    f'type="checkbox" name="active" {shown}> Show in shop</label>'
                    "<button>Save product</button></form>")

        labels = {"usd_pkr": "Exchange rate: rupees for 1 USD",
                  "delivery_usd": "Delivery charge (USD)",
                  "jazzcash_number": "JazzCash number", "easypaisa_number": "Easypaisa number",
                  "wallet_title": "Wallet account name",
                  "bank_details": "Bank name, account title and IBAN"}
        settings = "".join(
            f'<label>{label}<textarea name="{k}" rows="{3 if k == "bank_details" else 1}">'
            f"{e(s[k])}</textarea></label>" for k, label in labels.items())
        inquiry_html = "".join(
            f'<div class="box"><b>{e(a["name"])}</b> · {e(a["contact"])}<br>{e(a["message"])}'
            "</div>" for a in asks) or "<p>No requests yet.</p>"
        return self.page("Admin", f"""<h1>Admin dashboard</h1>
<form method="post" action="/admin/logout">{token}<button class="link">Log out</button></form>
<h2>Orders</h2>{order_html or "<p>No orders yet.</p>"}
<h2>Shop settings</h2><form method="post" action="/admin/settings">{token}{settings}
<button>Save settings</button></form>
<h2>Products</h2>{"".join(product_form(p) for p in products)}
<h2>Add product</h2>{product_form(None)}
<h2>Custom order requests</h2>{inquiry_html}<script src="/static/admin.js"></script>""")

    def require_admin(self, req):
        session = self.session(req)
        if not session or not secrets.compare_digest(
                req.form.get("csrf", "").encode(), session[1].encode()):
            raise HttpError(403, "Please log in again.")

    def admin_logout(self, req):
        self.require_admin(req)
        self.sessions.pop(req.cookie("admin"), None)
        return redirect("/admin/login")

    def admin_settings(self, req):
        self.require_admin(req)
        rate = req.field("usd_pkr", "the exchange rate", 20, required=False)
        if rate:
            if not 0 < to_cents(rate):
                raise HttpError(400, "The exchange rate must be above zero.")
        values = {"usd_pkr": rate,
                  "delivery_usd": str(Decimal(to_cents(req.form.get("delivery_usd") or "0")) / 100)}
        for key in ("jazzcash_number", "easypaisa_number", "wallet_title", "bank_details"):
            values[key] = req.field(key, key, 500, required=False)
        with self.db.connect(write=True) as c:
            for key, value in values.items():
                c.execute("UPDATE settings SET value=? WHERE key=?", (value, key))
        return redirect("/admin")

    def admin_product(self, req):
        self.require_admin(req)
        pid = to_int(req.form.get("id"))
        row = [req.field("name", "a name", 100), req.field("description", "a description", 1000),
               to_cents(req.form.get("price", "")), to_int(req.form.get("stock"), 0, 10000),
               1 if "active" in req.form else 0]
        image = self.save_photo(req.form.get("photo", ""))
        with self.db.connect(write=True) as c:
            if pid:
                c.execute("UPDATE products SET name=?,description=?,price_cents=?,stock=?,"
                          "active=? WHERE id=?", row + [pid])
                if image:
                    c.execute("UPDATE products SET image=? WHERE id=?", (image, pid))
            else:
                c.execute("INSERT INTO products(name,description,price_cents,stock,active,image)"
                          " VALUES(?,?,?,?,?,?)", row + [image or "logo.jpg"])
        return redirect("/admin")

    def save_photo(self, data_url):
        if not data_url:
            return None
        try:
            raw = base64.b64decode(data_url.split(",", 1)[1], validate=True)
        except (IndexError, binascii.Error):
            raise HttpError(400, "The photo could not be read.")
        if raw.startswith(b"\xff\xd8\xff"):
            ext = ".jpg"
        elif raw.startswith(b"\x89PNG\r\n\x1a\n"):
            ext = ".png"
        else:
            raise HttpError(400, "Use a JPG or PNG photo.")
        if len(raw) > 4_000_000:
            raise HttpError(413, "The photo must be under 4 MB.")
        UPLOADS.mkdir(exist_ok=True)
        name = secrets.token_hex(12) + ext
        (UPLOADS / name).write_bytes(raw)
        return name

    def admin_order(self, req):
        self.require_admin(req)
        oid, action = to_int(req.form.get("id"), 1), req.form.get("action", "")
        with self.db.connect(write=True) as c:
            o = c.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
            if not o:
                raise HttpError(404, "Order not found.")
            if action == "approve" and o["payment"] == "review":
                c.execute("UPDATE orders SET payment=CASE WHEN status='cancelled' THEN "
                          "'refund_due' ELSE 'paid' END WHERE id=?", (oid,))
            elif action == "reject" and o["payment"] == "review":
                c.execute("UPDATE orders SET payment='unpaid', reference=NULL WHERE id=?", (oid,))
            elif action == "cancelled" and o["status"] in ("new", "making"):
                payment = "refund_due" if o["payment"] == "paid" else o["payment"]
                c.execute("UPDATE orders SET status='cancelled', payment=? WHERE id=?",
                          (payment, oid))
                for i in c.execute("SELECT * FROM order_items WHERE order_id=?", (oid,)).fetchall():
                    c.execute("UPDATE products SET stock=stock+? WHERE id=?",
                              (i["qty"], i["product_id"]))
            elif (action in ("making", "shipped", "delivered") and o["payment"] == "paid"
                  and o["status"] != "cancelled"
                  and STATUSES.index(action) > STATUSES.index(o["status"])):
                c.execute("UPDATE orders SET status=? WHERE id=?", (action, oid))
            else:
                raise HttpError(400, "That change is not allowed.")
        return redirect("/admin")

    # ---------- routing ----------
    def file(self, folder, name):
        path = folder / name
        if not re.fullmatch(r"[\w\-]+\.\w+", name) or path.suffix not in TYPES \
                or not path.is_file():
            raise HttpError(404, "File not found.")
        return Response(path.read_bytes(), ctype=TYPES[path.suffix])

    def image(self, req, name):
        return self.file(UPLOADS if (UPLOADS / name).is_file() else STATIC, name)

    def static(self, req, name):
        return self.file(STATIC, name)

    ROUTES = [
        ("GET", r"/", "home"), ("GET", r"/product/(\d{1,9})", "product"),
        ("GET", r"/cart", "cart"), ("POST", r"/cart", "update_cart"),
        ("POST", r"/checkout", "checkout"),
        ("GET", r"/order/(CC-[0-9A-F]{8})", "order"),
        ("POST", r"/order/(CC-[0-9A-F]{8})/reference", "reference"),
        ("POST", r"/order/(CC-[0-9A-F]{8})/jazzcash", "jazzcash_start"),
        ("POST", r"/jazzcash/return", "jazzcash_return"),
        ("GET", r"/custom", "custom"), ("POST", r"/custom", "custom"),
        ("GET", r"/about", "about"),
        ("GET", r"/admin", "admin"), ("GET", r"/admin/login", "login"),
        ("POST", r"/admin/login", "login"), ("POST", r"/admin/logout", "admin_logout"),
        ("POST", r"/admin/settings", "admin_settings"),
        ("POST", r"/admin/product", "admin_product"),
        ("POST", r"/admin/order", "admin_order"),
        ("GET", r"/static/([^/]+)", "static"), ("GET", r"/image/([^/]+)", "image"),
    ]

    def dispatch(self, env):
        try:
            req = Request(env)
            for method, pattern, handler in self.ROUTES:
                match = re.fullmatch(pattern, req.path)
                if match and method == req.method:
                    return getattr(self, handler)(req, *match.groups())
            raise HttpError(404, "Page not found.")
        except HttpError as error:
            return self.page("Sorry", f"<h1>{e(error.message)}</h1><a href='/'>Back to shop</a>",
                             f"{error.status} Error")

    def __call__(self, env, start_response):
        response = self.dispatch(env)
        response.headers += [
            ("Content-Length", str(len(response.body))),
            ("X-Content-Type-Options", "nosniff"), ("X-Frame-Options", "DENY"),
            ("Referrer-Policy", "no-referrer"),
            ("Content-Security-Policy",
             "default-src 'self'; object-src 'none'; base-uri 'none'; "
             f"frame-ancestors 'none'; form-action {response.form_action}"),
        ]
        start_response(response.status, response.headers)
        return [response.body]


class ThreadedServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True


def main():
    parser = argparse.ArgumentParser(description="Run the CocoCraft shop")
    parser.add_argument("--demo", action="store_true", help="sample prices, separate database")
    parser.add_argument("--lan", action="store_true", help="allow phones on your home Wi-Fi")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--reset-password", action="store_true")
    args = parser.parse_args()

    db = Database(ROOT / ("demo.db" if args.demo else "cococraft.db"))
    db.setup(demo=args.demo)
    if args.reset_password or "admin_hash" not in db.settings():
        password = db.set_admin_password()
        print(f"\n  ADMIN PASSWORD (shown once, write it down): {password}\n")
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    print(f"CocoCraft is running at http://localhost:{args.port}  (admin: /admin)")
    with make_server(host, args.port, App(db, args.demo), server_class=ThreadedServer) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")


if __name__ == "__main__":
    main()
