import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ArtisanImage } from '../components/ArtisanImage.tsx';
import {
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
  centsToPkr,
  formatPkr,
  formatUsd,
} from '../lib/format.ts';
import type { Product } from '../types.ts';

interface ShopHomeProps {
  products: Product[];
  usdPkr: string;
  onSelectProduct: (id: number) => void;
  onNavigate: (path: string) => void;
}

export function ShopHome({ products, usdPkr, onSelectProduct, onNavigate }: ShopHomeProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  const categories = ['All', ...Array.from(new Set(products.map((p) => p.category)))];
  const visibleProducts =
    categoryFilter === 'All' ? products : products.filter((p) => p.category === categoryFilter);

  return (
    <div className="space-y-20 pb-20">
      {/* 1. Storefront Hero */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center py-4 space-y-6">
            <p className="text-xs font-medium tracking-wide text-[#635E56]">
              Lahore, Pakistan · Textile Art Studio
            </p>
            <h1
              className="font-display font-semibold text-[#1C1B19] leading-[1.08] tracking-tight"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
            >
              Handmade needle art, made with heart.
            </h1>
            <p className="text-base text-[#635E56] leading-relaxed max-w-md">
              Punch needle wall décor, expressive textile portraits, and hand-stitched greeting cards crafted one loop at a time.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href="#collections"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Browse collection</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/custom')}
                className="inline-flex items-center px-5 py-2.5 text-sm font-medium text-[#1C1B19] bg-white border border-[#E5E0D8] rounded-md hover:bg-[#F2EFE9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Request custom piece
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="h-full min-h-[300px] sm:min-h-[400px] overflow-hidden rounded-lg border border-[#E5E0D8] bg-[#EFECE5]">
              <ArtisanImage
                src="/src/assets/images/hero_punch_needle_1796103241896.jpg"
                alt="CocoCraft botanical punch needle artwork on a wooden frame"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Collection Grid */}
      <section id="collections" className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E0D8] pb-5">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#1C1B19]">
              Curated Collections
            </h2>
            <p className="text-sm text-[#635E56] mt-1">
              Original textile works priced in USD with live PKR checkout conversion.
            </p>
          </div>

          {categories.length > 2 && (
            <div
              role="group"
              aria-label="Filter collections by category"
              className="inline-flex items-center gap-1 p-1 bg-[#F2EFE9] rounded-md self-start sm:self-auto overflow-x-auto max-w-full"
            >
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-white text-[#1C1B19] shadow-xs'
                      : 'text-[#635E56] hover:text-[#1C1B19]'
                  }`}
                >
                  {cat === 'All' ? 'All Pieces' : cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {visibleProducts.length === 0 ? (
          <p className="text-sm text-[#635E56] py-12 text-center">
            No artworks are currently listed in this category.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-8">
            {visibleProducts.map((product) => {
              const hasPrice = product.price_cents > 0;
              const inStock = product.stock > 0;
              const pkr = hasPrice && usdPkr ? centsToPkr(product.price_cents, usdPkr) : 0;

              return (
                <a
                  key={product.id}
                  href={`/product/${product.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onSelectProduct(product.id);
                  }}
                  className="group block bg-white border border-[#E5E0D8] rounded-lg overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#3F5E45]"
                >
                  <div className="aspect-[4/3] bg-[#F2EFE9] overflow-hidden">
                    <ArtisanImage
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>
                  <div className="p-6 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-[#635E56]">
                      <span>{product.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {hasPrice && inStock ? `${product.stock} available` : 'Made to order'}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-[#1C1B19] group-hover:text-[#3F5E45] transition-colors">
                      {product.name}
                    </h3>
                    <p className="text-sm text-[#635E56] line-clamp-2 leading-relaxed">
                      {product.description}
                    </p>
                    <div className="pt-2 flex items-baseline gap-2.5 tabular-nums">
                      <span className="text-base font-semibold text-[#1C1B19]">
                        {hasPrice ? formatUsd(product.price_cents) : 'Price on request'}
                      </span>
                      {pkr > 0 && (
                        <span className="text-xs text-[#635E56]">
                          ({formatPkr(pkr)})
                        </span>
                      )}
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Craftsmanship & Custom Commissions */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch border-t border-[#E5E0D8] pt-16">
          <div className="lg:col-span-6">
            <div className="aspect-[4/3] lg:h-full overflow-hidden rounded-lg border border-[#E5E0D8] bg-[#EFECE5]">
              <ArtisanImage
                src="/src/assets/images/studio_craftsmanship_1796103244114.jpg"
                alt="Artisan working on a punch needle hoop in the CocoCraft studio"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5 py-2">
            <p className="text-xs font-medium text-[#635E56]">
              Crafted by Kanwal Manzoor
            </p>
            <h2
              className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1B19] leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Patience, texture, and tactile warmth in every stitch.
            </h2>
            <p className="text-base text-[#635E56] leading-relaxed">
              Every piece at CocoCraft begins on stretched linen with hand-selected wool yarns. Alongside our seasonal collections, we welcome personalized portraits, custom palettes for interior spaces, and bespoke gift cards.
            </p>
            <p className="text-sm text-[#1C1B19]">
              For orders, contact us on{' '}
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[#3F5E45] hover:underline"
              >
                WhatsApp ({WHATSAPP_DISPLAY})
              </a>{' '}
              or{' '}
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[#3F5E45] hover:underline"
              >
                Instagram ({INSTAGRAM_HANDLE})
              </a>
              .
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/custom')}
                className="px-5 py-2.5 text-sm font-medium bg-[#1C1B19] text-white rounded-md hover:bg-[#33312E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start a custom order
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/about')}
                className="text-sm font-medium text-[#3F5E45] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Read our story
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
