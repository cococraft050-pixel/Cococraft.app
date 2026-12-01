import { useEffect, useState } from 'react';
import { Instagram, MessageCircle, Minus, Plus, Trash2, X } from 'lucide-react';
import {
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  METHOD_LABELS,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
  centsToPkr,
  formatPkr,
  formatUsd,
} from '../lib/format.ts';
import type { CartItem, PaymentMethod, Product, StorefrontState } from '../types.ts';
import { ArtisanImage } from './ArtisanImage.tsx';

interface BagDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  products: Product[];
  settings: StorefrontState['settings'];
  onUpdateQty: (productId: number, qty: number) => void;
  onClearBag: () => void;
  onOrderCreated: (orderNo: string, token: string) => void;
}

export function BagDrawer({
  open,
  onClose,
  cart,
  products,
  settings,
  onUpdateQty,
  onClearBag,
  onOrderCreated,
}: BagDrawerProps) {
  const [checkoutId, setCheckoutId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!method && settings.available_methods.length > 0) {
      setMethod(settings.available_methods[0]);
    }
  }, [settings.available_methods, method]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const lines = cart
    .map((item) => {
      const product = products.find((p) => p.id === item.productId && p.price_cents > 0);
      return product ? { product, qty: item.qty } : null;
    })
    .filter((x): x is { product: Product; qty: number } => Boolean(x));

  const subtotalCents = lines.reduce((sum, l) => sum + l.product.price_cents * l.qty, 0);
  const deliveryCents = lines.length > 0 ? settings.delivery_cents : 0;
  const totalCents = subtotalCents + deliveryCents;
  const totalPkr = centsToPkr(totalCents, settings.usd_pkr);
  const canCheckout = Boolean(settings.usd_pkr) && settings.available_methods.length > 0;

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!method) {
      setError('Choose a payment method.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkout_id: checkoutId,
          name,
          phone,
          email,
          address,
          method,
          items: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not place your order.');
      }
      setCheckoutId(crypto.randomUUID());
      setName('');
      setPhone('');
      setEmail('');
      setAddress('');
      onClearBag();
      onClose();
      onOrderCreated(data.orderNo, data.token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not place your order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping bag">
      <div
        className="fixed inset-0 bg-[#1C1B19]/40 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative w-full max-w-md bg-[#FAF9F6] h-full overflow-y-auto border-l border-[#E5E0D8] flex flex-col">
        <div className="px-6 py-5 border-b border-[#E5E0D8] flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-[#1C1B19]">Your Bag</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#635E56] hover:text-[#1C1B19] rounded-md cursor-pointer focus-visible:outline-2 focus-visible:outline-[#3F5E45]"
            aria-label="Close bag"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 px-6 py-6 space-y-6">
          {lines.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-[#635E56] text-sm">Your bag is currently empty.</p>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center px-4 py-2 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] cursor-pointer"
              >
                Continue browsing
              </button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[#E5E0D8]">
                {lines.map(({ product, qty }) => (
                  <li key={product.id} className="py-4 flex gap-4">
                    <ArtisanImage
                      src={product.image}
                      alt={product.name}
                      className="w-20 h-16 object-cover rounded border border-[#E5E0D8] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#1C1B19] truncate">
                          {product.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(product.id, 0)}
                          className="text-[#635E56] hover:text-[#991B1B] p-1 cursor-pointer"
                          aria-label={`Remove ${product.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs text-[#635E56] mt-0.5 tabular-nums">
                        {formatUsd(product.price_cents)} each
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center border border-[#E5E0D8] rounded bg-white">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, Math.max(0, qty - 1))}
                            className="p-1.5 text-[#1C1B19] hover:bg-[#F2EFE9] cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-medium tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(product.id, Math.min(product.stock, qty + 1))
                            }
                            disabled={qty >= product.stock}
                            className="p-1.5 text-[#1C1B19] hover:bg-[#F2EFE9] disabled:opacity-40 cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-sm font-semibold text-[#1C1B19] tabular-nums">
                          {formatUsd(product.price_cents * qty)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="border-t border-[#E5E0D8] pt-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#635E56]">
                  <span>Delivery</span>
                  <span className="tabular-nums">{formatUsd(deliveryCents)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-[#1C1B19]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatUsd(totalCents)}</span>
                </div>
                {settings.usd_pkr && (
                  <p className="text-xs text-[#635E56] tabular-nums">
                    Approximate total in PKR: <strong className="text-[#1C1B19]">{formatPkr(totalPkr)}</strong>{' '}
                    (1 USD = Rs {settings.usd_pkr})
                  </p>
                )}
              </div>

              {!canCheckout ? (
                <div className="p-4 bg-[#F2EFE9] rounded-md border border-[#E5E0D8] text-sm space-y-3">
                  <p className="text-[#1C1B19] font-medium">
                    For orders, contact us on WhatsApp or Instagram.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`https://wa.me/${WHATSAPP_NUMBER}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>WhatsApp {WHATSAPP_DISPLAY}</span>
                    </a>
                    <a
                      href={INSTAGRAM_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E0D8] text-[#1C1B19] rounded-md hover:bg-[#FAF9F6]"
                    >
                      <Instagram className="w-3.5 h-3.5 text-[#3F5E45]" aria-hidden="true" />
                      <span>Instagram {INSTAGRAM_HANDLE}</span>
                    </a>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCheckout} className="border-t border-[#E5E0D8] pt-6 space-y-4">
                  <h3 className="font-display text-xl font-semibold text-[#1C1B19]">
                    Checkout Details
                  </h3>
                  {error && (
                    <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded">
                      {error}
                    </p>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                      Full name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                      Phone
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="03XX XXXXXXX"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                      Email (optional)
                    </label>
                    <input
                      type="email"
                      maxLength={100}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                      Delivery address
                    </label>
                    <textarea
                      required
                      maxLength={500}
                      rows={3}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
                    />
                  </div>
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-[#1C1B19] mb-1">
                      Payment method (advance payment, no COD)
                    </legend>
                    <div className="space-y-2">
                      {settings.available_methods.map((m) => (
                        <label
                          key={m}
                          className={`flex items-center gap-3 px-3 py-2.5 rounded-md border text-sm cursor-pointer transition-colors ${
                            method === m
                              ? 'border-[#3F5E45] bg-white font-medium text-[#1C1B19]'
                              : 'border-[#E5E0D8] bg-white/60 text-[#635E56]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="method"
                            value={m}
                            checked={method === m}
                            onChange={() => setMethod(m)}
                            required
                            className="accent-[#3F5E45]"
                          />
                          <span>{METHOD_LABELS[m]}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Placing order...' : 'Place order'}
                  </button>
                  <p className="text-xs text-[#635E56] pt-1">
                    Prefer to order directly? Message us on{' '}
                    <a
                      href={`https://wa.me/${WHATSAPP_NUMBER}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#3F5E45] font-medium hover:underline"
                    >
                      WhatsApp ({WHATSAPP_DISPLAY})
                    </a>{' '}
                    or{' '}
                    <a
                      href={INSTAGRAM_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#3F5E45] font-medium hover:underline"
                    >
                      Instagram ({INSTAGRAM_HANDLE})
                    </a>
                    .
                  </p>
                </form>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
