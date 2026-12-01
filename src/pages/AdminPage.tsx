import { useCallback, useEffect, useState } from 'react';
import { Lock, LogOut, Plus, Save, Upload } from 'lucide-react';
import { ArtisanImage } from '../components/ArtisanImage.tsx';
import {
  METHOD_LABELS,
  PAYMENT_LABELS,
  STATUS_LABELS,
  formatPkr,
  formatUsd,
} from '../lib/format.ts';
import type { AdminOrder, Inquiry, Product, ShopSettings } from '../types.ts';

interface AdminPageProps {
  onStorefrontRefresh: () => void;
}

type AdminTab = 'orders' | 'products' | 'settings' | 'inquiries';

const ORDER_STATUSES = ['new', 'making', 'shipped', 'delivered', 'cancelled'] as const;

export function AdminPage({ onStorefrontRefresh }: AdminPageProps) {
  const [token, setToken] = useState<string>('');
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    authenticated: boolean;
    usesEnvPassword: boolean;
  }>({
    loaded: false,
    configured: true,
    authenticated: false,
    usesEnvPassword: false,
  });

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<AdminTab>('orders');
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const fetchAuthStatus = useCallback(async (currentToken: string) => {
    const res = await fetch('/api/admin/auth-status', {
      headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : {},
    });
    const data = await res.json();
    setAuthStatus({
      loaded: true,
      configured: Boolean(data.configured),
      authenticated: Boolean(data.authenticated),
      usesEnvPassword: Boolean(data.usesEnvPassword),
    });
  }, []);

  const loadDashboard = useCallback(async (currentToken: string) => {
    if (!currentToken) return;
    const res = await fetch('/api/admin/dashboard', {
      headers: { Authorization: `Bearer ${currentToken}` },
    });
    if (res.status === 401) {
      setToken('');
      setAuthStatus((prev) => ({ ...prev, authenticated: false }));
      return;
    }
    const data = await res.json();
    setOrders(data.orders || []);
    setProducts(data.products || []);
    setSettings(data.settings || null);
    setInquiries(data.inquiries || []);
  }, []);

  useEffect(() => {
    fetchAuthStatus(token);
  }, [fetchAuthStatus, token]);

  useEffect(() => {
    if (authStatus.authenticated && token) {
      loadDashboard(token);
    }
  }, [authStatus.authenticated, token, loadDashboard]);

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    if (password.length < 8) {
      setAuthError('Choose a password of at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not set admin password.');
      setPassword('');
      setConfirmPassword('');
      setToken(data.token);
      await fetchAuthStatus(data.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Could not set admin password.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Wrong password.');
      setPassword('');
      setToken(data.token);
      await fetchAuthStatus(data.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Wrong password.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    setToken('');
    setOrders([]);
    setAuthStatus((prev) => ({ ...prev, authenticated: false }));
  }

  async function handleOrderAction(orderId: number, action: string) {
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update order.');
      setOrders(data.orders || []);
      onStorefrontRefresh();
      setNotice('Order status updated.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update order.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...settings,
          demo_mode: settings.demo_mode === '1',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save settings.');
      setSettings(data.settings);
      onStorefrontRefresh();
      setNotice('Shop settings saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    }
  }

  async function handleSaveProduct(payload: {
    id?: number;
    name: string;
    category: string;
    description: string;
    price: string;
    stock: number;
    active: boolean;
    photoDataUrl?: string;
  }) {
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save product.');
      setProducts(data.products || []);
      onStorefrontRefresh();
      setNotice(payload.id ? 'Product updated.' : 'New product added.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save product.');
    }
  }

  if (!authStatus.loaded) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-sm text-[#635E56]">
        Checking studio session...
      </div>
    );
  }

  if (!authStatus.authenticated) {
    const isClaimFlow = !authStatus.configured && !authStatus.usesEnvPassword;
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-7 space-y-5">
          <div className="flex items-center gap-2.5 text-[#1C1B19]">
            <Lock className="w-5 h-5 text-[#3F5E45]" aria-hidden="true" />
            <h1 className="font-display text-3xl font-semibold">
              {isClaimFlow ? 'Claim Admin Access' : 'Admin Login'}
            </h1>
          </div>

          <p className="text-sm text-[#635E56] leading-relaxed">
            {isClaimFlow
              ? 'Set your CocoCraft studio password to unlock order verification, exchange rates, and product management.'
              : 'Sign in to manage CocoCraft orders, products, exchange rates, and payment accounts.'}
          </p>

          {authError && (
            <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded">
              {authError}
            </p>
          )}

          <form onSubmit={isClaimFlow ? handleClaim : handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                {isClaimFlow ? 'New admin password (min 8 characters)' : 'Password'}
              </label>
              <input
                type="password"
                required
                minLength={isClaimFlow ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
              />
            </div>

            {isClaimFlow && (
              <div>
                <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                  Confirm password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 px-4 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Please wait...'
                : isClaimFlow
                  ? 'Set admin password'
                  : 'Log in'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E0D8] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1B19]">
            Studio Admin Dashboard
          </h1>
          <p className="text-sm text-[#635E56] mt-1">
            Verify incoming transfers, update exchange rates, and manage collections.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-[#E5E0D8] rounded-md text-[#1C1B19] hover:bg-[#F2EFE9] self-start cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Log out</span>
        </button>
      </div>

      {/* Segmented Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="inline-flex items-center gap-1 p-1 bg-[#F2EFE9] rounded-md overflow-x-auto max-w-full"
      >
        {(
          [
            { key: 'orders', label: `Orders (${orders.length})` },
            { key: 'products', label: `Products (${products.length})` },
            { key: 'settings', label: 'Shop Settings' },
            { key: 'inquiries', label: `Custom Requests (${inquiries.length})` },
          ] as Array<{ key: AdminTab; label: string }>
        ).map((item) => (
          <button
            key={item.key}
            role="tab"
            type="button"
            aria-selected={tab === item.key}
            onClick={() => {
              setTab(item.key);
              setNotice('');
              setError('');
            }}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              tab === item.key
                ? 'bg-white text-[#1C1B19] shadow-xs'
                : 'text-[#635E56] hover:text-[#1C1B19]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <p className="text-sm text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-2.5 rounded-md">
          {notice}
        </p>
      )}
      {error && (
        <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 rounded-md">
          {error}
        </p>
      )}

      {/* Orders Tab */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white border border-[#E5E0D8] rounded-lg p-10 text-center text-sm text-[#635E56]">
              No orders placed yet.
            </div>
          ) : (
            orders.map((order) => {
              const allowedProgress =
                order.payment === 'paid' && order.status !== 'cancelled'
                  ? (['making', 'shipped', 'delivered'] as const).filter(
                      (st) => ORDER_STATUSES.indexOf(st) > ORDER_STATUSES.indexOf(order.status),
                    )
                  : [];

              return (
                <div
                  key={order.id}
                  className="bg-white border border-[#E5E0D8] rounded-lg p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E0D8] pb-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-mono font-semibold text-[#1C1B19]">
                        {order.order_no}
                      </span>
                      <span className="text-[#635E56]" aria-hidden="true">·</span>
                      <span className="text-[#635E56] tabular-nums">{order.created}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#1C1B19]">
                      <span>Payment: {PAYMENT_LABELS[order.payment]}</span>
                      <span aria-hidden="true">·</span>
                      <span>Status: {STATUS_LABELS[order.status]}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="space-y-1">
                      <p className="font-medium text-[#1C1B19]">
                        {order.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
                      </p>
                      <p className="text-[#635E56]">
                        {order.name} · {order.phone} {order.email ? `· ${order.email}` : ''}
                      </p>
                      <p className="text-[#635E56]">{order.address}</p>
                    </div>
                    <div className="space-y-1 md:text-right tabular-nums">
                      <p className="font-semibold text-[#1C1B19]">
                        {formatPkr(order.total_pkr)} ({formatUsd(order.total_cents)})
                      </p>
                      <p className="text-[#635E56]">{METHOD_LABELS[order.method]}</p>
                      <p className="text-xs font-mono text-[#635E56]">
                        Transaction ID: {order.reference ? order.reference.split(':').slice(1).join(':') : '—'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    {order.payment === 'review' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOrderAction(order.id, 'approve')}
                          className="px-3.5 py-1.5 text-xs font-medium bg-[#3F5E45] text-white rounded hover:bg-[#324C37] cursor-pointer"
                        >
                          Money received
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOrderAction(order.id, 'reject')}
                          className="px-3.5 py-1.5 text-xs font-medium bg-white border border-[#E5E0D8] text-[#991B1B] rounded hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          Reject ID
                        </button>
                      </>
                    )}
                    {allowedProgress.map((nextStatus) => (
                      <button
                        key={nextStatus}
                        type="button"
                        onClick={() => handleOrderAction(order.id, nextStatus)}
                        className="px-3.5 py-1.5 text-xs font-medium bg-[#F2EFE9] text-[#1C1B19] rounded hover:bg-[#E5E0D8] cursor-pointer"
                      >
                        Mark {STATUS_LABELS[nextStatus]}
                      </button>
                    ))}
                    {order.status !== 'cancelled' &&
                      (order.status === 'new' || order.status === 'making') && (
                        <button
                          type="button"
                          onClick={() => handleOrderAction(order.id, 'cancelled')}
                          className="px-3.5 py-1.5 text-xs font-medium bg-white border border-[#E5E0D8] text-[#635E56] rounded hover:text-[#991B1B] cursor-pointer"
                        >
                          Cancel order
                        </button>
                      )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Products Tab */}
      {tab === 'products' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {products.map((product) => (
              <ProductEditorCard
                key={product.id}
                product={product}
                onSave={handleSaveProduct}
              />
            ))}
          </div>

          <div className="border-t border-[#E5E0D8] pt-8">
            <h2 className="font-display text-2xl font-semibold text-[#1C1B19] mb-4">
              Add New Product
            </h2>
            <ProductEditorCard onSave={handleSaveProduct} />
          </div>
        </div>
      )}

      {/* Shop Settings Tab */}
      {tab === 'settings' && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-2xl bg-white border border-[#E5E0D8] rounded-lg p-6 sm:p-8 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                Exchange rate (PKR for 1 USD)
              </label>
              <input
                type="text"
                value={settings.usd_pkr}
                onChange={(e) => setSettings({ ...settings, usd_pkr: e.target.value })}
                placeholder="280"
                className="w-full px-3 py-2 text-sm tabular-nums bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                Delivery charge (USD)
              </label>
              <input
                type="text"
                value={settings.delivery_usd}
                onChange={(e) => setSettings({ ...settings, delivery_usd: e.target.value })}
                placeholder="2"
                className="w-full px-3 py-2 text-sm tabular-nums bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                JazzCash number
              </label>
              <input
                type="text"
                value={settings.jazzcash_number}
                onChange={(e) => setSettings({ ...settings, jazzcash_number: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19] mb-1">
                Easypaisa number
              </label>
              <input
                type="text"
                value={settings.easypaisa_number}
                onChange={(e) => setSettings({ ...settings, easypaisa_number: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1">
              Wallet account name
            </label>
            <input
              type="text"
              value={settings.wallet_title}
              onChange={(e) => setSettings({ ...settings, wallet_title: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1">
              Bank name, account title, and IBAN
            </label>
            <textarea
              rows={3}
              value={settings.bank_details}
              onChange={(e) => setSettings({ ...settings, bank_details: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-[#1C1B19] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.demo_mode === '1'}
              onChange={(e) =>
                setSettings({ ...settings, demo_mode: e.target.checked ? '1' : '0' })
              }
              className="accent-[#3F5E45]"
            />
            <span>Show sample-pricing demo notice on storefront</span>
          </label>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Save settings</span>
          </button>
        </form>
      )}

      {/* Custom Requests Tab */}
      {tab === 'inquiries' && (
        <div className="space-y-4">
          {inquiries.length === 0 ? (
            <div className="bg-white border border-[#E5E0D8] rounded-lg p-10 text-center text-sm text-[#635E56]">
              No custom order requests yet.
            </div>
          ) : (
            inquiries.map((inq) => (
              <div
                key={inq.id}
                className="bg-white border border-[#E5E0D8] rounded-lg p-6 space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-[#1C1B19]">{inq.name}</span>
                  <span className="text-[#635E56]" aria-hidden="true">·</span>
                  <span className="text-[#635E56]">{inq.contact}</span>
                  <span className="text-[#635E56]" aria-hidden="true">·</span>
                  <span className="text-xs text-[#635E56] tabular-nums">{inq.created}</span>
                </div>
                <p className="text-sm text-[#1C1B19] leading-relaxed">{inq.message}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

interface ProductEditorCardProps {
  product?: Product;
  onSave: (payload: {
    id?: number;
    name: string;
    category: string;
    description: string;
    price: string;
    stock: number;
    active: boolean;
    photoDataUrl?: string;
  }) => Promise<void>;
}

function ProductEditorCard({ product, onSave }: ProductEditorCardProps) {
  const [name, setName] = useState(product?.name || '');
  const [category, setCategory] = useState(product?.category || 'Wall Art');
  const [description, setDescription] = useState(product?.description || '');
  const [price, setPrice] = useState(product ? (product.price_cents / 100).toFixed(2) : '');
  const [stock, setStock] = useState(product?.stock ?? 1);
  const [active, setActive] = useState(product ? product.active === 1 : true);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoName, setPhotoName] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4_000_000) {
      setPhotoError('Choose a JPG or PNG photo under 4 MB.');
      return;
    }
    setPhotoError('');
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        id: product?.id,
        name,
        category,
        description,
        price: price || '0',
        stock,
        active,
        photoDataUrl: photoDataUrl || undefined,
      });
      if (!product) {
        setName('');
        setDescription('');
        setPrice('');
        setStock(1);
        setPhotoDataUrl('');
        setPhotoName('');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-[#E5E0D8] rounded-lg p-6 space-y-4"
    >
      {product && (
        <div className="flex items-center gap-4 pb-2 border-b border-[#E5E0D8]">
          <ArtisanImage
            src={photoDataUrl || product.image}
            alt={product.name}
            className="w-16 h-12 object-cover rounded border border-[#E5E0D8] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#1C1B19] truncate">{product.name}</p>
            <p className="text-xs text-[#635E56]">Product #{product.id}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#1C1B19] mb-1">Name</label>
          <input
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#1C1B19] mb-1">Category</label>
          <input
            type="text"
            required
            maxLength={60}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-[#1C1B19] mb-1">Description</label>
        <textarea
          required
          maxLength={1000}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#1C1B19] mb-1">Price (USD)</label>
          <input
            type="text"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="25.00"
            className="w-full px-3 py-2 text-sm tabular-nums bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#1C1B19] mb-1">Stock</label>
          <input
            type="number"
            min={0}
            max={10000}
            value={stock}
            onChange={(e) => setStock(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm tabular-nums bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3F5E45] hover:underline cursor-pointer">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{photoName || 'Upload JPG or PNG photo'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-[#1C1B19] cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="accent-[#3F5E45]"
          />
          <span>Show in shop</span>
        </label>
      </div>

      {photoError && (
        <p className="text-xs text-[#991B1B]">{photoError}</p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#1C1B19] text-white rounded-md hover:bg-[#33312E] disabled:opacity-50 cursor-pointer"
      >
        {product ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
        <span>{saving ? 'Saving...' : product ? 'Save product' : 'Add product'}</span>
      </button>
    </form>
  );
}
