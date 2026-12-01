"""Run with:  python -m unittest -v"""
import io
import os
import re
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlencode
from unittest import mock

import jazzcash
from app import App
from db import Database

GATEWAY = {"JAZZCASH_MERCHANT_ID": "TEST1", "JAZZCASH_PASSWORD": "pw",
           "JAZZCASH_SALT": "salt123", "PUBLIC_URL": "https://shop.example"}


class ShopTest(unittest.TestCase):
    def setUp(self):
        env = mock.patch.dict(os.environ, {}, clear=False)
        env.start()
        self.addCleanup(env.stop)
        for key in list(GATEWAY) + ["JAZZCASH_MODE"]:
            os.environ.pop(key, None)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Database(Path(folder.name) / "t.db")
        self.db.setup(demo=True)
        self.db.set_admin_password("correct-password")
        self.app = App(self.db, demo=True)

    def call(self, path, form=None, cookie=""):
        path, _, query = path.partition("?")
        body = urlencode(form or {}).encode()
        env = {"REQUEST_METHOD": "GET" if form is None else "POST", "PATH_INFO": path,
               "QUERY_STRING": query, "HTTP_COOKIE": cookie, "REMOTE_ADDR": "1.1.1.1",
               "CONTENT_LENGTH": str(len(body)), "wsgi.input": io.BytesIO(body)}
        out = {}
        page = b"".join(self.app(env, lambda s, h: out.update(status=s, headers=h)))
        return int(out["status"][:3]), dict(out["headers"]), page.decode("utf-8", "replace")

    def row(self, sql):
        with self.db.connect() as c:
            return c.execute(sql).fetchone()

    def order(self, method="easypaisa", checkout_id="abc", qty=1):
        form = {"checkout_id": checkout_id, "name": "Sara", "phone": "0300",
                "address": "Lahore", "method": method, "total": "1"}
        status, headers, _ = self.call("/checkout", form, f"cart=1-{qty}")
        return status, headers.get("Location", "")

    def admin(self):
        _, headers, _ = self.call("/admin/login", {"password": "correct-password"})
        cookie = headers["Set-Cookie"].split(";")[0]
        page = self.call("/admin", cookie=cookie)[2]
        return cookie, re.search(r'name="csrf" value="([^"]+)"', page)[1]

    def test_pages_load(self):
        for path in ("/", "/product/1", "/cart", "/custom", "/about", "/admin/login"):
            self.assertEqual(self.call(path)[0], 200, path)

    def test_server_sets_total_and_reduces_stock(self):
        status, url = self.order(qty=2)
        self.assertEqual(status, 303)
        o = self.row("SELECT * FROM orders")
        self.assertEqual((o["total_cents"], o["total_pkr"]), (5200, 14560))
        self.assertEqual(self.row("SELECT stock FROM products WHERE id=1")[0], 3)
        self.assertEqual(self.call(url)[0], 200)
        self.assertEqual(self.call(url.split("?")[0] + "?t=wrong")[0], 404)

    def test_double_click_makes_one_order(self):
        self.order()
        self.order()
        self.assertEqual(self.row("SELECT COUNT(*) FROM orders")[0], 1)

    def test_cod_is_removed_and_oversell_blocked(self):
        self.assertEqual(self.order(method="cod")[0], 400)
        self.assertEqual(self.order(qty=99)[0], 409)
        self.assertNotIn("Cash on", self.call("/cart", cookie="cart=1-1")[2])

    def test_manual_payment_needs_admin_approval(self):
        _, url = self.order()
        path, token = url.split("?t=")
        self.call(path + "/reference", {"t": token, "reference": "TID 12345"})
        self.assertEqual(self.row("SELECT payment FROM orders")[0], "review")
        change = {"id": "1", "action": "approve"}
        self.assertEqual(self.call("/admin/order", change)[0], 403)
        cookie, csrf = self.admin()
        self.assertEqual(self.call("/admin/order", change, cookie)[0], 403)  # no CSRF
        self.call("/admin/order", {**change, "csrf": csrf}, cookie)
        self.assertEqual(self.row("SELECT payment FROM orders")[0], "paid")

    def test_transaction_id_cannot_be_reused(self):
        for number in ("a", "b"):
            _, url = self.order(checkout_id=number)
            path, token = url.split("?t=")
            status = self.call(path + "/reference", {"t": token, "reference": "SAME123"})[0]
        self.assertEqual(status, 409)

    def test_cancel_restores_stock_once(self):
        self.order(qty=2)
        cookie, csrf = self.admin()
        change = {"id": "1", "action": "cancelled", "csrf": csrf}
        self.call("/admin/order", change, cookie)
        self.assertEqual(self.call("/admin/order", change, cookie)[0], 400)
        self.assertEqual(self.row("SELECT stock FROM products WHERE id=1")[0], 5)

    def test_login_is_rate_limited(self):
        codes = [self.call("/admin/login", {"password": "no"})[0] for _ in range(6)]
        self.assertEqual(codes, [403] * 5 + [429])

    def test_customer_text_is_escaped(self):
        self.call("/custom", {"name": "<script>x</script>", "contact": "1", "message": "hi"})
        cookie, _ = self.admin()
        self.assertNotIn("<script>x", self.call("/admin", cookie=cookie)[2])

    def test_jazzcash_signed_response(self):
        os.environ.update(GATEWAY)
        _, url = self.order(method="jazzcash")
        path, token = url.split("?t=")
        status, _, page = self.call(path + "/jazzcash", {"t": token})
        self.assertEqual(status, 200)
        sent = dict(re.findall(r'name="(pp_\w+)" value="([^"]*)"', page))
        self.assertEqual((sent["pp_TxnCurrency"], sent["pp_Amount"]), ("PKR", "756000"))
        reply = {**sent, "pp_ResponseCode": "000"}
        reply["pp_SecureHash"] = jazzcash.secure_hash(reply, "salt123")
        self.assertEqual(self.call("/jazzcash/return", {**reply, "pp_Amount": "100"})[0], 400)
        self.assertEqual(self.row("SELECT payment FROM orders")[0], "unpaid")
        wrong = {**reply, "pp_Amount": "100"}
        wrong["pp_SecureHash"] = jazzcash.secure_hash(wrong, "salt123")
        self.assertEqual(self.call("/jazzcash/return", wrong)[0], 400)
        self.assertEqual(self.call("/jazzcash/return", reply)[0], 303)
        self.assertEqual(self.call("/jazzcash/return", reply)[0], 303)  # repeat is harmless
        self.assertEqual(self.row("SELECT payment FROM orders")[0], "paid")


if __name__ == "__main__":
    unittest.main()
