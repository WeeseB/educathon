import React from 'react';
import { useLocation } from 'react-router-dom';
import { SUPPORTED_LOCALES, useI18n } from './translations';

interface LanguageSelectorPillsProps {
  compact?: boolean;
  className?: string;
}

export const LanguageSelectorPills: React.FC<LanguageSelectorPillsProps> = ({
  compact = false,
  className = '',
}) => {
  const { locale, setLocale, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t('nav.language')}
      className={`inline-flex items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 p-0.5 text-xs font-semibold ${className}`}
    >
      {SUPPORTED_LOCALES.map((item) => {
        const active = locale === item.code;
        return (
          <button
            key={item.code}
            type="button"
            onClick={() => setLocale(item.code)}
            aria-pressed={active}
            title={item.nativeLabel}
            className={`rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
            } ${
              active
                ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {item.shortLabel}
          </button>
        );
      })}
    </div>
  );
};

/**
 * Floating language switcher ONLY shown on full-screen routes that do not render TopNav
 * (such as `/classroom/:sessionId` and `/present/:sessionId`).
 * Docked bottom-left with `.no-print` so it never prints onto PDFs and never overlaps
 * bottom-right submit buttons. Does NOT mutate React-owned DOM text nodes.
 */
export function LanguageToggle() {
  const location = useLocation();
  const isChromelessRoute =
    location.pathname.startsWith('/classroom') || location.pathname.startsWith('/present');

  if (!isChromelessRoute) {
    return null;
  }

  return (
    <div className="no-print fixed bottom-4 left-4 z-40 hidden sm:flex items-center rounded-xl bg-white/95 dark:bg-slate-900/95 shadow-md backdrop-blur-xs">
      <LanguageSelectorPills compact />
    </div>
  );
}
