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
  Target,
  TrendingUp,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { useT } from '../i18n/t';
import { Button } from '../design/ui/Button';
import { Badge } from '../design/ui/Badge';
import { ProgressBar, cn } from '../design/components';
import { cloStatusTone, heatClass } from '../design/academic';

/** Bar tone for the CLO snapshot (presentation only). */
const BAR_TONE: Record<string, 'attained' | 'gap' | 'partial' | 'accent'> = {
  attained: 'attained',
  gap: 'gap',
  partial: 'partial',
};

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { signInDemoProfessor } = useApp();
  const t = useT();
  const [launchingDemo, setLaunchingDemo] = useState(false);
  const [quizCode, setQuizCode] = useState('');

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

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quizCode.trim().toUpperCase();
    navigate(clean ? `/join/${encodeURIComponent(clean)}` : '/join');
  };

  // MGT 440 demonstration snapshot (static reference content, unchanged).
  const snapshot = [
    { code: 'CLO1', label: t('Entrepreneurship foundations'), pct: 86, status: t('Cumulative target met'), statusCode: 'cumulative_target_met' },
    { code: 'CLO2', label: t('Business startup regulations'), pct: 83, delta: t('+46 pp since Test 1'), status: t('Target met on latest'), statusCode: 'target_met_latest' },
    { code: 'CLO5', label: t('Business plan evaluation'), pct: 65, status: t('Below target'), statusCode: 'below_target' },
    { code: 'CLO4', label: t('Environmental & life cycle analysis'), pct: null as number | null, status: t('Taught, not assessed'), statusCode: 'taught_not_assessed' },
  ];

  const features = [
    {
      icon: <Target aria-hidden />,
      tone: 'bg-attained-soft text-attained',
      title: t('Outcome tracking'),
      body: t('Import your official PDF/DOCX syllabus or build it manually. Verbatim CLO and SO/PLO wording, with planned, taught, assessed and attained states kept separate.'),
      points: [t('Latest and cumulative attainment'), t('Explicit denominators (active, absent, exempt, withdrawn)')],
    },
    {
      icon: <FileSpreadsheet aria-hidden />,
      tone: 'bg-accent-soft text-accent-text',
      title: t('Gradebook & Excel'),
      body: t('Record exercise-level paper exam marks manually or from Excel. Genuine XLSX/CSV roster and gradebook templates round-trip with your existing workflow.'),
      points: [t('Exercise-level marks, not just totals'), t('Group and individual rubric scores kept apart')],
    },
    {
      icon: <Layers aria-hidden />,
      tone: 'bg-descriptive-soft text-descriptive',
      title: t('Exam alignment'),
      body: t('Upload professor-authored exams before administration. AI extracts exercises and suggests CLO mappings for your approval, without ever modifying your exam.'),
      points: [t('Interactive Exercise × CLO matrix'), t('Flags unassessed or below-target outcomes')],
    },
    {
      icon: <QrCode aria-hidden />,
      tone: 'bg-formative-soft text-formative',
      title: t('Live diagnostics'),
      body: t('Optional in-class quizzes on any smartphone, with misconception-aware distractors and optional confidence ratings. Results are shown to the class only in aggregate.'),
      points: [t('QR join, no student account needed'), t('Before/after intervention comparison')],
    },
    {
      icon: <BarChart3 aria-hidden />,
      tone: 'bg-partial-soft text-partial',
      title: t('Course reports'),
      body: t('Semester Course Assessment Reports in PDF and Excel, with grounded commentary that cites the evidence it is based on.'),
      points: [t('Print-ready layouts'), t('Excel export for accreditation files')],
    },
    {
      icon: <TrendingUp aria-hidden />,
      tone: 'bg-attained-soft text-attained',
      title: t('Student learning gaps'),
      body: t('Students see constructive, private feedback on outcomes to revisit and the chapters that cover them — never a public ranking.'),
      points: [t('Reassessment improvement made visible'), t('Missing evidence shown as missing, not 0%')],
    },
  ];

  return (
    <div className="min-h-screen bg-page text-ink">
      <TopNav />

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line bg-surface">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,var(--ui-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--ui-border)_1px,transparent_1px)] [background-size:40px_40px] [mask-image:radial-gradient(ellipse_at_top_left,black_30%,transparent_75%)]"
        />
        <div className="relative mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="min-w-0 space-y-7 lg:col-span-7">
              <p className="m-0 inline-flex items-center gap-2 rounded-full bg-attained-soft px-3 py-1.5 text-xs leading-snug font-medium text-attained ring-1 ring-attained/20 ring-inset">
                <span className="size-1.5 shrink-0 rounded-full bg-attained" aria-hidden />
                {t('Academic Intelligence Layer — Built to Operate Alongside Moodle')}
              </p>

              <h1 className="m-0 text-4xl leading-[1.06] font-semibold tracking-tight text-balance text-ink sm:text-5xl lg:text-[3.4rem]">
                {t('Beyond grades.')}
                <br />
                <span className="text-accent-text">{t('Understand learning.')}</span>
              </h1>

              <p className="m-0 max-w-2xl text-lg leading-relaxed text-muted">
                {t('Track Course Learning Outcomes across an entire semester, verify paper examination alignment against your official syllabus, pinpoint student learning gaps, and run live diagnostic quizzes—without adding daily administrative overhead.')}
              </p>

              {/* Primary entry points */}
              <div className="grid gap-3 sm:grid-cols-2">
                <Link
                  to="/professor"
                  className="group flex min-h-[72px] items-center gap-3.5 rounded-card border border-line bg-surface p-4 shadow-raise transition-colors hover:border-accent/40 hover:bg-hover"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-fg [&>svg]:size-5">
                    <BookOpen aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{t('Professor Login')}</span>
                    <span className="block text-xs text-muted">{t('Syllabus, gradebook, alignment & reports')}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
                <Link
                  to="/student"
                  className="group flex min-h-[72px] items-center gap-3.5 rounded-card border border-line bg-surface p-4 shadow-raise transition-colors hover:border-attained/40 hover:bg-hover"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-attained-soft text-attained [&>svg]:size-5">
                    <GraduationCap aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{t('Student Login')}</span>
                    <span className="block text-xs text-muted">{t('Your outcomes, gaps and released results')}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleExploreDemo}
                  disabled={launchingDemo}
                >
                  {launchingDemo ? t('Opening MGT 440 Demo...') : t('Explore Demonstration (MGT 440)')}
                  <ArrowRight aria-hidden className="size-4" />
                </Button>

                {/* Join-quiz code box */}
                <form
                  onSubmit={handleQuickJoin}
                  className="flex h-11 min-w-0 items-center gap-1 rounded-control border border-input bg-surface pr-1 pl-3 focus-within:border-accent"
                >
                  <QrCode className="size-4 shrink-0 text-faint" aria-hidden />
                  <label htmlFor="landing-quiz-code" className="sr-only">
                    {t('Classroom code')}
                  </label>
                  <input
                    id="landing-quiz-code"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    maxLength={12}
                    placeholder={t('Quiz code')}
                    value={quizCode}
                    onChange={(e) => setQuizCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    className="h-full w-full min-w-0 bg-transparent font-mono text-sm tracking-[0.2em] text-ink uppercase outline-none placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:text-faint sm:w-32"
                  />
                  <Button type="submit" variant="secondary" size="sm" className="shrink-0">
                    {t('Join Live Quiz')}
                  </Button>
                </form>
              </div>

              <ul className="m-0 grid list-none grid-cols-1 gap-4 border-t border-line p-0 pt-5 text-xs leading-5 text-muted sm:grid-cols-3">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-attained" aria-hidden />
                  <span>{t('Deterministic outcome math—AI assists extraction & mapping, never fabricates grades.')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <ClipboardCheck className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden />
                  <span>{t('Formal exams stay on paper. Professors retain full academic authority.')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-attained" aria-hidden />
                  <span>{t('Genuine XLSX/CSV roster & exercise-level gradebook templates and reports.')}</span>
                </li>
              </ul>
            </div>

            {/* CLO snapshot (MGT 440 reference demo) */}
            <div className="min-w-0 lg:col-span-5">
              <div className="rounded-card border border-line bg-surface shadow-float">
                <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                  <div className="min-w-0">
                    <p className="m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase">
                      {t('Reference Syllabus Demo')}
                    </p>
                    <h2 className="m-0 mt-0.5 text-[15px] font-semibold text-ink">{t('MGT 440 — Entrepreneurship')}</h2>
                    <p className="m-0 text-xs text-muted">{t('Université La Sagesse • Fall 2026 • Week 10 of 15')}</p>
                  </div>
                  <Badge tone="neutral" className="shrink-0 font-mono">
                    {t('8 CLOs • 9 PLOs')}
                  </Badge>
                </div>

                <div className="space-y-4 px-5 py-4">
                  <div className="flex items-center justify-between gap-3 text-xs font-medium text-faint">
                    <span>{t('Course Learning Outcome Status')}</span>
                    <span>{t('Latest vs Target (75%)')}</span>
                  </div>

                  {snapshot.map((row) => {
                    const tone = cloStatusTone(row.statusCode);
                    return (
                      <div key={row.code} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <p className="m-0 min-w-0 truncate text-[13px]">
                            <span className="font-semibold text-ink">{row.code}</span>{' '}
                            <span className="text-muted">— {row.label}</span>
                          </p>
                          <span
                            className={cn(
                              'inline-flex h-6 min-w-[3.25rem] shrink-0 items-center justify-center rounded-[6px] px-1.5 font-mono text-xs font-semibold tabular-nums',
                              heatClass(row.pct, 75),
                            )}
                          >
                            {row.pct !== null ? `${row.pct}%` : t('No evidence')}
                          </span>
                        </div>
                        {row.pct !== null ? (
                          <ProgressBar
                            value={row.pct}
                            threshold={75}
                            tone={BAR_TONE[tone] ?? 'accent'}
                            label={`${row.code} ${row.pct}%`}
                          />
                        ) : (
                          <div className="h-1.5 w-full rounded-full border border-dashed border-line-strong" aria-hidden />
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={tone} size="sm">
                            {row.status}
                          </Badge>
                          {row.delta && (
                            <span className="text-[11px] font-semibold text-attained tabular-nums">{row.delta}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border-t border-line bg-subtle px-5 py-3.5 text-xs leading-5 text-muted">
                  <p className="m-0 font-semibold text-ink">{t('Honest Academic Transparency')}</p>
                  <p className="m-0 mt-0.5">
                    {t('Missing evidence is never reported as 0%, and SO/PLO views clearly distinguish course contribution from unconfigured institutional aggregation formulas.')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section className="py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl space-y-2">
            <p className="m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase">{t('What ConceptLens does')}</p>
            <h2 className="m-0 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {t('One coherent semester workflow for professors and students')}
            </h2>
            <p className="m-0 text-muted">
              {t('Turn everyday syllabi, paper exams, rubrics, and optional live quizzes into clear learning evidence.')}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5 shadow-raise">
                <span className={cn('flex size-10 items-center justify-center rounded-[10px] [&>svg]:size-5', f.tone)}>{f.icon}</span>
                <h3 className="m-0 text-base font-semibold text-ink">{f.title}</h3>
                <p className="m-0 text-sm leading-6 text-muted">{f.body}</p>
                <ul className="m-0 mt-auto list-none space-y-1.5 border-t border-line p-0 pt-3 text-xs text-muted">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-px size-3.5 shrink-0 text-attained" aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy & honesty band */}
      <section className="bg-brand-ink py-14 text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-3 lg:col-span-5">
            <p className="m-0 text-overline font-semibold tracking-[0.08em] text-white/60 uppercase">{t('Privacy & academic honesty')}</p>
            <h2 className="m-0 text-2xl font-semibold tracking-tight sm:text-3xl">
              {t('Evidence you can defend in front of an accreditation committee.')}
            </h2>
          </div>
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:col-span-7">
            {[
              t('Missing evidence is reported as missing — never silently counted as 0%.'),
              t('AI suggestions always wait for professor approval; outcome math is deterministic.'),
              t('Live quiz results are public only in aggregate. Students join with an alias, no account.'),
              t('Students see only their own released results, never a class ranking.'),
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5 rounded-card border border-white/15 bg-white/5 p-4 text-sm leading-6 text-white/85">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-white/70" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-faint sm:flex-row sm:items-center sm:px-6">
          <BrandLogo variant="horizontal" size="sm" />
          <nav aria-label={t('Footer')} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/professor" className="hover:text-ink">{t('Professor Portal')}</Link>
            <Link to="/student" className="hover:text-ink">{t('Student Portal')}</Link>
            <Link to="/join" className="hover:text-ink">{t('Join Live Quiz')}</Link>
          </nav>
          <p className="m-0">{t('Academic learning outcome intelligence for professors & students • Operates alongside Moodle')}</p>
        </div>
      </footer>
    </div>
  );
};
