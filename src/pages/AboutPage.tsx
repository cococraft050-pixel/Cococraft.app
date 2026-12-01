import { Instagram, Mail, MessageCircle } from 'lucide-react';
import { ArtisanImage } from '../components/ArtisanImage.tsx';
import {
  CONTACT_EMAIL,
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
} from '../lib/format.ts';

export function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 space-y-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs font-medium text-[#635E56]">About CocoCraft</p>
          <h1
            className="font-display text-4xl sm:text-5xl font-semibold text-[#1C1B19] leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Where creativity meets craftsmanship.
          </h1>
          <p className="text-base text-[#635E56] leading-relaxed">
            CocoCraft is a creative handmade-art studio based in Lahore, Pakistan, specializing in tactile punch-needle art, textured wall hangings, expressive textile portraits, and handcrafted greeting cards. Every piece reflects patience, layered detail, and the enduring warmth of handmade work.
          </p>
        </div>
        <div className="lg:col-span-6">
          <div className="aspect-[4/3] overflow-hidden rounded-lg border border-[#E5E0D8] bg-[#EFECE5]">
            <ArtisanImage
              src="/src/assets/images/studio_craftsmanship_1796103244114.jpg"
              alt="CocoCraft studio craft process"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 border-t border-[#E5E0D8] pt-12">
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-7 space-y-3">
          <h2 className="font-display text-2xl font-semibold text-[#1C1B19]">Our Vision</h2>
          <p className="text-sm sm:text-base text-[#635E56] leading-relaxed">
            To share the beauty of handmade textile art with customers around the world—bringing organic warmth, artisanal heritage, and personal meaning into modern living spaces.
          </p>
        </div>

        <div className="bg-white border border-[#E5E0D8] rounded-lg p-7 space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#1C1B19]">Studio Contact</h2>
          <div className="text-sm text-[#635E56] space-y-1">
            <p className="font-medium text-[#1C1B19]">Founder: Kanwal Manzoor</p>
            <p>Lahore, Pakistan</p>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37]"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>WhatsApp {WHATSAPP_DISPLAY}</span>
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#FAF9F6] border border-[#E5E0D8] rounded-md text-[#1C1B19] hover:bg-[#F2EFE9]"
            >
              <Instagram className="w-3.5 h-3.5 text-[#3F5E45]" aria-hidden="true" />
              <span>Instagram {INSTAGRAM_HANDLE}</span>
            </a>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#FAF9F6] border border-[#E5E0D8] rounded-md text-[#1C1B19] hover:bg-[#F2EFE9]"
            >
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{CONTACT_EMAIL}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
