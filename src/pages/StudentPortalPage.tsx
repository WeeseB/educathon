import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  KeyRound,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { roundDisplay } from '../lib/outcomeEngine';
import type { StudentCloSummary } from '../types/academic';
import { StudentGapsDashboard } from '../components/student/StudentGapsDashboard';
import { useChartTheme, tooltipStyle } from '../design/chartTheme';
import { Callout, EmptyState, Overline, PageHeader, ProgressBar, SectionCard, cn } from '../design/components';
import { AppShell, SidebarUser, type NavGroup } from '../design/shell/AppShell';
import { AuthLayout } from '../design/shell/AuthLayout';
import { Badge } from '../design/ui/Badge';
import { Button } from '../design/ui/Button';
import { Input } from '../design/ui/Input';
import { Tabs } from '../design/ui/Tabs';
import { useT } from '../i18n/t';

interface DemoProfileHint {
  studentId: string;
  firstName: string;
  lastName: string;
  archetype: string;
  description: string;
}

interface EnrolledCourseCard {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  institutionName: string;
  academicTerm: string;
  professorName: string;
  currentWeek: number;
  totalWeeks: number;
  isDemonstrationCourse: boolean;
  latestReleasedAssessment: {
    assessmentName: string;
    percent: number | null;
    earnedMarks: number | null;
    maxMarks: number;
    status: string;
  } | null;
  closMetLatestCount: number;
  closBelowThresholdCount: number;
  closImprovedCount: number;
  totalClosCount: number;
}

interface StudentWorkspaceData {
  course: {
    id: string;
    courseCode: string;
    courseTitle: string;
    institutionName: string;
    faculty: string;
    department: string;
    academicTerm: string;
    ownerName: string;
    currentWeek: number;
    totalWeeks: number;
    credits: number | null;
    textbook?: string;
    isDemonstrationCourse: boolean;
    demoDisclaimer?: string;
    individualThresholdPercent: number | null;
    individualThresholdSource: string;
    aggregationMethod: string;
    chapters: Array<{
      id: string;
      chapterNumber: string;
      title: string;
      startWeek: number;
      endWeek: number;
      cloIds: string[];
      status: string;
    }>;
  };
  student: {
    studentId: string;
    fullName: string;
    groupName: string | null;
  };
  myResults: Array<{
    assessmentId: string;
    name: string;
    type: string;
    academicWeek: number;
    actualDate: string | null;
    publishedAt: string | null;
    earnedMarks: number | null;
    maxMarks: number;
    percent: number | null;
    status: string;
    overallComment: string | null;
    items: Array<{
      itemId: string;
      numberLabel: string;
      title: string;
      maxMarks: number | null;
      status: string;
      earnedMarks: number | null;
      comment: string | null;
      cloIds: string[];
    }>;
  }>;
  myOutcomes: StudentCloSummary[];
  learningGaps: Array<{
    cloId: string;
    cloCode: string;
    shortDescription: string;
    officialWording: string;
    type: 'below_threshold' | 'insufficient_evidence';
    latestPercent: number | null;
    cumulativePercent: number | null;
    improvementDeltaPoints: number | null;
    constructiveMessage: string;
    chapters: Array<{ id: string; chapterNumber: string; title: string; weeks: string }>;
    assessmentHistory: StudentCloSummary['assessmentHistory'];
  }>;
  upcomingSchedule: Array<{
    assessmentId: string;
    name: string;
    type: string;
    academicWeek: number;
    plannedDate: string | null;
  }>;
}

type StudentTab = 'overview' | 'results' | 'outcomes' | 'gaps' | 'schedule' | 'live_quiz';

export const StudentPortalPage: React.FC = () => {
  const {
    isStudentAuthenticated,
    studentIdentity,
    signInStudent,
    signOutStudent,
    getStudentAuthHeaders,
  } = useApp();
  const t = useT();
  const navigate = useNavigate();
  const chart = useChartTheme();

  const [studentIdInput, setStudentIdInput] = useState('002026001');
  const [passwordInput, setPasswordInput] = useState('demo-student-2026');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoProfiles, setDemoProfiles] = useState<DemoProfileHint[]>([]);
  const [demoPasswordHint, setDemoPasswordHint] = useState('demo-student-2026');
  const [providerLabel, setProviderLabel] = useState('');

  const [courses, setCourses] = useState<EnrolledCourseCard[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<StudentWorkspaceData | null>(null);
  const [activeTab, setActiveTab] = useState<StudentTab>('overview');
  const [loading, setLoading] = useState(false);
  const [expandedCloId, setExpandedCloId] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  useEffect(() => {
    fetch('/api/auth/providers')
      .then((r) => r.json())
      .then((d) => {
        setDemoProfiles(d.demoProfiles || []);
        if (d.demoStudentDefaultPasswordHint) setDemoPasswordHint(d.demoStudentDefaultPasswordHint);
        if (d.studentIdentityProvider?.label) setProviderLabel(d.studentIdentityProvider.label);
      })
      .catch(() => {});
  }, []);

  const loadStudentCourses = useCallback(async () => {
    if (!isStudentAuthenticated) return;
    setLoading(true);
    try {
      const res = await fetch('/api/student/courses', {
        headers: getStudentAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        const list = (data.courses || []) as EnrolledCourseCard[];
        setCourses(list);
        if (list.length === 1 && !selectedCourseId) {
          setSelectedCourseId(list[0].courseId);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [isStudentAuthenticated, getStudentAuthHeaders, selectedCourseId]);

  useEffect(() => {
    void loadStudentCourses();
  }, [loadStudentCourses]);

  useEffect(() => {
    if (!isStudentAuthenticated || !selectedCourseId) {
      setWorkspace(null);
      return;
    }
    setLoading(true);
    fetch(`/api/student/courses/${selectedCourseId}`, {
      headers: getStudentAuthHeaders(),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Unable to load course'))))
      .then((data: StudentWorkspaceData) => setWorkspace(data))
      .catch(() => setWorkspace(null))
      .finally(() => setLoading(false));
  }, [isStudentAuthenticated, selectedCourseId, getStudentAuthHeaders]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    try {
      await signInStudent({
        studentId: studentIdInput.trim(),
        password: passwordInput,
      });
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLoginDemo = async (sid: string) => {
    setStudentIdInput(sid);
    setPasswordInput(demoPasswordHint);
    setLoginError(null);
    setSubmitting(true);
    try {
      await signInStudent({ studentId: sid, password: demoPasswordHint });
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isStudentAuthenticated) {
    return (
      <AuthLayout
        audience={t('Student Portal')}
        aside={
          <>
            <Overline className="text-teal-200">{t('Synthetic MGT 440 Demonstration Accounts')}</Overline>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-white">{t('Explore four distinct student learning journeys')}</h2>
            <p className="mt-1.5 text-sm text-indigo-200">
              {t('All identities and marks are synthetic demonstration data. Password:')}{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white">{demoPasswordHint}</code>
            </p>
            <div className="mt-6 space-y-2">
              {demoProfiles.map((p) => (
                <button
                  key={p.studentId}
                  type="button"
                  onClick={() => void quickLoginDemo(p.studentId)}
                  disabled={submitting}
                  className="group w-full rounded-[12px] border border-white/10 bg-white/5 p-3.5 text-left transition-colors hover:border-teal-300/50 hover:bg-white/10 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      {p.firstName} {p.lastName}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] text-indigo-100">{p.studentId}</span>
                  </div>
                  <p className="mt-1 mb-0 text-xs leading-5 text-indigo-200">{p.description}</p>
                </button>
              ))}
            </div>
          </>
        }
      >
        <h1 className="m-0 text-2xl font-semibold tracking-tight text-ink">{t('Student Academic Portal')}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          {t('Sign in with your Student ID and password to see released assessment marks, learning outcome progress, and areas to revisit.')}
        </p>

        <Callout tone="neutral" icon={<ShieldCheck />} title={providerLabel || t('Demonstration University Identity Provider')} className="mt-5">
          {t('ConceptLens never collects or forwards Moodle passwords. Institutional SSO (OIDC / SAML / authorized Moodle OAuth) connects through this identity layer once authorized by a university.')}
        </Callout>

        <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
          <label htmlFor="student-id-input" className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">{t('University Student ID')}</span>
            <Input
              id="student-id-input"
              type="text"
              value={studentIdInput}
              onChange={(e) => setStudentIdInput(e.target.value)}
              placeholder="002026001"
              required
              autoComplete="username"
              className="h-10 font-mono"
            />
            <span className="block text-xs text-faint">{t('Leading zeros are preserved.')}</span>
          </label>
          <label htmlFor="student-password-input" className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">{t('Password')}</span>
            <Input
              id="student-password-input"
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              required
              autoComplete="current-password"
              className="h-10"
            />
          </label>

          {loginError && (
            <div role="alert" className="flex items-center gap-2 rounded-control border border-danger/20 bg-danger-soft px-3 py-2.5 text-sm text-danger">
              <AlertCircle className="size-4 shrink-0" aria-hidden />
              <span>{loginError}</span>
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
            <KeyRound aria-hidden />
            {submitting ? t('Verifying credentials...') : t('Sign In to Student Portal')}
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-5 text-sm text-muted">
          <span>{t('Joining a classroom quiz?')}</span>
          <Link to="/join" className="inline-flex items-center gap-1.5 font-medium text-accent-text hover:underline">
            <QrCode className="size-4" aria-hidden />
            {t('Join with Session Code')}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  // --- Authenticated Student Portal ---
  const chartData =
    workspace?.myOutcomes.map((o) => ({
      name: o.cloCode,
      Latest: o.latestPercent !== null ? roundDisplay(o.latestPercent) : null,
      Cumulative: o.cumulativePercent !== null ? roundDisplay(o.cumulativePercent) : null,
    })) ?? [];

  const gapCount = workspace?.learningGaps.filter((g) => g.type === 'below_threshold').length ?? 0;
  const selectedCourse = courses.find((c) => c.courseId === selectedCourseId) ?? null;
  const tabLabel: Record<StudentTab, string> = {
    overview: t('Overview'),
    results: t('My Results'),
    outcomes: t('My Learning Outcomes'),
    gaps: t('My Learning Gaps'),
    schedule: t('Course Schedule'),
    live_quiz: t('Join Live Quiz'),
  };
  const tabIcon: Record<StudentTab, React.ReactNode> = {
    overview: <LayoutDashboard />,
    results: <CheckCircle2 />,
    outcomes: <Target />,
    gaps: <TrendingUp />,
    schedule: <Calendar />,
    live_quiz: <QrCode />,
  };

  const nav: NavGroup[] = [
    {
      label: t('Courses'),
      items: [
        {
          id: 'all-courses',
          label: t('My Courses'),
          icon: <BookOpen />,
          active: !selectedCourseId,
          onSelect: () => setSelectedCourseId(null),
        },
      ],
    },
    ...(selectedCourseId
      ? [
          {
            label: selectedCourse?.courseCode ?? workspace?.course.courseCode ?? t('Course'),
            items: (Object.keys(tabLabel) as StudentTab[]).map((id) => ({
              id,
              label: tabLabel[id],
              icon: tabIcon[id],
              active: activeTab === id,
              onSelect: () => setActiveTab(id),
              badge:
                id === 'gaps' && gapCount > 0 ? (
                  <Badge tone="partial" size="sm">
                    {gapCount}
                  </Badge>
                ) : undefined,
            })),
          },
        ]
      : []),
  ];

  return (
    <AppShell
      portalLabel={t('Student')}
      nav={nav}
      sidebarFooter={
        <SidebarUser
          name={`${studentIdentity?.firstName ?? ''} ${studentIdentity?.lastName ?? ''}`.trim() || t('Student')}
          subtitle={`${t('ID')} ${studentIdentity?.studentId ?? ''}`}
          onSignOut={signOutStudent}
        />
      }
      topbarLeft={
        <div className="flex min-w-0 items-center gap-2 text-sm">
          {workspace && selectedCourseId ? (
            <>
              <span className="hidden truncate font-semibold text-ink sm:inline">{workspace.course.courseCode}</span>
              <span className="hidden text-faint sm:inline" aria-hidden>
                /
              </span>
              <span className="truncate text-muted">{tabLabel[activeTab]}</span>
            </>
          ) : (
            <span className="truncate font-semibold text-ink">{t('My Courses')}</span>
          )}
          {studentIdentity?.isSyntheticDemo && (
            <span className="ml-1 hidden md:inline-flex">
              <Badge tone="partial">{t('Synthetic Demo Profile')}</Badge>
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-8">
        {/* Course list */}
        {!selectedCourseId && (
          <>
            <PageHeader
              eyebrow={t('Private student view')}
              title={t('Welcome back, {name}', { name: studentIdentity?.firstName ?? '' })}
              description={t('Only your own released assessment results and learning outcomes are shown here.')}
            />
            <section className="space-y-4">
              <h2 className="m-0 text-base font-semibold text-ink">{t('My Enrolled Courses ({n})', { n: courses.length })}</h2>
              {loading && courses.length === 0 ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-48 animate-pulse rounded-card border border-line bg-surface" />
                  ))}
                </div>
              ) : courses.length === 0 ? (
                <EmptyState
                  icon={<BookOpen />}
                  title={t('No active course enrolments found.')}
                  description={t('Student ID {id}', { id: studentIdentity?.studentId ?? '' })}
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {courses.map((c) => (
                    <button
                      key={c.courseId}
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(c.courseId);
                        setActiveTab('overview');
                      }}
                      className="group flex flex-col rounded-card border border-line bg-surface p-5 text-left shadow-raise transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-float"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="rounded-[7px] bg-brand-ink px-2 py-1 text-xs font-bold tracking-wide text-white">{c.courseCode}</span>
                        <ArrowUpRight className="size-4 text-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
                      </div>
                      <h3 className="mt-3 mb-0 text-base leading-snug font-semibold text-ink">{c.courseTitle}</h3>
                      <p className="mt-1 mb-0 text-[13px] text-faint">
                        {c.professorName} · {c.academicTerm}
                      </p>
                      <div className="mt-4 space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-muted">{t('Outcomes met')}</span>
                          <span className="text-faint tabular-nums">
                            {c.closMetLatestCount}/{c.totalClosCount}
                          </span>
                        </div>
                        <ProgressBar value={c.closMetLatestCount} max={Math.max(1, c.totalClosCount)} tone="attained" label={t('Outcomes met')} />
                      </div>
                      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-4">
                        <Badge tone="neutral">{t('Week {n} of {total}', { n: c.currentWeek, total: c.totalWeeks })}</Badge>
                        {c.closBelowThresholdCount > 0 && <Badge tone="partial">{t('{n} to revisit', { n: c.closBelowThresholdCount })}</Badge>}
                        {c.closImprovedCount > 0 && <Badge tone="attained">{t('{n} improved', { n: c.closImprovedCount })}</Badge>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {selectedCourseId && !workspace && loading && (
          <div className="space-y-4" aria-busy="true">
            <div className="h-20 w-2/3 animate-pulse rounded-card bg-subtle" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-card border border-line bg-surface" />
              ))}
            </div>
          </div>
        )}

        {/* Active course workspace */}
        {workspace && selectedCourseId && (
          <div className="space-y-6">
            <PageHeader
              eyebrow={`${workspace.course.institutionName} · ${workspace.course.academicTerm}`}
              title={
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-faint">{workspace.course.courseCode}</span>
                  <span>{workspace.course.courseTitle}</span>
                </span>
              }
              meta={
                <>
                  <Badge tone="neutral">{workspace.course.ownerName}</Badge>
                  <Badge tone="accent">{t('Week {n} of {total}', { n: workspace.course.currentWeek, total: workspace.course.totalWeeks })}</Badge>
                  {workspace.student.groupName && <Badge tone="neutral">{t('Project group: {g}', { g: workspace.student.groupName })}</Badge>}
                  {workspace.course.individualThresholdPercent !== null && (
                    <Badge tone="descriptive">{t('Outcome threshold {n}%', { n: workspace.course.individualThresholdPercent })}</Badge>
                  )}
                </>
              }
            />

            <div className="lg:hidden">
              <Tabs
                label={t('Course sections')}
                value={activeTab}
                onChange={setActiveTab}
                items={(Object.keys(tabLabel) as StudentTab[]).map((id) => ({
                  value: id,
                  label: tabLabel[id],
                  count: id === 'gaps' && gapCount > 0 ? gapCount : undefined,
                }))}
              />
            </div>


            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-xs text-slate-500">Released Assessments</p>
                    <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                      {workspace.myResults.length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-xs text-slate-500">Outcomes Met (Latest)</p>
                    <p className="mt-1 font-display text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      {workspace.myOutcomes.filter((o) => o.meetsThresholdOnLatest === true).length} /{' '}
                      {workspace.myOutcomes.length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-xs text-slate-500">Areas to Revisit</p>
                    <p className="mt-1 font-display text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      {workspace.myOutcomes.filter((o) => o.meetsThresholdOnLatest === false).length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-xs text-slate-500">Verified Improvements</p>
                    <p className="mt-1 font-display text-2xl font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                      {
                        workspace.myOutcomes.filter(
                          (o) => o.improvementDeltaPoints !== null && o.improvementDeltaPoints >= 10
                        ).length
                      }
                    </p>
                  </div>
                </div>

                {/* Highlight any verified reassessment improvements */}
                {workspace.myOutcomes.some(
                  (o) => o.improvementDeltaPoints !== null && o.improvementDeltaPoints >= 10
                ) && (
                  <div className="bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl p-4 space-y-2">
                    <h3 className="text-sm font-bold text-teal-900 dark:text-teal-200 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4" />
                      Observed Learning Progression
                    </h3>
                    {workspace.myOutcomes
                      .filter(
                        (o) => o.improvementDeltaPoints !== null && o.improvementDeltaPoints >= 10
                      )
                      .map((o) => (
                        <p key={o.cloId} className="text-xs text-teal-900 dark:text-teal-200">
                          <strong>
                            {o.cloCode} — {o.shortDescription}:
                          </strong>{' '}
                          Improved from {roundDisplay(o.previousPercent)}% to{' '}
                          {roundDisplay(o.latestPercent)}% (+
                          {roundDisplay(o.improvementDeltaPoints)} percentage points). Cumulative
                          achievement is {roundDisplay(o.cumulativePercent)}%.{' '}
                          {o.meetsThresholdOnLatest
                            ? 'Your latest assessment meets the current achievement threshold.'
                            : ''}
                        </p>
                      ))}
                  </div>
                )}

                {/* Chart: Latest vs Cumulative CLO performance */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <div className="mb-4">
                    <h3 className="font-display font-bold text-base">
                      My Learning Outcomes — Latest vs Cumulative Achievement
                    </h3>
                    <p className="text-xs text-slate-500">
                      Outcomes without released evidence are intentionally omitted rather than
                      displayed as 0%.
                    </p>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: chart.axis }} stroke={chart.grid} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: chart.axis }} stroke={chart.grid} unit="%" />
                        <Tooltip
                          contentStyle={tooltipStyle(chart)}
                          cursor={{ fill: chart.grid, opacity: 0.4 }}
                          formatter={(val) =>
                            val !== null && val !== undefined ? `${val}%` : 'No evidence'
                          }
                        />
                        {workspace.course.individualThresholdPercent !== null && (
                          <ReferenceLine
                            y={workspace.course.individualThresholdPercent}
                            stroke={chart.attained}
                            strokeDasharray="4 4"
                            label={{
                              value: `Threshold ${workspace.course.individualThresholdPercent}%`,
                              position: 'right',
                              fontSize: 11,
                              fill: chart.attained,
                            }}
                          />
                        )}
                        <Bar dataKey="Latest" fill={chart.series[0]} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Cumulative" fill={chart.series[1]} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: MY RESULTS */}
            {activeTab === 'results' && (
              <div className="space-y-4">
                {workspace.myResults.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                    No assessment results have been released by your professor yet. Draft grades
                    remain private until published.
                  </div>
                ) : (
                  workspace.myResults.map((res) => (
                    <div
                      key={res.assessmentId}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-mono text-slate-500">
                            Week {res.academicWeek} • Released Formal Paper Assessment
                          </span>
                          <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                            {res.name}
                          </h3>
                        </div>
                        <div className="text-right">
                          {res.status === 'absent' ? (
                            <span className="px-2.5 py-1 text-xs font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              Marked Absent
                            </span>
                          ) : res.percent !== null ? (
                            <div>
                              <span className="font-mono text-xl font-bold text-indigo-900 dark:text-white tabular-nums">
                                {roundDisplay(res.earnedMarks, 1)} / {res.maxMarks}
                              </span>
                              <span className="ml-2 font-mono text-sm font-semibold text-teal-700 dark:text-teal-400">
                                ({roundDisplay(res.percent, 1)}%)
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">Not yet graded</span>
                          )}
                        </div>
                      </div>

                      {res.overallComment && (
                        <div className="px-5 py-3 bg-indigo-50/50 dark:bg-indigo-950/20 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                          <strong>Professor Feedback:</strong> {res.overallComment}
                        </div>
                      )}

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">Exercise</th>
                              <th className="px-4 py-2.5 font-semibold">Linked CLOs</th>
                              <th className="px-4 py-2.5 font-semibold text-right">Your Mark</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {res.items.map((it) => (
                              <tr key={it.itemId}>
                                <td className="px-4 py-3">
                                  <span className="font-semibold">{it.numberLabel}</span> —{' '}
                                  {it.title}
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-indigo-700 dark:text-indigo-400">
                                  {it.cloIds.join(', ') || '—'}
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                                  {it.status === 'valid' || it.status === 'zero'
                                    ? `${it.earnedMarks} / ${it.maxMarks ?? '?'}`
                                    : it.status === 'absent'
                                      ? 'Absent'
                                      : it.status === 'exempt'
                                        ? 'Exempt'
                                        : 'Not graded'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: MY LEARNING OUTCOMES */}
            {activeTab === 'outcomes' && (
              <div className="space-y-3">
                {workspace.myOutcomes.map((o) => {
                  const isOpen = expandedCloId === o.cloId;
                  return (
                    <div
                      key={o.cloId}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedCloId(isOpen ? null : o.cloId)}
                        className="w-full p-4 sm:p-5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300">
                              {o.cloCode}
                            </span>
                            <span className="font-semibold text-sm text-slate-900 dark:text-white">
                              {o.shortDescription}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">{o.statusLabel}</p>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-right">
                            <p className="text-[11px] text-slate-500">Latest</p>
                            <p className="font-mono font-bold text-sm tabular-nums">
                              {o.latestPercent !== null ? `${roundDisplay(o.latestPercent)}%` : '—'}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-slate-500">Cumulative</p>
                            <p className="font-mono font-bold text-sm tabular-nums text-slate-600 dark:text-slate-300">
                              {o.cumulativePercent !== null
                                ? `${roundDisplay(o.cumulativePercent)}%`
                                : '—'}
                            </p>
                          </div>
                          {o.improvementDeltaPoints !== null && (
                            <span
                              className={`font-mono text-xs font-semibold px-2 py-0.5 rounded ${
                                o.improvementDeltaPoints >= 0
                                  ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {o.improvementDeltaPoints >= 0 ? '+' : ''}
                              {roundDisplay(o.improvementDeltaPoints)} pp
                            </span>
                          )}
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3">
                            <p className="font-semibold text-slate-700 dark:text-slate-200">
                              Official Syllabus Wording
                            </p>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                              {o.officialWording}
                            </p>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{o.interpretationNote}</p>

                          {o.assessmentHistory.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="font-semibold text-slate-700 dark:text-slate-200">
                                Supporting Released Assessment Evidence
                              </p>
                              {o.assessmentHistory.map((h) => (
                                <div
                                  key={h.assessmentId}
                                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-700"
                                >
                                  <div>
                                    <span className="font-semibold">{h.assessmentName}</span>
                                    <span className="ml-2 text-slate-500">
                                      (Week {h.academicWeek} •{' '}
                                      {h.contributions.map((c) => c.itemLabel).join('; ')})
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold tabular-nums">
                                    {roundDisplay(h.earnedMarks, 1)} / {roundDisplay(h.maxMarks, 1)}{' '}
                                    ({roundDisplay(h.percent, 1)}%)
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 4: MY LEARNING GAPS — student learning gap dashboard */}
            {activeTab === 'gaps' && (
              <StudentGapsDashboard
                gaps={workspace.learningGaps}
                outcomes={workspace.myOutcomes}
                threshold={workspace.course.individualThresholdPercent}
                currentWeek={workspace.course.currentWeek}
              />
            )}

            {/* TAB 5: COURSE SCHEDULE */}
            {activeTab === 'schedule' && (
              <div className="grid gap-6 xl:grid-cols-3">
                <SectionCard className="xl:col-span-2" title={t('Semester plan')} description={t('Chapters by week and their linked outcomes.')} padded={false}>
                  <ol className="m-0 list-none p-0">
                    {workspace.course.chapters.map((ch, i) => {
                      const isNow = workspace.course.currentWeek >= ch.startWeek && workspace.course.currentWeek <= ch.endWeek;
                      return (
                        <li key={ch.id} className="relative flex gap-4 px-5 py-4">
                          <div className="relative flex w-5 shrink-0 justify-center">
                            {i < workspace.course.chapters.length - 1 && <span aria-hidden className="absolute top-5 -bottom-4 w-px bg-line" />}
                            <span
                              aria-hidden
                              className={cn(
                                'relative mt-1 size-3 rounded-full border-2',
                                ch.status === 'completed'
                                  ? 'border-attained bg-attained'
                                  : isNow || ch.status === 'in_progress'
                                    ? 'border-accent bg-surface ring-4 ring-accent/15'
                                    : 'border-line-strong bg-surface',
                              )}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-faint tabular-nums">{t('Weeks {a}–{b}', { a: ch.startWeek, b: ch.endWeek })}</span>
                              <Badge size="sm" tone={ch.status === 'completed' ? 'attained' : ch.status === 'in_progress' ? 'accent' : 'neutral'}>
                                {ch.status === 'completed' ? t('Covered') : ch.status === 'in_progress' ? t('In Progress') : t('Scheduled')}
                              </Badge>
                              {isNow && <Badge size="sm" tone="formative">{t('This week')}</Badge>}
                            </div>
                            <p className="m-0 mt-1 text-sm font-medium text-ink">
                              {ch.chapterNumber} · {ch.title}
                            </p>
                            {ch.cloIds.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {ch.cloIds.map((id) => (
                                  <Badge key={id} size="sm" tone="descriptive">
                                    {workspace.myOutcomes.find((o) => o.cloId === id)?.cloCode ?? id}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </SectionCard>

                <SectionCard
                  title={
                    <span className="flex items-center gap-2">
                      <Clock className="size-4 text-faint" aria-hidden />
                      {t('Upcoming Scheduled Assessments')}
                    </span>
                  }
                  padded={workspace.upcomingSchedule.length === 0}
                >
                  {workspace.upcomingSchedule.length === 0 ? (
                    <p className="m-0 text-sm text-muted">{t('No upcoming assessments are scheduled.')}</p>
                  ) : (
                    <ul className="m-0 list-none divide-y divide-line p-0">
                      {workspace.upcomingSchedule.map((u) => (
                        <li key={u.assessmentId} className="flex items-center justify-between gap-3 px-5 py-3.5">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink">{u.name}</span>
                            {u.plannedDate && <span className="block text-xs text-faint">{u.plannedDate}</span>}
                          </span>
                          <Badge tone="partial" className="shrink-0 tabular-nums">
                            {t('Week {n}', { n: u.academicWeek })}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionCard>
              </div>
            )}

            {/* TAB 6: JOIN LIVE QUIZ */}
            {activeTab === 'live_quiz' && (
              <SectionCard className="max-w-xl" title={t('Join a Live Diagnostic Quiz')}>
                <p className="m-0 text-sm leading-6 text-muted">
                  {t('Enter the session code displayed by your professor, or scan the classroom QR code. Live quizzes are formative and never change formal course grades.')}
                </p>
                <form
                  className="mt-5 flex flex-col gap-2 sm:flex-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    navigate(joinCodeInput.trim() ? `/join/${joinCodeInput.trim()}` : '/join');
                  }}
                >
                  <Input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="DEMO26"
                    aria-label={t('Session code')}
                    className="h-11 flex-1 font-mono text-base tracking-[0.2em] uppercase"
                  />
                  <Button type="submit" variant="primary" size="lg" className="h-11">
                    <QrCode aria-hidden />
                    {t('Join Session')}
                  </Button>
                </form>
              </SectionCard>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
};
