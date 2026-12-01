import { useState } from 'react';
import { Sparkles } from 'lucide-react';

interface ArtisanImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function ArtisanImage({ src, alt, className = '' }: ArtisanImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EFECE5] text-[#635E56] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sparkles className="w-6 h-6 mb-2 text-[#3F5E45]" aria-hidden="true" />
        <span className="font-display text-lg font-medium text-[#1C1B19]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
