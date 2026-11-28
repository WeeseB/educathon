import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { FR_DICTIONARY } from './frDictionary';

/**
 * Translation-only FR/EN layer: when French is selected, visible UI text that matches the
 * dictionary is shown in French; switching back restores the original English text.
 * No application behaviour changes.
 */
const originalText = new WeakMap<Text, string>();
const ATTRS = ['placeholder', 'aria-label', 'title'] as const;
const originalAttr = new WeakMap<Element, Record<string, string>>();

function translateTextNode(node: Text, toFr: boolean) {
  const current = node.nodeValue ?? '';
  if (toFr) {
    const trimmed = current.trim();
    if (!trimmed) return;
    const fr = FR_DICTIONARY[trimmed];
    if (fr && fr !== trimmed) {
      originalText.set(node, current);
      node.nodeValue = current.replace(trimmed, fr);
    }
  } else {
    const orig = originalText.get(node);
    if (orig !== undefined) {
      node.nodeValue = orig;
      originalText.delete(node);
    }
  }
}

function translateElementAttrs(el: Element, toFr: boolean) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v === null) continue;
    const saved = originalAttr.get(el) ?? {};
    if (toFr) {
      const fr = FR_DICTIONARY[v.trim()];
      if (fr) {
        saved[a] = v;
        originalAttr.set(el, saved);
        el.setAttribute(a, fr);
      }
    } else if (saved[a] !== undefined) {
      el.setAttribute(a, saved[a]);
      delete saved[a];
    }
  }
}

function translateTree(root: Node, toFr: boolean) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root as Text, toFr);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (el.closest('script,style,textarea,[contenteditable="true"],.katex')) return;
  translateElementAttrs(el, toFr);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null = walker.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) translateTextNode(n as Text, toFr);
    else translateElementAttrs(n as Element, toFr);
    n = walker.nextNode();
  }
}

export function LanguageToggle() {
  const { locale, setLocale } = useApp();
  const isFr = locale === 'fr';

  useEffect(() => {
    const body = document.body;
    translateTree(body, isFr);
    if (!isFr) return;
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData') translateTextNode(m.target as Text, true);
        m.addedNodes.forEach((n) => translateTree(n, true));
      }
    });
    observer.observe(body, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [isFr]);

  return (
    <div
      className="fixed bottom-4 right-4 z-[100] flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 p-1 text-xs font-semibold shadow-lg dark:border-slate-700 dark:bg-slate-900/95"
      role="group"
      aria-label="Language"
    >
      {(['en', 'fr'] as const).map((loc) => (
        <button
          key={loc}
          type="button"
          onClick={() => setLocale(loc)}
          aria-pressed={locale === loc}
          className={`rounded-full px-3 py-1 transition-colors ${
            locale === loc
              ? 'bg-indigo-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          {loc.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
