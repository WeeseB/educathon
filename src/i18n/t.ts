import { useCallback } from 'react';
import { useApp, type AppLocale } from '../context/AppContext';
import { FR_DICTIONARY } from './frDictionary';

export type TParams = Record<string, string | number | null | undefined>;

/**
 * Render-time translation. The English source string is the key, so English stays readable in
 * the code and the existing FR dictionary keeps working:
 *
 *   t('Save Grades')                       → 'Enregistrer les notes'
 *   t('Week {n} of {total}', { n, total })  → 'Semaine 10 sur 15'
 *
 * Missing French entries fall back to English. `src/lib/i18nCoverage.test.ts` fails the test run
 * when a literal passed to t() has no French entry.
 */
export function translate(en: string, locale: AppLocale, params?: TParams): string {
  const template = locale === 'fr' ? FR_DICTIONARY[en] ?? en : en;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? (params[key] === null || params[key] === undefined ? '—' : String(params[key])) : match,
  );
}

export function useT() {
  const { locale } = useApp();
  return useCallback((en: string, params?: TParams) => translate(en, locale, params), [locale]);
}
