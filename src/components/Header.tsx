import { ShoppingBag, X } from 'lucide-react';

export type RouteKey = 'shop' | 'product' | 'custom' | 'track' | 'about' | 'admin' | 'order';

interface HeaderProps {
  activeRoute: RouteKey;
  bagCount: number;
  demoMode: boolean;
  demoDismissed: boolean;
  onDismissDemo: () => void;
  onNavigate: (path: string) => void;
  onOpenBag: () => void;
}

const NAV_ITEMS: Array<{ label: string; path: string; route: RouteKey }> = [
  { label: 'Shop', path: '/', route: 'shop' },
  { label: 'Custom Order', path: '/custom', route: 'custom' },
  { label: 'Track Order', path: '/track', route: 'track' },
  { label: 'About', path: '/about', route: 'about' },
  { label: 'Admin', path: '/admin', route: 'admin' },
];

export function Header({
  activeRoute,
  bagCount,
  demoMode,
  demoDismissed,
  onDismissDemo,
  onNavigate,
  onOpenBag,
}: HeaderProps) {
  return (
    <div className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-sm border-b border-[#E5E0D8]">
      {demoMode && !demoDismissed && (
        <div className="bg-[#3F5E45] text-[#FAF9F6] text-xs px-4 py-1.5 flex items-center justify-between gap-4">
          <p className="truncate mx-auto font-medium">
            Sample catalog prices are active — update exchange rates & payment accounts in Admin before accepting live orders.
          </p>
          <button
            type="button"
            onClick={onDismissDemo}
            className="shrink-0 p-1 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-white rounded"
            aria-label="Dismiss demo notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#1C1B19] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3F5E45] rounded"
        >
          CocoCraft
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeRoute === item.route ||
              (item.route === 'shop' && activeRoute === 'product') ||
              (item.route === 'track' && activeRoute === 'order');
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.path);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors focus-visible:outline-2 focus-visible:outline-[#3F5E45] rounded-xs ${
                  isActive
                    ? 'text-[#1C1B19] border-[#3F5E45]'
                    : 'text-[#635E56] border-transparent hover:text-[#1C1B19]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenBag}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F5E45]"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span className="tabular-nums">Bag ({bagCount})</span>
          </button>
        </div>
      </header>

      {/* Mobile compact single-line nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-[#E5E0D8]/70 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeRoute === item.route;
          return (
            <a
              key={item.path}
              href={item.path}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.path);
              }}
              className={`whitespace-nowrap shrink-0 py-1 ${
                isActive ? 'text-[#3F5E45] font-semibold' : 'text-[#635E56]'
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
