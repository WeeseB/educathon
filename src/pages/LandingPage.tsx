import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  HeartHandshake,
  Layers,
  QrCode,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { BrandLogo } from '../components/BrandLogo';
import { useI18n } from '../i18n/translations';

export const LandingPage: React.FC = () => {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              <span className="h-2 w-2 rounded-full bg-teal-600 shrink-0" />
              <span>{t('landing.badge')}</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-extrabold tracking-tight text-[#1E1B4B] dark:text-white leading-[1.08] text-balance">
              {t('landing.heroTitle1')}
              <br />
              <span className="text-teal-600 dark:text-teal-400">{t('landing.heroTitle2')}</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {t('landing.heroDesc')}
            </p>

            {/* Primary Entry Points */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/professor"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-semibold text-sm transition-colors"
              >
                <BookOpen className="w-4 h-4" />
                <span>{t('landing.ctaEducator')}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                to="/student"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-slate-900 dark:text-white font-semibold text-sm transition-colors"
              >
                <GraduationCap className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>{t('landing.ctaStudent')}</span>
              </Link>

              <Link
                to="/parent"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-amber-500 text-slate-900 dark:text-white font-semibold text-sm transition-colors"
              >
                <HeartHandshake className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{t('landing.ctaParent')}</span>
              </Link>

              <Link
                to="/join"
                className="inline-flex items-center gap-2 px-3.5 py-3 rounded-lg text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 font-medium text-sm transition-colors"
              >
                <QrCode className="w-4 h-4" />
                <span>{t('landing.ctaLiveQuiz')}</span>
              </Link>
            </div>

            <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <span>{t('landing.trust1')}</span>
              </div>
              <div className="flex items-start gap-2">
                <ClipboardCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>{t('landing.trust2')}</span>
              </div>
              <div className="flex items-start gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <span>{t('landing.trust3')}</span>
              </div>
            </div>
          </div>

          {/* Right Visual Showcase: Structured University & School Outcome Preview */}
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                    {t('landing.previewEyebrow')}
                  </p>
                  <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                    {t('landing.previewTitle')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('landing.previewSubtitle')}
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                  CLO / OBJ
                </span>
              </div>

              {/* Mini Outcome Mastery Snapshot */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Outcome / Curriculum Objective</span>
                  <span>Latest vs Target (75%)</span>
                </div>

                {[
                  {
                    code: 'CLO1 / OBJ1',
                    label: 'Core conceptual foundations',
                    pct: 86,
                    status: 'Cumulative target met',
                    tone: 'bg-teal-600',
                  },
                  {
                    code: 'CLO2 / OBJ2',
                    label: 'Analytical & problem-solving models',
                    pct: 83,
                    delta: '+46 pp since Test 1',
                    status: 'Target met on reassessment',
                    tone: 'bg-indigo-600',
                  },
                  {
                    code: 'CLO5 / OBJ5',
                    label: 'Applied evaluation & synthesis',
                    pct: 65,
                    status: 'Below target — targeted review',
                    tone: 'bg-amber-600',
                  },
                  {
                    code: 'CLO4 / OBJ4',
                    label: 'Systems & lifecycle inquiry',
                    pct: null,
                    status: 'Taught, awaiting assessment',
                    tone: 'bg-slate-300',
                  },
                ].map((row) => (
                  <div key={row.code} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {row.code}{' '}
                        <span className="font-normal text-slate-500">— {row.label}</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                        {row.pct !== null ? `${row.pct}%` : 'No evidence'}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${row.tone}`}
                        style={{ width: row.pct !== null ? `${row.pct}%` : '8%' }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{row.status}</span>
                      {row.delta && (
                        <span className="font-semibold text-teal-700 dark:text-teal-400">
                          {row.delta}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  {t('landing.honestTitle')}
                </p>
                <p>{t('landing.honestDesc')}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Universities & K-12 Schools Audience Pillars */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="max-w-3xl mb-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1E1B4B] dark:text-white">
            {t('landing.audiencesTitle')}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
            {t('landing.audiencesSubtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t('landing.aud1Title')}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('landing.aud1Desc')}
              </p>
            </div>
            <Link
              to="/professor"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline"
            >
              <span>{t('landing.ctaEducator')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-teal-700 dark:text-teal-400">
                <HeartHandshake className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t('landing.aud2Title')}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('landing.aud2Desc')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                to="/student"
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                <span>{t('landing.ctaStudent')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/parent"
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
              >
                <span>{t('landing.ctaParent')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-800 dark:text-slate-200">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t('landing.aud3Title')}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('landing.aud3Desc')}
              </p>
            </div>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-400 hover:underline"
            >
              <span>{t('nav.adminConsole')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Three Core Capabilities */}
      <section className="bg-white dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1E1B4B] dark:text-white">
              {t('landing.workflowTitle')}
            </h2>
            <p className="mt-2 text-slate-600 dark:text-slate-400">
              {t('landing.workflowSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <TrendingUp className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                1. Understand student performance
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Record exercise-level paper test and homework marks manually or from Excel.
                ConceptLens tracks both <strong>latest</strong> and <strong>cumulative</strong>{' '}
                achievement so genuine reassessment improvement is never buried by earlier mistakes.
              </p>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Constructive Student &amp; Parent learning progression portals
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Optional live diagnostic quizzes with misconception distractors
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-teal-700 dark:text-teal-400">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                2. Track outcomes &amp; curriculum standards
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Import university PDF/DOCX syllabi or K-12 curriculum plans. Preserve verbatim CLO /
                learning objective wording, align to PLO or school competency standards, and separate
                planned, taught, assessed, and attained states.
              </p>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Explicit denominators (active, absent, exempt, withdrawn)
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Configurable project rubrics separating group &amp; individual scores
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <BarChart3 className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                3. Improve assessment &amp; institutional visibility
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Upload educator-authored paper exams before administration. Gemini extracts
                exercises, suggests outcome mappings for educator approval, and surfaces unassessed
                objectives across courses and school divisions.
              </p>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Interactive Exercise × Outcome matrix preventing double counting
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Visual Course &amp; Institutional Compliance Reports (PDF, CSV &amp; Excel)
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <BrandLogo variant="horizontal" size="sm" />
        <div className="flex flex-wrap items-center gap-4">
          <p>{t('landing.footerTagline')}</p>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">
            |
          </span>
          <Link
            to="/parent"
            className="font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors whitespace-nowrap"
          >
            {t('nav.parentPortal')}
          </Link>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">
            |
          </span>
          <Link
            to="/admin"
            className="font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors whitespace-nowrap"
          >
            {t('nav.adminConsole')}
          </Link>
        </div>
      </footer>
    </div>
  );
};
