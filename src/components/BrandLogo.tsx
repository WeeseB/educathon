import React from 'react';

export type BrandLogoVariant = 'main' | 'icon' | 'horizontal' | 'monochrome' | 'transparent';

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  showTagline?: boolean;
  tone?: 'auto' | 'light' | 'dark';
}

/**
 * Generates standalone downloadable SVG markup for each of the 5 ConceptLens
 * brand logo variants (Main, Icon-Only, Horizontal, Monochrome, Transparent).
 */
export function getBrandLogoSvgString(variant: BrandLogoVariant): string {
  const iconInner = `
    <g transform="translate(8, 8)">
      <rect x="2" y="2" width="44" height="44" rx="12" fill="url(#clBgGrad)" />
      <rect x="8" y="10" width="8" height="4" rx="1.5" fill="#818CF8" opacity="0.45" />
      <rect x="8" y="17" width="5" height="3.5" rx="1.5" fill="#818CF8" opacity="0.3" />
      <circle cx="24" cy="23" r="13.5" stroke="#E0E7FF" stroke-width="2.6" />
      <path d="M33.8 32.8L41.5 40.5" stroke="#14B8A6" stroke-width="3.6" stroke-linecap="round" />
      <path d="M16.5 27.5L21.5 22.8L25.5 25.2L31.5 18.2" stroke="#2DD4BF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="16.5" cy="27.5" r="2.2" fill="#A5B4FC" />
      <circle cx="21.5" cy="22.8" r="2.2" fill="#E0E7FF" />
      <circle cx="25.5" cy="25.2" r="2.2" fill="#5EEAD4" />
      <circle cx="31.5" cy="18.2" r="2.7" fill="#14B8A6" />
    </g>
  `;

  if (variant === 'icon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="clBgGrad" x1="2" y1="2" x2="46" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1E1B4B"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  ${iconInner}
</svg>`;
  }

  if (variant === 'monochrome') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="72" viewBox="0 0 320 72" fill="none">
  <rect x="8" y="12" width="48" height="48" rx="12" fill="#0F172A" />
  <circle cx="31" cy="35" r="14" stroke="#FFFFFF" stroke-width="2.8" />
  <path d="M41.2 45.2L49 53" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" />
  <path d="M23.5 39.5L28.5 34.8L32.5 37.2L38.5 30.2" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="23.5" cy="39.5" r="2.2" fill="#FFFFFF" />
  <circle cx="28.5" cy="34.8" r="2.2" fill="#FFFFFF" />
  <circle cx="32.5" cy="37.2" r="2.2" fill="#FFFFFF" />
  <circle cx="38.5" cy="30.2" r="2.6" fill="#FFFFFF" />
  <text x="68" y="45" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="28" font-weight="700" letter-spacing="-0.03em" fill="#0F172A">ConceptLens</text>
</svg>`;
  }

  if (variant === 'horizontal' || variant === 'transparent') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="76" viewBox="0 0 340 76" fill="none">
  <defs>
    <linearGradient id="clBgGrad" x1="2" y1="2" x2="46" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1E1B4B"/>
      <stop offset="100%" stop-color="#3730A3"/>
    </linearGradient>
  </defs>
  <g transform="translate(4, 6)">
    ${iconInner}
  </g>
  <text x="72" y="46" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="30" font-weight="700" letter-spacing="-0.03em" fill="#1E1B4B">Concept<tspan fill="#0D9488">Lens</tspan></text>
</svg>`;
  }

  // Main stacked/lockup version with subtle white canvas and tagline
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="160" viewBox="0 0 420 160" fill="none">
  <defs>
    <linearGradient id="clBgGrad" x1="2" y1="2" x2="46" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1E1B4B"/>
      <stop offset="100%" stop-color="#3730A3"/>
    </linearGradient>
  </defs>
  <rect width="420" height="160" rx="16" fill="#FFFFFF" />
  <g transform="translate(28, 42) scale(1.25)">
    ${iconInner}
  </g>
  <text x="116" y="88" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="38" font-weight="700" letter-spacing="-0.035em" fill="#1E1B4B">Concept<tspan fill="#0D9488">Lens</tspan></text>
  <text x="118" y="114" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="13.5" font-weight="500" letter-spacing="0.02em" fill="#475569">Beyond grades. Understand learning.</text>
</svg>`;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  size = 'md',
  className = '',
  showTagline = false,
  tone = 'auto',
}) => {
  const iconPx = size === 'sm' ? 28 : size === 'lg' ? 44 : 34;
  const wordmarkClass =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl sm:text-3xl'
        : 'text-lg';

  const isMono = variant === 'monochrome';
  const primaryText =
    tone === 'dark'
      ? 'text-white'
      : tone === 'light'
        ? 'text-[#1E1B4B]'
        : 'text-[#1E1B4B] dark:text-slate-50';
  const accentText = isMono
    ? primaryText
    : tone === 'dark'
      ? 'text-teal-300'
      : 'text-teal-600 dark:text-teal-400';

  const emblem = (
    <svg
      width={iconPx}
      height={iconPx}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="12"
        fill={isMono ? 'currentColor' : '#1E1B4B'}
        className={isMono ? 'text-slate-900 dark:text-slate-100' : ''}
      />
      {/* Subtle structured outcome blocks inside left frame */}
      <rect
        x="8"
        y="9.5"
        width="7.5"
        height="3.2"
        rx="1.2"
        fill={isMono ? '#FFFFFF' : '#818CF8'}
        opacity={isMono ? '0.35' : '0.45'}
      />
      <rect
        x="8"
        y="15"
        width="4.8"
        height="3"
        rx="1.2"
        fill={isMono ? '#FFFFFF' : '#818CF8'}
        opacity={isMono ? '0.25' : '0.3'}
      />
      {/* Precision focus lens ring */}
      <circle
        cx="23.5"
        cy="22.5"
        r="12.5"
        stroke={isMono ? '#FFFFFF' : '#E0E7FF'}
        className={isMono ? 'dark:stroke-slate-900' : ''}
        strokeWidth="2.5"
      />
      {/* Lens stem */}
      <path
        d="M32.6 31.6L39.8 38.8"
        stroke={isMono ? '#FFFFFF' : '#14B8A6'}
        className={isMono ? 'dark:stroke-slate-900' : ''}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      {/* Connected ascending outcome pathway */}
      <path
        d="M16.5 26.8L21.2 22.3L25 24.6L30.6 17.8"
        stroke={isMono ? '#FFFFFF' : '#2DD4BF'}
        className={isMono ? 'dark:stroke-slate-900' : ''}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16.5" cy="26.8" r="2.1" fill={isMono ? '#FFFFFF' : '#A5B4FC'} className={isMono ? 'dark:fill-slate-900' : ''} />
      <circle cx="21.2" cy="22.3" r="2.1" fill={isMono ? '#FFFFFF' : '#E0E7FF'} className={isMono ? 'dark:fill-slate-900' : ''} />
      <circle cx="25" cy="24.6" r="2.1" fill={isMono ? '#FFFFFF' : '#5EEAD4'} className={isMono ? 'dark:fill-slate-900' : ''} />
      <circle cx="30.6" cy="17.8" r="2.5" fill={isMono ? '#FFFFFF' : '#14B8A6'} className={isMono ? 'dark:fill-slate-900' : ''} />
    </svg>
  );

  if (variant === 'icon') {
    return (
      <span className={`inline-flex items-center justify-center ${className}`} aria-label="ConceptLens">
        {emblem}
      </span>
    );
  }

  if (variant === 'main') {
    return (
      <div className={`inline-flex items-center gap-3.5 ${className}`}>
        {emblem}
        <div className="flex flex-col leading-none">
          <span className={`font-display font-bold tracking-tight ${wordmarkClass} ${primaryText}`}>
            Concept<span className={accentText}>Lens</span>
          </span>
          {showTagline && (
            <span className="mt-1 text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
              Beyond grades. Understand learning.
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap ${className}`}>
      {emblem}
      <span className={`font-display font-bold tracking-tight ${wordmarkClass} ${primaryText}`}>
        Concept<span className={accentText}>Lens</span>
      </span>
    </span>
  );
};
