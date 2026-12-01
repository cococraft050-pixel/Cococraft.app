import crypto from 'node:crypto';

const SANDBOX_URL =
  'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/';
const LIVE_URL =
  'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/';

export const PAID_CODES = new Set(['000', '121']);

export interface JazzCashConfig {
  merchant_id: string;
  password: string;
  salt: string;
  url: string;
  return_url: string;
}

export function getJazzCashConfig(): JazzCashConfig | null {
  const merchant_id = (process.env.JAZZCASH_MERCHANT_ID || '').trim();
  const password = (process.env.JAZZCASH_PASSWORD || '').trim();
  const salt = (process.env.JAZZCASH_SALT || '').trim();
  const publicUrl = (process.env.PUBLIC_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!merchant_id || !password || !salt || !publicUrl) {
    return null;
  }
  const url = process.env.JAZZCASH_MODE === 'live' ? LIVE_URL : SANDBOX_URL;
  return {
    merchant_id,
    password,
    salt,
    url,
    return_url: `${publicUrl}/jazzcash/return`,
  };
}

function formatPktDate(date: Date): string {
  // PKT is UTC+5
  const pkt = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(pkt.getUTCFullYear()) +
    pad(pkt.getUTCMonth() + 1) +
    pad(pkt.getUTCDate()) +
    pad(pkt.getUTCHours()) +
    pad(pkt.getUTCMinutes()) +
    pad(pkt.getUTCSeconds())
  );
}

export function secureHash(fields: Record<string, string>, salt: string): string {
  const values = Object.keys(fields)
    .sort()
    .filter((k) => k.startsWith('pp') && k !== 'pp_SecureHash' && String(fields[k] ?? '') !== '')
    .map((k) => String(fields[k]));
  const message = [salt, ...values].join('&');
  return crypto.createHmac('sha256', salt).update(message, 'utf8').digest('hex').toUpperCase();
}

export function newTxnRef(): string {
  const pkt = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    String(pkt.getUTCFullYear()).slice(-2) +
    pad(pkt.getUTCMonth() + 1) +
    pad(pkt.getUTCDate()) +
    pad(pkt.getUTCHours()) +
    pad(pkt.getUTCMinutes()) +
    pad(pkt.getUTCSeconds());
  return 'T' + stamp + crypto.randomBytes(3).toString('hex').toUpperCase();
}

export function buildCheckoutFields(
  cfg: JazzCashConfig,
  txnRef: string,
  orderNo: string,
  amountPaisa: number,
): Record<string, string> {
  const now = new Date();
  const expiry = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const fields: Record<string, string> = {
    pp_Version: '1.1',
    pp_TxnType: '',
    pp_Language: 'EN',
    pp_MerchantID: cfg.merchant_id,
    pp_Password: cfg.password,
    pp_TxnRefNo: txnRef,
    pp_Amount: String(amountPaisa),
    pp_TxnCurrency: 'PKR',
    pp_TxnDateTime: formatPktDate(now),
    pp_TxnExpiryDateTime: formatPktDate(expiry),
    pp_BillReference: orderNo.replace(/-/g, ''),
    pp_Description: 'CocoCraft order',
    pp_ReturnURL: cfg.return_url,
  };
  fields.pp_SecureHash = secureHash(fields, cfg.salt);
  return fields;
}

export function verifyJazzCashReturn(
  fields: Record<string, string>,
  cfg: JazzCashConfig,
): boolean {
  const received = String(fields.pp_SecureHash || '').toUpperCase();
  const expected = secureHash(fields, cfg.salt);
  if (!received || received.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(received, 'utf8'), Buffer.from(expected, 'utf8'));
}
