import type { OrderStatus, PaymentMethod, PaymentState } from '../types.ts';

export const WHATSAPP_NUMBER = '923068822504';
export const WHATSAPP_DISPLAY = '+92 306 8822504';
export const INSTAGRAM_URL = 'https://www.instagram.com/cococraft050/';
export const INSTAGRAM_HANDLE = '@cococraft050';
export const CONTACT_EMAIL = 'cococraft050@gmail.com';

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  bank: 'Bank Transfer',
};

export const PAYMENT_LABELS: Record<PaymentState, string> = {
  unpaid: 'Awaiting payment',
  review: 'Payment under review',
  paid: 'Paid',
  refund_due: 'Refund due',
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'New order',
  making: 'In crafting',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function centsToPkr(cents: number, rateStr: string): number {
  const rate = Number(rateStr);
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  return Math.round((cents * rate) / 100);
}

export function formatPkr(amountPkr: number): string {
  return `Rs ${amountPkr.toLocaleString('en-US')}`;
}
