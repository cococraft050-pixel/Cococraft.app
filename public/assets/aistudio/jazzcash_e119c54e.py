"""JazzCash hosted checkout (Page Redirection): build and verify signed fields.

Credentials come from environment variables only. Never put them in the code.
Check the field list against the guide JazzCash gives you at merchant onboarding.
"""
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

PKT = timezone(timedelta(hours=5))
SANDBOX_URL = ("https://sandbox.jazzcash.com.pk/CustomerPortal/"
               "transactionmanagement/merchantform/")
LIVE_URL = ("https://payments.jazzcash.com.pk/CustomerPortal/"
            "transactionmanagement/merchantform/")
PAID_CODES = {"000", "121"}


def config():
    """Return the gateway settings, or None when the gateway is not set up."""
    cfg = {
        "merchant_id": os.environ.get("JAZZCASH_MERCHANT_ID", ""),
        "password": os.environ.get("JAZZCASH_PASSWORD", ""),
        "salt": os.environ.get("JAZZCASH_SALT", ""),
        "url": LIVE_URL if os.environ.get("JAZZCASH_MODE") == "live" else SANDBOX_URL,
    }
    public = os.environ.get("PUBLIC_URL", "").rstrip("/")
    if not all([cfg["merchant_id"], cfg["password"], cfg["salt"], public]):
        return None
    cfg["return_url"] = public + "/jazzcash/return"
    return cfg


def secure_hash(fields, salt):
    """HMAC-SHA256 over the salt plus non-empty pp* values sorted by name."""
    values = [str(fields[k]) for k in sorted(fields)
              if k.startswith("pp") and k != "pp_SecureHash" and str(fields[k]) != ""]
    message = "&".join([salt] + values)
    return hmac.new(salt.encode(), message.encode("utf-8"),
                    hashlib.sha256).hexdigest().upper()


def new_txn_ref():
    return "T" + datetime.now(PKT).strftime("%y%m%d%H%M%S") + secrets.token_hex(3).upper()


def checkout_fields(cfg, txn_ref, order_no, amount_paisa):
    now = datetime.now(PKT)
    fields = {
        "pp_Version": "1.1",
        "pp_TxnType": "",
        "pp_Language": "EN",
        "pp_MerchantID": cfg["merchant_id"],
        "pp_Password": cfg["password"],
        "pp_TxnRefNo": txn_ref,
        "pp_Amount": str(amount_paisa),          # PKR x 100
        "pp_TxnCurrency": "PKR",                 # JazzCash accepts PKR only
        "pp_TxnDateTime": now.strftime("%Y%m%d%H%M%S"),
        "pp_TxnExpiryDateTime": (now + timedelta(days=1)).strftime("%Y%m%d%H%M%S"),
        "pp_BillReference": order_no.replace("-", ""),
        "pp_Description": "CocoCraft order",
        "pp_ReturnURL": cfg["return_url"],
    }
    fields["pp_SecureHash"] = secure_hash(fields, cfg["salt"])
    return fields


def verify(fields, cfg):
    received = fields.get("pp_SecureHash", "").upper()
    return hmac.compare_digest(received.encode(),
                               secure_hash(fields, cfg["salt"]).encode())
