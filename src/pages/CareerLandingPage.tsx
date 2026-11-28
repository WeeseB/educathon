import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import {
  OFFICIAL_INSTRUCTIONS,
  ONET_MINI_IP_METADATA,
  RIASEC_DIMENSIONS,
  RIASEC_ORDER,
} from '../data/onetMiniIp';

const DRAFT_KEY = 'conceptlens_career_draft_v1';
const RESULT_KEY = 'conceptlens_career_result_v1';

export const CareerLandingPage: React.FC = () => {
  const { draftCount, hasSavedResult } = useMemo(() => {
    try {
      const rawDraft = localStorage.getItem(DRAFT_KEY);
      const parsedDraft = rawDraft ? (JSON.parse(rawDraft) as Record<string, number>) : {};
      const count = Object.keys(parsedDraft).length;
      const hasResult = Boolean(localStorage.getItem(RESULT_KEY));
      return { draftCount: count, hasSavedResult: hasResult };
    } catch {
      return { draftCount: 0, hasSavedResult: false };
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="flex-1">
        {/* Hero */}
        <section className="bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-7 space-y-5">
                <p className="text-sm font-medium text-teal-700 dark:text-teal-400">
                  Discover Your Future · Official O*NET® Mini Interest Profiler (Mini-IP)
                </p>
                <h1 className="text-4xl sm:text-5xl font-display font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.08] text-balance">
                  Discover where your interests could take you.
                </h1>
                <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  Explore your vocational interests in about 5 minutes using the validated 30-item
                  O*NET® Mini Interest Profiler based on John Holland&apos;s RIASEC model, matched
                  directly to 135 official O*NET® 31.0 occupations.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    to="/careers/assessment"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Compass className="w-4 h-4" />
                    <span>
                      {draftCount > 0 && draftCount < 30
                        ? `Resume Assessment (${draftCount}/30)`
                        : 'Start 30-Item Assessment'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  {hasSavedResult && (
                    <Link
                      to="/careers/results"
                      className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>View My Saved Results</span>
                    </Link>
                  )}

                  <Link
                    to="/careers/results?example=1"
                    className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>View Example Career Profile</span>
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  <Link
                    to="/careers/explore"
                    className="inline-flex items-center gap-1.5 hover:text-teal-700 dark:hover:text-teal-400 font-medium"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Browse 135 Official O*NET Occupations</span>
                  </Link>
                  <Link
                    to="/careers/assessment?mode=manual"
                    className="inline-flex items-center gap-1.5 hover:text-teal-700 dark:hover:text-teal-400 font-medium"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Enter Official O*NET Scores Manually</span>
                  </Link>
                  <Link
                    to="/careers/about"
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white font-medium"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Methodology &amp; Licenses</span>
                  </Link>
                </div>
              </div>

              {/* Official Administration Instructions Card */}
              <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Before You Begin
                  </h2>
                  <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-semibold">
                    30 items · ~5 min
                  </span>
                </div>
                <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                  {OFFICIAL_INSTRUCTIONS.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Privacy &amp; Fair Guidance Guarantee:</strong> Your answers stay
                    private in your browser by default and can be deleted anytime. Academic quiz
                    results are never used to limit or exclude career paths.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6 RIASEC Interest Dimensions */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-8">
          <div className="max-w-3xl">
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              The Six Holland RIASEC Interest Areas
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              The O*NET® Mini Interest Profiler measures six broad vocational interest areas. Most
              people have a combination of two or three leading areas rather than just one.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {RIASEC_ORDER.map((code) => {
              const dim = RIASEC_DIMENSIONS[code];
              return (
                <div
                  key={code}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">
                      {dim.name}
                    </h3>
                    <span
                      className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800"
                      style={{ color: dim.accentColor }}
                    >
                      {dim.code}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {dim.shortFocus}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {dim.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Required O*NET Attribution Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
          <p>{ONET_MINI_IP_METADATA.prescribedAttribution}</p>
          <p>{ONET_MINI_IP_METADATA.databaseAttribution}</p>
        </div>
      </footer>
    </div>
  );
};
