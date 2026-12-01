import { useCallback, useEffect, useState } from 'react';
import { BagDrawer } from './components/BagDrawer.tsx';
import { Header, type RouteKey } from './components/Header.tsx';
import { CONTACT_EMAIL, INSTAGRAM_HANDLE, INSTAGRAM_URL, WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from './lib/format.ts';
import { AboutPage } from './pages/AboutPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { CustomOrderPage } from './pages/CustomOrderPage.tsx';
import { OrderPage } from './pages/OrderPage.tsx';
import { ProductDetail } from './pages/ProductDetail.tsx';
import { ShopHome } from './pages/ShopHome.tsx';
import type { CartItem, StorefrontState } from './types.ts';

interface ParsedRoute {
  key: RouteKey;
  productId?: number;
  orderNo?: string;
  orderToken?: string;
}

function parseLocation(): ParsedRoute {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  const productMatch = path.match(/^\/product\/(\d+)$/);
  if (productMatch) {
    return { key: 'product', productId: Number(productMatch[1]) };
  }

  const orderMatch = path.match(/^\/order\/(CC-[0-9A-Za-z]+)$/);
  if (orderMatch) {
    return {
      key: 'order',
      orderNo: orderMatch[1].toUpperCase(),
      orderToken: params.get('t') || '',
    };
  }

  if (path === '/custom') return { key: 'custom' };
  if (path === '/track') return { key: 'track' };
  if (path === '/about') return { key: 'about' };
  if (path === '/admin') return { key: 'admin' };
  return { key: 'shop' };
}

export default function App() {
  const [route, setRoute] = useState<ParsedRoute>(parseLocation);
  const [storefront, setStorefront] = useState<StorefrontState>({
    products: [],
    settings: {
      usd_pkr: '280',
      delivery_cents: 200,
      available_methods: [],
      jazzcash_gateway: false,
      demo_mode: false,
    },
  });
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [demoDismissed, setDemoDismissed] = useState(false);

  const loadStorefront = useCallback(async () => {
    try {
      const res = await fetch('/api/storefront');
      if (res.ok) {
        const data: StorefrontState = await res.json();
        setStorefront(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStorefront();
  }, [loadStorefront]);

  useEffect(() => {
    const onPopState = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(path: string) {
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleAddToBag(productId: number, qty: number) {
    const product = storefront.products.find((p) => p.id === productId);
    if (!product) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.productId === productId);
      if (existing) {
        return prev.map((item) =>
          item.productId === productId
            ? { ...item, qty: Math.min(product.stock, item.qty + qty) }
            : item,
        );
      }
      return [...prev, { productId, qty: Math.min(product.stock, qty) }];
    });
    setBagOpen(true);
  }

  function handleUpdateQty(productId: number, qty: number) {
    setCart((prev) => {
      if (qty <= 0) return prev.filter((item) => item.productId !== productId);
      return prev.map((item) => (item.productId === productId ? { ...item, qty } : item));
    });
  }

  const bagCount = cart.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#1C1B19]">
      <Header
        activeRoute={route.key}
        bagCount={bagCount}
        demoMode={storefront.settings.demo_mode}
        demoDismissed={demoDismissed}
        onDismissDemo={() => setDemoDismissed(true)}
        onNavigate={navigate}
        onOpenBag={() => setBagOpen(true)}
      />

      <main className="flex-1">
        {loading ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 text-sm text-[#635E56]">
            Loading CocoCraft collections...
          </div>
        ) : route.key === 'shop' ? (
          <ShopHome
            products={storefront.products}
            usdPkr={storefront.settings.usd_pkr}
            onSelectProduct={(id) => navigate(`/product/${id}`)}
            onNavigate={navigate}
          />
        ) : route.key === 'product' ? (
          <ProductDetail
            product={storefront.products.find((p) => p.id === route.productId)}
            usdPkr={storefront.settings.usd_pkr}
            onBack={() => navigate('/')}
            onAddToBag={handleAddToBag}
          />
        ) : route.key === 'custom' ? (
          <CustomOrderPage />
        ) : route.key === 'track' ? (
          <OrderPage
            onNavigateOrder={(no, tok) =>
              no && tok ? navigate(`/order/${no}?t=${encodeURIComponent(tok)}`) : navigate('/track')
            }
          />
        ) : route.key === 'order' ? (
          <OrderPage
            orderNo={route.orderNo}
            token={route.orderToken}
            onNavigateOrder={(no, tok) =>
              no && tok ? navigate(`/order/${no}?t=${encodeURIComponent(tok)}`) : navigate('/track')
            }
          />
        ) : route.key === 'about' ? (
          <AboutPage />
        ) : (
          <AdminPage onStorefrontRefresh={loadStorefront} />
        )}
      </main>

      <footer className="border-t border-[#E5E0D8] bg-[#F2EFE9]/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#635E56]">
          <div className="space-y-1">
            <p className="font-display text-lg font-semibold text-[#1C1B19]">
              CocoCraft — Handmade Art. Made with Heart.
            </p>
            <p>Lahore, Pakistan · Founder Kanwal Manzoor</p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1C1B19] hover:underline"
            >
              WhatsApp {WHATSAPP_DISPLAY}
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1C1B19] hover:underline"
            >
              Instagram ({INSTAGRAM_HANDLE})
            </a>
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-[#1C1B19] hover:underline">
              {CONTACT_EMAIL}
            </a>
            <a
              href="/track"
              onClick={(e) => {
                e.preventDefault();
                navigate('/track');
              }}
              className="hover:text-[#1C1B19] hover:underline"
            >
              Track Order
            </a>
          </div>
        </div>
      </footer>

      <BagDrawer
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        cart={cart}
        products={storefront.products}
        settings={storefront.settings}
        onUpdateQty={handleUpdateQty}
        onClearBag={() => setCart([])}
        onOrderCreated={(orderNo, tok) => {
          loadStorefront();
          navigate(`/order/${orderNo}?t=${encodeURIComponent(tok)}`);
        }}
      />
    </div>
  );
}
