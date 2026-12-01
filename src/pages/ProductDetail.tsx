import { useState } from 'react';
import { ArrowLeft, Instagram, MessageCircle, Minus, Plus } from 'lucide-react';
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

interface ProductDetailProps {
  product: Product | undefined;
  usdPkr: string;
  onBack: () => void;
  onAddToBag: (productId: number, qty: number) => void;
}

export function ProductDetail({
  product,
  usdPkr,
  onBack,
  onAddToBag,
}: ProductDetailProps) {
  const [qty, setQty] = useState(1);

  if (!product) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#1C1B19]">Product not found</h1>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to shop
        </button>
      </div>
    );
  }

  const canBuy = product.price_cents > 0 && product.stock > 0;
  const pkr = product.price_cents > 0 && usdPkr ? centsToPkr(product.price_cents, usdPkr) : 0;
  const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    `Hello CocoCraft, I am interested in: ${product.name}`,
  )}`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#635E56] hover:text-[#1C1B19] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to shop</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        {/* Left gallery */}
        <div className="lg:col-span-7 lg:sticky lg:top-24">
          <div className="aspect-[4/3] overflow-hidden rounded-lg border border-[#E5E0D8] bg-[#F2EFE9]">
            <ArtisanImage
              src={product.image}
              alt={product.name}
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Right contiguous purchase module */}
        <div className="lg:col-span-5 bg-white border border-[#E5E0D8] rounded-lg p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-[#635E56]">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{canBuy ? `${product.stock} in stock` : 'Made to order'}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1B19] leading-tight">
              {product.name}
            </h1>
          </div>

          <div className="border-t border-b border-[#E5E0D8] py-4 flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-semibold text-[#1C1B19]">
              {product.price_cents > 0 ? formatUsd(product.price_cents) : 'Price on request'}
            </span>
            {pkr > 0 && (
              <span className="text-sm text-[#635E56]">
                approx. {formatPkr(pkr)}
              </span>
            )}
          </div>

          <p className="text-sm sm:text-base text-[#635E56] leading-relaxed">
            {product.description}
          </p>

          {canBuy ? (
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#1C1B19]">Quantity</span>
                <div className="inline-flex items-center border border-[#E5E0D8] rounded-md bg-[#FAF9F6]">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    disabled={qty <= 1}
                    className="p-2.5 text-[#1C1B19] hover:bg-[#F2EFE9] disabled:opacity-40 cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-4 text-sm font-semibold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                    disabled={qty >= product.stock}
                    className="p-2.5 text-[#1C1B19] hover:bg-[#F2EFE9] disabled:opacity-40 cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onAddToBag(product.id, qty)}
                className="w-full py-3 px-6 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F5E45]"
              >
                Add to bag · {formatUsd(product.price_cents * qty)}
              </button>

              <div className="border-t border-[#E5E0D8] pt-4 space-y-2.5">
                <p className="text-xs font-medium text-[#1C1B19]">
                  For order, contact us directly:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium bg-[#FAF9F6] border border-[#E5E0D8] rounded-md text-[#1C1B19] hover:bg-[#F2EFE9] transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#3F5E45]" aria-hidden="true" />
                    <span>WhatsApp {WHATSAPP_DISPLAY}</span>
                  </a>
                  <a
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium bg-[#FAF9F6] border border-[#E5E0D8] rounded-md text-[#1C1B19] hover:bg-[#F2EFE9] transition-colors whitespace-nowrap"
                  >
                    <Instagram className="w-3.5 h-3.5 text-[#3F5E45]" aria-hidden="true" />
                    <span>Instagram {INSTAGRAM_HANDLE}</span>
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-2">
              <p className="text-sm text-[#635E56]">
                This piece is made to order. Contact us on WhatsApp or Instagram to place your order.
              </p>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] transition-colors"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Order on WhatsApp ({WHATSAPP_DISPLAY})</span>
              </a>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-6 text-sm font-medium bg-white border border-[#E5E0D8] text-[#1C1B19] rounded-md hover:bg-[#F2EFE9] transition-colors"
              >
                <Instagram className="w-4 h-4 text-[#3F5E45]" aria-hidden="true" />
                <span>Order on Instagram ({INSTAGRAM_HANDLE})</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
