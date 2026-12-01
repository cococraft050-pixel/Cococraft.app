import { useCallback, useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, CreditCard, Search, XCircle } from 'lucide-react';
import {
  METHOD_LABELS,
  PAYMENT_LABELS,
  STATUS_LABELS,
  formatPkr,
  formatUsd,
} from '../lib/format.ts';
import type { OrderPublic } from '../types.ts';

interface OrderPageProps {
  orderNo?: string;
  token?: string;
  onNavigateOrder: (orderNo: string, token: string) => void;
}

export function OrderPage({ orderNo, token, onNavigateOrder }: OrderPageProps) {
  const [lookupNo, setLookupNo] = useState(orderNo || '');
  const [lookupToken, setLookupToken] = useState(token || '');
  const [order, setOrder] = useState<OrderPublic | null>(null);
  const [loading, setLoading] = useState(Boolean(orderNo && token));
  const [error, setError] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [submittingRef, setSubmittingRef] = useState(false);
  const [submittingJazzCash, setSubmittingJazzCash] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadOrder = useCallback(async (no: string, tok: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(no.trim().toUpperCase())}?t=${encodeURIComponent(tok.trim())}`,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Order not found.');
      }
      setOrder(data);
    } catch (err: unknown) {
      setOrder(null);
      setError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (orderNo && token) {
      setLookupNo(orderNo);
      setLookupToken(token);
      loadOrder(orderNo, token);
    } else {
      setOrder(null);
      setLoading(false);
    }
  }, [orderNo, token, loadOrder]);

  function handleLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanNo = lookupNo.trim().toUpperCase();
    const cleanTok = lookupToken.trim();
    if (!cleanNo || !cleanTok) return;
    onNavigateOrder(cleanNo, cleanTok);
  }

  async function handleReferenceSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!orderNo || !token) return;
    setError('');
    setSubmittingRef(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNo)}/reference`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, reference: referenceInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit transaction ID.');
      }
      setReferenceInput('');
      await loadOrder(orderNo, token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not submit transaction ID.');
    } finally {
      setSubmittingRef(false);
    }
  }

  async function handleJazzCashPay() {
    if (!orderNo || !token) return;
    setError('');
    setSubmittingJazzCash(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNo)}/jazzcash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not start JazzCash payment.');
      }
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = data.url;
      for (const [k, v] of Object.entries(data.fields as Record<string, string>)) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = k;
        input.value = v;
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not start JazzCash payment.');
      setSubmittingJazzCash(false);
    }
  }

  function handleCopyLink() {
    navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (!orderNo || !token) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-4xl font-semibold text-[#1C1B19]">Track Your Order</h1>
          <p className="text-sm text-[#635E56]">
            Enter the order number and secret token from your checkout confirmation link.
          </p>
        </div>

        <form
          onSubmit={handleLookupSubmit}
          className="bg-white border border-[#E5E0D8] rounded-lg p-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1">
              Order Number
            </label>
            <input
              type="text"
              required
              placeholder="CC-1A2B3C4D"
              value={lookupNo}
              onChange={(e) => setLookupNo(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1">
              Order Token
            </label>
            <input
              type="text"
              required
              placeholder="From your order link (?t=...)"
              value={lookupToken}
              onChange={(e) => setLookupToken(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] cursor-pointer"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>View order</span>
          </button>
        </form>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-sm text-[#635E56]">
        Loading order details...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16 space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#1C1B19]">Order not found</h1>
        <p className="text-sm text-[#635E56]">
          {error || 'Check that you used the complete tracking link from your order receipt.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigateOrder('', '')}
          className="px-4 py-2 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] cursor-pointer"
        >
          Try another order number
        </button>
      </div>
    );
  }

  const PaymentIcon =
    order.payment === 'paid'
      ? CheckCircle2
      : order.payment === 'refund_due'
        ? XCircle
        : Clock;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E0D8] pb-6">
        <div>
          <p className="text-xs text-[#635E56] tabular-nums">Placed {order.created} PKT</p>
          <h1 className="font-display text-4xl font-semibold text-[#1C1B19] mt-1 font-mono">
            Order {order.order_no}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-[#E5E0D8] rounded-md text-[#1C1B19] hover:bg-[#F2EFE9] self-start cursor-pointer whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#3F5E45]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Link copied' : 'Save tracking link'}</span>
        </button>
      </div>

      {error && (
        <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 rounded-md">
          {error}
        </p>
      )}

      {/* Status & Total summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#635E56]">Total Amount</p>
          <p className="text-xl font-semibold text-[#1C1B19] tabular-nums">
            {formatPkr(order.total_pkr)}
          </p>
          <p className="text-xs text-[#635E56] tabular-nums">
            {formatUsd(order.total_cents)} · 1 USD = Rs {order.rate}
          </p>
        </div>
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#635E56]">Payment ({METHOD_LABELS[order.method]})</p>
          <p className="inline-flex items-center gap-1.5 text-base font-semibold text-[#1C1B19] pt-0.5">
            <PaymentIcon className="w-4 h-4 text-[#3F5E45]" aria-hidden="true" />
            <span>{PAYMENT_LABELS[order.payment]}</span>
          </p>
          {order.reference && (
            <p className="text-xs text-[#635E56] font-mono">ID: {order.reference}</p>
          )}
        </div>
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#635E56]">Order Progress</p>
          <p className="text-base font-semibold text-[#1C1B19] pt-0.5">
            {STATUS_LABELS[order.status]}
          </p>
          <p className="text-xs text-[#635E56]">Recipient: {order.name}</p>
        </div>
      </div>

      {/* Payment action */}
      {order.payment === 'unpaid' && order.status !== 'cancelled' && (
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-6 sm:p-8 space-y-5">
          {order.payment_instructions.gateway_enabled ? (
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[#1C1B19]">
                Complete Payment with JazzCash
              </h2>
              <p className="text-sm text-[#635E56]">
                You will be redirected to the JazzCash payment portal to pay{' '}
                <strong className="text-[#1C1B19]">{formatPkr(order.total_pkr)}</strong>.
              </p>
              <button
                type="button"
                onClick={handleJazzCashPay}
                disabled={submittingJazzCash}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] disabled:opacity-50 cursor-pointer"
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                <span>{submittingJazzCash ? 'Redirecting...' : 'Pay with JazzCash'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[#1C1B19]">
                  Send Payment & Submit Transaction ID
                </h2>
                <p className="text-sm text-[#635E56]">
                  1. Transfer <strong className="text-[#1C1B19] tabular-nums">{formatPkr(order.total_pkr)}</strong> to the account below.
                </p>
              </div>

              <pre className="bg-[#FAF9F6] border border-[#E5E0D8] rounded-md p-4 text-sm font-mono text-[#1C1B19] whitespace-pre-wrap">
                {order.method === 'bank'
                  ? order.payment_instructions.bank_details
                  : `${METHOD_LABELS[order.method]} number: ${
                      order.method === 'jazzcash'
                        ? order.payment_instructions.jazzcash_number
                        : order.payment_instructions.easypaisa_number
                    }\nAccount name: ${order.payment_instructions.wallet_title}`}
              </pre>

              <form onSubmit={handleReferenceSubmit} className="space-y-3 pt-1">
                <label className="block text-sm font-medium text-[#1C1B19]">
                  2. Enter your Transaction ID (TID)
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    required
                    maxLength={60}
                    placeholder="e.g. TID12345678"
                    value={referenceInput}
                    onChange={(e) => setReferenceInput(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
                  />
                  <button
                    type="submit"
                    disabled={submittingRef}
                    className="px-5 py-2 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {submittingRef ? 'Submitting...' : 'Submit for checking'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {order.payment === 'review' && (
        <div className="bg-[#F2EFE9] border border-[#E5E0D8] rounded-lg p-5 text-sm text-[#1C1B19]">
          Your transaction ID (<span className="font-mono font-medium">{order.reference}</span>) has been received. We will verify the transfer in our account and confirm your order shortly.
        </div>
      )}

      {/* Itemized receipt */}
      <div className="bg-white border border-[#E5E0D8] rounded-lg p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#1C1B19]">Items in this Order</h2>
        <ul className="divide-y divide-[#E5E0D8] text-sm">
          {order.items.map((item, idx) => (
            <li key={`${item.product_id}-${idx}`} className="py-3 flex justify-between gap-4">
              <span className="text-[#1C1B19]">
                {item.name} × {item.qty}
              </span>
              <span className="font-medium text-[#1C1B19] tabular-nums">
                {formatUsd(item.price_cents * item.qty)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
