import React, { useState } from 'react';
import { Sprout } from 'lucide-react';

export function SmartKisanLogo({
  size = 44,
  showText = true,
  lightText = false,
}: {
  size?: number;
  showText?: boolean;
  lightText?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Left green leaf */}
        <path
          d="M28 50C17 47 10 37 11 22C24 23 32 32 31 46"
          fill="#1B8A3C"
          fillOpacity="0.16"
          stroke="#15803D"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M16 28C21 34 25 40 28 50" stroke="#15803D" strokeWidth="2.4" strokeLinecap="round" />
        {/* Right golden wheat ear */}
        <path d="M35 50C35 37 39 24 47 13" stroke="#E28718" strokeWidth="2.8" strokeLinecap="round" />
        <ellipse cx="42" cy="19" rx="3.2" ry="5.5" transform="rotate(-24 42 19)" fill="#E28718" />
        <ellipse cx="49" cy="23" rx="3.2" ry="5.5" transform="rotate(28 49 23)" fill="#F59E0B" />
        <ellipse cx="39" cy="27" rx="3.2" ry="5.5" transform="rotate(-22 39 27)" fill="#E28718" />
        <ellipse cx="47" cy="32" rx="3.2" ry="5.5" transform="rotate(26 47 32)" fill="#F59E0B" />
        <ellipse cx="37" cy="36" rx="3.0" ry="5.0" transform="rotate(-18 37 36)" fill="#E28718" />
        <ellipse cx="44" cy="40" rx="3.0" ry="5.0" transform="rotate(24 44 40)" fill="#F59E0B" />
      </svg>
      {showText && (
        <span className="font-display font-bold tracking-tight text-2xl leading-none whitespace-nowrap">
          <span className={lightText ? 'text-emerald-300' : 'text-[#15803D]'}>Smart</span>{' '}
          <span className={lightText ? 'text-amber-300' : 'text-[#E28718]'}>Kisan</span>
        </span>
      )}
    </div>
  );
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-emerald-100 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sprout className="w-8 h-8 mb-2 text-emerald-300" />
        {fallbackTitle && <span className="text-xs font-medium tracking-wide">{fallbackTitle}</span>}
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
