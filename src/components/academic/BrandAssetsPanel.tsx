import React from 'react';
import { Download } from 'lucide-react';
import { BrandLogo, getBrandLogoSvgString, type BrandLogoVariant } from '../BrandLogo';

const VARIANTS: Array<{
  id: BrandLogoVariant;
  title: string;
  usage: string;
  surfaceClass: string;
}> = [
  {
    id: 'main',
    title: '1. Main Logo (Icon + Wordmark + Tagline)',
    usage: 'Primary lockup for landing pages, pitch decks, and academic reports.',
    surfaceClass: 'bg-white border-slate-200',
  },
  {
    id: 'icon',
    title: '2. Icon-Only Emblem',
    usage: 'App icons, browser favicon, compact sidebars, and social avatars.',
    surfaceClass: 'bg-white border-slate-200',
  },
  {
    id: 'horizontal',
    title: '3. Horizontal Navigation Lockup',
    usage: 'Web application headers, navigation bars, and institutional letterheads.',
    surfaceClass: 'bg-white border-slate-200',
  },
  {
    id: 'monochrome',
    title: '4. Monochrome Version',
    usage: 'Black-and-white printed exams, PDF reports, and single-ink stationery.',
    surfaceClass: 'bg-slate-50 border-slate-200',
  },
  {
    id: 'transparent',
    title: '5. Transparent Background Version',
    usage: 'Clean vector SVG with transparent canvas for slides and overlays.',
    surfaceClass:
      'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:12px_12px] bg-white border-slate-200',
  },
];

export const BrandAssetsPanel: React.FC = () => {
  const downloadSvg = (variant: BrandLogoVariant) => {
    const svg = getBrandLogoSvgString(variant);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conceptlens-logo-${variant}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          ConceptLens Brand Identity & Vector Logo Kit
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Deep Navy/Indigo (<code className="font-mono">#1E1B4B</code> /{' '}
          <code className="font-mono">#3730A3</code>) + Academic Teal (
          <code className="font-mono">#0D9488</code>). Geometric focus lens framing ascending
          connected learning-outcome nodes. All 5 vector SVG deliverables are ready for download.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {VARIANTS.map((v) => (
          <div
            key={v.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white">{v.title}</h4>
                <button
                  type="button"
                  onClick={() => downloadSvg(v.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  SVG
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{v.usage}</p>
            </div>

            <div
              className={`rounded-lg border p-6 flex items-center justify-center min-h-[108px] ${v.surfaceClass}`}
            >
              <BrandLogo
                variant={v.id}
                size={v.id === 'main' ? 'lg' : 'md'}
                showTagline={v.id === 'main'}
                tone="light"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
