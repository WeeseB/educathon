import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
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

/**
 * Legacy DOM-level FR layer. Screens not yet migrated to t() still translate through it; strings
 * rendered by t() are already French and are left alone (they no longer match English keys).
 */
export function DomTranslator() {
  const { locale } = useApp();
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

  return null;
}

/** Routes whose screens carry their own language menu in the top bar. */
const SHELL_ROUTES = ['/professor', '/student', '/live-studio', '/'];

/** Floating EN/FR pill for the full-screen live-quiz pages (join, classroom, projector). */
export function LanguageToggle() {
  const { locale, setLocale } = useApp();
  const { pathname } = useLocation();
  if (SHELL_ROUTES.some((r) => (r === '/' ? pathname === '/' : pathname.startsWith(r)))) return null;

  return (
    <div
      className="no-print fixed right-4 bottom-4 z-[40] flex items-center gap-0.5 rounded-full border border-line bg-surface/95 p-1 text-xs font-semibold shadow-float backdrop-blur"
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
            locale === loc ? 'bg-accent text-accent-fg' : 'text-muted hover:bg-hover hover:text-ink'
          }`}
        >
          {loc.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
