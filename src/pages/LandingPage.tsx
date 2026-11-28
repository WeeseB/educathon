import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  QrCode,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { signInDemoProfessor } = useApp();
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const handleExploreDemo = async () => {
    setLaunchingDemo(true);
    try {
      await signInDemoProfessor({ oneClickDemo: true });
      navigate('/professor');
    } catch {
      navigate('/professor');
    } finally {
      setLaunchingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              <span className="h-2 w-2 rounded-full bg-teal-600" />
              Academic Intelligence Layer — Built to Operate Alongside Moodle
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-extrabold tracking-tight text-[#1E1B4B] dark:text-white leading-[1.08] text-balance">
              Beyond grades.
              <br />
              <span className="text-teal-600 dark:text-teal-400">Understand learning.</span>
            </h1>

            <p className="text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              Track Course Learning Outcomes across an entire semester, verify paper examination
              alignment against your official syllabus, pinpoint student learning gaps, and run
              live diagnostic quizzes—without adding daily administrative overhead.
            </p>

            {/* 4 Primary Entry Points */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleExploreDemo}
                disabled={launchingDemo}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {launchingDemo ? 'Opening MGT 440 Demo...' : 'Explore Demonstration (MGT 440)'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <Link
                to="/professor"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-indigo-400 text-slate-900 dark:text-white font-semibold text-sm transition-colors"
              >
                <BookOpen className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                Professor Login
              </Link>

              <Link
                to="/student"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-slate-900 dark:text-white font-semibold text-sm transition-colors"
              >
                <GraduationCap className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                Student Login
              </Link>

              <Link
                to="/join"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 font-medium text-sm transition-colors"
              >
                <QrCode className="w-4 h-4" />
                Join Live Quiz
              </Link>
            </div>

            <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <span>Deterministic outcome math—AI assists extraction & mapping, never fabricates grades.</span>
              </div>
              <div className="flex items-start gap-2">
                <ClipboardCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>Formal exams stay on paper. Professors retain full academic authority.</span>
              </div>
              <div className="flex items-start gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <span>Genuine XLSX/CSV roster & exercise-level gradebook templates and reports.</span>
              </div>
            </div>
          </div>

          {/* Right Visual Showcase: Structured Academic Intelligence Preview */}
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                    Reference Syllabus Demo
                  </p>
                  <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                    MGT 440 — Entrepreneurship
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Université La Sagesse • Fall 2026 • Week 10 of 15
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  8 CLOs • 9 PLOs
                </span>
              </div>

              {/* Mini CLO Attainment Snapshot */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Course Learning Outcome Status</span>
                  <span>Latest vs Target (75%)</span>
                </div>

                {[
                  { code: 'CLO1', label: 'Entrepreneurship foundations', pct: 86, status: 'Cumulative target met', tone: 'bg-teal-600' },
                  { code: 'CLO2', label: 'Business startup regulations', pct: 83, delta: '+46 pp since Test 1', status: 'Target met on latest', tone: 'bg-indigo-600' },
                  { code: 'CLO5', label: 'Business plan evaluation', pct: 65, status: 'Below target', tone: 'bg-amber-600' },
                  { code: 'CLO4', label: 'Environmental & life cycle analysis', pct: null, status: 'Taught, not assessed', tone: 'bg-slate-300' },
                ].map((row) => (
                  <div key={row.code} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {row.code} <span className="font-normal text-slate-500">— {row.label}</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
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
                  Honest Academic Transparency
                </p>
                <p>
                  Missing evidence is never reported as 0%, and SO/PLO views clearly distinguish
                  course contribution from unconfigured institutional aggregation formulas.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Core Capabilities */}
      <section className="bg-white dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1E1B4B] dark:text-white">
              One coherent semester workflow for professors and students
            </h2>
            <p className="mt-2 text-slate-600 dark:text-slate-400">
              Built around three foundational capabilities that turn everyday syllabi, paper exams,
              rubrics, and optional live quizzes into clear learning evidence.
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
                Record exercise-level paper exam marks manually or from Excel. ConceptLens tracks
                both <strong>latest</strong> and <strong>cumulative</strong> achievement so genuine
                reassessment improvement is never buried by earlier mistakes.
              </p>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Constructive student learning gap & progression portal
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
                2. Track learning outcome achievement
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Import your official PDF/DOCX syllabus or build manually. Preserve verbatim CLO and
                grouped SO/PLO wording, edit alignment matrices, and separate planned, taught,
                assessed, and attained states.
              </p>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Explicit denominators (active, absent, exempt, withdrawn)
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Configurable project rubrics separating group & individual scores
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <BarChart3 className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                3. Improve assessment coverage
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Upload professor-authored paper exams before administration. Gemini extracts
                exercises, suggests CLO mappings for professor approval, and highlights unassessed
                or below-target outcomes without ever modifying your exam.
              </p>
              <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Interactive Exercise × CLO matrix preventing double counting
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  Visual semester Course Assessment Reports (PDF & Excel)
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <BrandLogo variant="horizontal" size="sm" />
        <p>
          Academic learning outcome intelligence for professors & students • Operates alongside Moodle
        </p>
      </footer>
    </div>
  );
};
