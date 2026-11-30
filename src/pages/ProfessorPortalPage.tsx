import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronsUpDown,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  Sun,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { AssessmentsTab } from '../components/academic/AssessmentsTab';
import { BrandAssetsPanel } from '../components/academic/BrandAssetsPanel';
import { CourseCreatorModal } from '../components/academic/CourseCreatorModal';
import { LearningOutcomesTab } from '../components/academic/LearningOutcomesTab';
import { ReportsTab } from '../components/academic/ReportsTab';
import { StudentsTab } from '../components/academic/StudentsTab';
import { SyllabusTab } from '../components/academic/SyllabusTab';
import { TeachingProgressTab } from '../components/academic/TeachingProgressTab';
import { useApp, type AppLocale } from '../context/AppContext';
import { cloStatusTone } from '../design/academic';
import { Callout, DataFrame, EmptyState, PageHeader, ProgressBar, SectionCard, StatCard, cn } from '../design/components';
import { AppShell, SidebarUser, type NavGroup } from '../design/shell/AppShell';
import { AuthLayout } from '../design/shell/AuthLayout';
import { Badge } from '../design/ui/Badge';
import { Button } from '../design/ui/Button';
import { Input } from '../design/ui/Input';
import {
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuTrigger,
} from '../design/ui/Menu';
import { Tabs } from '../design/ui/Tabs';
import { Tooltip } from '../design/ui/Tooltip';
import { useT } from '../i18n/t';
import type {
  AssessmentRubric,
  AuditLogEntry,
  CourseAnalyticsSnapshot,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  GradeImportAudit,
  GradeRevisionRecord,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentProfile,
} from '../types/academic';

type SidebarSection =
  | 'overview'
  | 'courses'
  | 'students'
  | 'assessments'
  | 'live_quizzes'
  | 'outcomes'
  | 'reports'
  | 'settings';

type CourseWorkspaceTab =
  | 'overview'
  | 'syllabus'
  | 'students'
  | 'progress'
  | 'assessments'
  | 'live_quizzes'
  | 'outcomes'
  | 'reports';

interface CourseListApiRow {
  course: CourseRecord;
  activeStudentsCount: number;
  assessmentsCount: number;
  closBelowTargetCount: number;
  closMissingEvidenceCount: number;
  openInconsistenciesCount: number;
}

interface CourseListSummary {
  id: string;
  courseCode: string;
  courseTitle: string;
  academicTerm: string;
  section: string;
  institutionName: string;
  currentWeek: number;
  totalWeeks: number;
  isDemonstrationCourse: boolean;
  cloCount: number;
  activeStudentCount: number;
  assessmentsCount: number;
  closBelowTargetCount: number;
  openInconsistenciesCount: number;
}

interface FullCourseBundle {
  course: CourseRecord;
  enrolments: CourseEnrolment[];
  students: StudentProfile[];
  assessments: CourseAssessment[];
  grades: StudentAssessmentGrade[];
  rubrics: AssessmentRubric[];
  rubricEvaluations: RubricEvaluationRecord[];
  revisions: GradeRevisionRecord[];
  gradeImports: GradeImportAudit[];
  auditLogs: AuditLogEntry[];
  analytics: CourseAnalyticsSnapshot;
}

export function ProfessorPortalPage() {
  const navigate = useNavigate();
  const {
    isTeacherAuthenticated,
    isDemoTeacher,
    teacherDisplayName,
    authReady,
    authError,
    signInWithGoogle,
    signInDemoProfessor,
    signOutAll,
    getTeacherAuthHeaders,
    launchInteractiveDemo,
    theme,
    toggleTheme,
    locale,
    setLocale,
  } = useApp();
  const t = useT();

  const [sidebar, setSidebar] = useState<SidebarSection>('courses');
  const [courseTab, setCourseTab] = useState<CourseWorkspaceTab>('overview');
  const [courses, setCourses] = useState<CourseListSummary[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [bundle, setBundle] = useState<FullCourseBundle | null>(null);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Auth screen credential form
  const [showCredForm, setShowCredForm] = useState(false);
  const [profEmail, setProfEmail] = useState('prof.entrepreneurship@uls.demo');
  const [profPassword, setProfPassword] = useState('demo-professor-2026');
  const [authBusy, setAuthBusy] = useState(false);
  const [liveQuizBusy, setLiveQuizBusy] = useState(false);

  const loadCourseList = useCallback(async () => {
    setLoadingCourses(true);
    setLoadError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch('/api/academic/courses', { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load courses.');
      const rawRows = (data.courses || []) as CourseListApiRow[];
      const list: CourseListSummary[] = rawRows.map((row) => ({
        id: row.course.id,
        courseCode: row.course.courseCode,
        courseTitle: row.course.courseTitle,
        academicTerm: row.course.academicTerm,
        section: row.course.section,
        institutionName: row.course.institutionName,
        currentWeek: row.course.currentWeek,
        totalWeeks: row.course.totalWeeks,
        isDemonstrationCourse: row.course.isDemonstrationCourse,
        cloCount: row.course.clos.length,
        activeStudentCount: row.activeStudentsCount,
        assessmentsCount: row.assessmentsCount,
        closBelowTargetCount: row.closBelowTargetCount,
        openInconsistenciesCount: row.openInconsistenciesCount,
      }));
      setCourses(list);
      setSelectedCourseId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? '';
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load courses.');
    } finally {
      setLoadingCourses(false);
    }
  }, [getTeacherAuthHeaders]);

  const loadCourseBundle = useCallback(
    async (courseId: string) => {
      if (!courseId) {
        setBundle(null);
        return;
      }
      setLoadingBundle(true);
      setLoadError(null);
      try {
        const headers = await getTeacherAuthHeaders();
        const res = await fetch(`/api/academic/courses/${courseId}`, { headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load course workspace.');
        setBundle(data as FullCourseBundle);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load course workspace.');
      } finally {
        setLoadingBundle(false);
      }
    },
    [getTeacherAuthHeaders]
  );

  useEffect(() => {
    if (isTeacherAuthenticated) {
      void loadCourseList();
    } else {
      setCourses([]);
      setBundle(null);
    }
  }, [isTeacherAuthenticated, loadCourseList]);

  useEffect(() => {
    if (isTeacherAuthenticated && selectedCourseId) {
      void loadCourseBundle(selectedCourseId);
    }
  }, [isTeacherAuthenticated, selectedCourseId, loadCourseBundle]);

  const handleUpdateCourse = async (
    patch: Partial<CourseRecord>,
    auditCategory: 'syllabus' | 'policy' | 'report',
    auditSummary: string
  ) => {
    if (!bundle) return;
    const headers = await getTeacherAuthHeaders();
    const res = await fetch(`/api/academic/courses/${bundle.course.id}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ patch, auditCategory, auditSummary }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Could not update course.');
    }
    await loadCourseBundle(bundle.course.id);
    await loadCourseList();
  };

  const handleDemoProfessorLaunch = async () => {
    setAuthBusy(true);
    try {
      await signInDemoProfessor({ oneClickDemo: true });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDemoCredLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      await signInDemoProfessor({ email: profEmail, password: profPassword });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLaunchCourseLiveQuiz = async () => {
    setLiveQuizBusy(true);
    try {
      const session = await launchInteractiveDemo();
      if (session && bundle) {
        const headers = await getTeacherAuthHeaders();
        await fetch(`/api/academic/courses/${bundle.course.id}/live-sessions`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: session.id }),
        });
      }
      navigate('/live-studio');
    } finally {
      setLiveQuizBusy(false);
    }
  };

  // Sync sidebar clicks cleanly with course tabs
  const handleSidebarSelect = (section: SidebarSection) => {
    setSidebar(section);
    if (section === 'students') setCourseTab('students');
    else if (section === 'assessments') setCourseTab('assessments');
    else if (section === 'live_quizzes') setCourseTab('live_quizzes');
    else if (section === 'outcomes') setCourseTab('outcomes');
    else if (section === 'reports') setCourseTab('reports');
    else if (section === 'courses') setCourseTab('overview');
  };

  // Course workspace navigation (sidebar = course sections; no duplicate tab row).
  const openCourseTab = (tab: CourseWorkspaceTab) => {
    setSidebar(tab === 'overview' ? 'courses' : (tab as SidebarSection));
    setCourseTab(tab);
  };

  // =========================================================================
  // UNAUTHENTICATED PROFESSOR SIGN-IN GATE
  // =========================================================================
  if (!authReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-page">
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="size-4 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden />
          {t('Initializing Professor Workspace…')}
        </div>
      </div>
    );
  }

  if (!isTeacherAuthenticated) {
    return (
      <AuthLayout
        audience={t('Professor Portal')}
        aside={
          <>
            <Badge tone="attained" className="bg-white/10 text-teal-200 ring-white/15">
              {t('Reference Course Included')}
            </Badge>
            <h2 className="mt-4 text-xl font-semibold tracking-tight text-white">{t('MGT 440 — Entrepreneurship')}</h2>
            <p className="mt-1 text-sm text-indigo-200">
              Université La Sagesse · Faculty of Economics and Business Administration · Fall 2026
            </p>
            <ul className="mt-6 space-y-3 text-sm text-indigo-100">
              {[
                t('8 verbatim CLOs + 6 Common & 3 Management PLOs with exact p. 4 alignment matrix'),
                t('15-week semester schedule with 3 real syllabus inconsistencies transparently flagged'),
                t('24 synthetic students, Demo Test 1 & Test 2 (CLO2 reassessment +40 pp), and Illustrative Project Rubric'),
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-300" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <p className="mt-auto pt-8 text-sm text-indigo-200">
              {t('Are you a student?')}{' '}
              <Link to="/student" className="font-semibold text-teal-200 hover:underline">
                {t('Open Student Portal →')}
              </Link>
            </p>
          </>
        }
      >
        <h1 className="m-0 text-2xl font-semibold tracking-tight text-ink">{t('Professor Academic Workspace')}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          {t(
            'Manage persistent university courses, review AI-assisted syllabus extractions, align paper examinations to verbatim CLOs and PLOs, enter exercise-level grades, and generate evidence-backed Course Assessment Reports.',
          )}
        </p>

        {authError && (
          <div role="alert" className="mt-5 rounded-control border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
            {authError}
          </div>
        )}

        <div className="mt-6 space-y-2.5">
          <Button variant="primary" size="lg" className="w-full" disabled={authBusy} onClick={() => void handleDemoProfessorLaunch()}>
            <BookOpen aria-hidden />
            {authBusy ? t('Opening Workspace…') : t('Launch MGT 440 Demonstration Course (1-Click)')}
          </Button>
          <Button variant="outline" size="lg" className="w-full" disabled={authBusy} onClick={() => void signInWithGoogle()}>
            <GoogleMark />
            {t('Sign in with Institutional Google Account')}
          </Button>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <button type="button" onClick={() => setShowCredForm((v) => !v)} className="text-sm font-medium text-accent-text hover:underline">
            {showCredForm ? t('Hide') : t('Or sign in with Demonstration Professor credentials')}
          </button>

          {showCredForm && (
            <form onSubmit={(e) => void handleDemoCredLogin(e)} className="mt-4 space-y-3">
              <label className="block space-y-1.5">
                <span className="text-[13px] font-medium text-ink">{t('Professor email')}</span>
                <Input type="email" required value={profEmail} onChange={(e) => setProfEmail(e.target.value)} autoComplete="username" />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-medium text-ink">{t('Password')}</span>
                <Input type="password" required value={profPassword} onChange={(e) => setProfPassword(e.target.value)} autoComplete="current-password" />
              </label>
              <Button type="submit" variant="primary" disabled={authBusy}>
                {t('Sign In')}
              </Button>
            </form>
          )}
        </div>
      </AuthLayout>
    );
  }

  // =========================================================================
  // AUTHENTICATED PROFESSOR WORKSPACE SHELL
  // =========================================================================
  const activeCourse = bundle?.course ?? null;
  const analytics = bundle?.analytics ?? null;
  const activeSyllabusVer = activeCourse?.syllabusVersions.find(
    (v) => v.version === activeCourse.activeSyllabusVersion
  );
  const unresolvedInconsistencies =
    activeSyllabusVer?.inconsistencies.filter((i) => !i.resolved).length ?? 0;
  const selectedSummary = courses.find((c) => c.id === selectedCourseId) ?? null;
  const inCourse = sidebar !== 'settings' && sidebar !== 'overview';

  const courseNav: Array<[CourseWorkspaceTab, string, React.ReactNode]> = [
    ['overview', t('Course Overview'), <LayoutDashboard key="i" />],
    ['syllabus', t('Syllabus'), <FileText key="i" />],
    ['students', t('Students'), <Users key="i" />],
    ['progress', t('Teaching Progress'), <CalendarRange key="i" />],
    ['assessments', t('Assessments'), <ClipboardList key="i" />],
    ['outcomes', t('Learning Outcomes'), <Target key="i" />],
    ['reports', t('Reports'), <BarChart3 key="i" />],
    ['live_quizzes', t('Live Quizzes'), <Radio key="i" />],
  ];

  const nav: NavGroup[] = [
    {
      label: t('Workspace'),
      items: [
        {
          id: 'portfolio',
          label: t('All Courses'),
          icon: <LayoutGrid />,
          active: sidebar === 'overview',
          onSelect: () => handleSidebarSelect('overview'),
        },
        {
          id: 'live-studio',
          label: t('Live Quiz Studio'),
          icon: <Radio />,
          onSelect: () => navigate('/live-studio'),
        },
      ],
    },
    {
      label: selectedSummary ? selectedSummary.courseCode : t('Course'),
      items: courseNav.map(([id, label, icon]) => ({
        id,
        label,
        icon,
        active: inCourse && courseTab === id,
        disabled: !selectedCourseId,
        onSelect: () => openCourseTab(id),
        badge:
          id === 'syllabus' && unresolvedInconsistencies > 0 ? (
            <Badge tone="partial" size="sm">
              {unresolvedInconsistencies}
            </Badge>
          ) : id === 'outcomes' && (selectedSummary?.closBelowTargetCount ?? 0) > 0 ? (
            <Badge tone="gap" size="sm">
              {selectedSummary?.closBelowTargetCount}
            </Badge>
          ) : undefined,
      })),
    },
    {
      label: t('Account'),
      items: [
        {
          id: 'settings',
          label: t('Settings & Brand Kit'),
          icon: <Settings />,
          active: sidebar === 'settings',
          onSelect: () => handleSidebarSelect('settings'),
        },
      ],
    },
  ];

  const courseSwitcher = (
    <div className="flex items-center gap-2">
      <MenuRoot>
        <MenuTrigger
          render={
            <button
              type="button"
              className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-control border border-line bg-surface px-2.5 text-left transition-colors hover:bg-hover"
            />
          }
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-brand-ink text-[10px] font-bold text-white">
            {(selectedSummary?.courseCode ?? '—').replace(/\s+/g, '').slice(0, 3)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-ink">{selectedSummary?.courseCode ?? t('No course')}</span>
            <span className="block truncate text-[11px] text-faint">{selectedSummary?.academicTerm ?? t('Select a course')}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-faint" aria-hidden />
        </MenuTrigger>
        <MenuContent className="w-64" aria-label={t('Active Course')}>
          <MenuGroup>
            <MenuGroupLabel>{t('Active Course')}</MenuGroupLabel>
            <MenuRadioGroup
              value={selectedCourseId}
              onValueChange={(v) => {
                setSelectedCourseId(String(v));
                if (sidebar === 'settings' || sidebar === 'overview') setSidebar('courses');
              }}
            >
              {courses.map((c) => (
                <MenuRadioItem key={c.id} value={c.id}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{c.courseCode}</span>
                    <span className="block truncate text-xs text-faint">
                      {c.courseTitle} · {c.academicTerm}
                    </span>
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
        </MenuContent>
      </MenuRoot>
      <Tooltip label={t('Create New Course')}>
        <Button variant="outline" size="icon" aria-label={t('Create New Course')} onClick={() => setShowCreateModal(true)} className="h-11 w-11">
          <Plus aria-hidden />
        </Button>
      </Tooltip>
    </div>
  );

  const topbarLeft =
    inCourse && activeCourse ? (
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <span className="hidden truncate font-semibold text-ink sm:inline">{activeCourse.courseCode}</span>
        <span className="hidden text-faint sm:inline" aria-hidden>
          /
        </span>
        <span className="truncate text-muted">{courseNav.find(([id]) => id === courseTab)?.[1]}</span>
        <span className="ml-1 hidden md:inline-flex">
          <Badge tone="neutral">
            <CalendarDays aria-hidden />
            {t('Week {n} of {total}', { n: activeCourse.currentWeek, total: activeCourse.totalWeeks })}
          </Badge>
        </span>
      </div>
    ) : (
      <span className="truncate text-sm font-semibold text-ink">
        {sidebar === 'settings' ? t('Settings & Brand Kit') : t('All Courses')}
      </span>
    );

  const topbarRight = inCourse && activeCourse && (
    <Tooltip label={t('Refresh')} side="bottom">
      <Button variant="ghost" size="icon" aria-label={t('Refresh')} onClick={() => void loadCourseBundle(activeCourse.id)} className="text-muted">
        <RefreshCw aria-hidden className={loadingBundle ? 'animate-spin' : undefined} />
      </Button>
    </Tooltip>
  );

  return (
    <>
      <AppShell
        portalLabel={t('Professor')}
        nav={nav}
        sidebarTop={courseSwitcher}
        sidebarFooter={
          <SidebarUser
            name={teacherDisplayName}
            subtitle={isDemoTeacher ? t('Demonstration Professor Mode') : t('Authenticated Professor')}
            onSignOut={() => void signOutAll()}
          />
        }
        topbarLeft={topbarLeft}
        topbarRight={topbarRight}
      >
        {loadError && (
          <div role="alert" className="no-print mb-6 flex items-start gap-2.5 rounded-card border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {loadError}
          </div>
        )}

        {/* SETTINGS & BRAND KIT */}
        {sidebar === 'settings' && (
          <div className="space-y-8">
            <PageHeader
              eyebrow={t('Account')}
              title={t('Workspace Settings & ConceptLens Brand Kit')}
              description={t('Manage display preferences, language, and download vector ConceptLens logo assets.')}
            />
            <div className="grid gap-5 md:grid-cols-2">
              <SectionCard title={t('Appearance & Interface Language')}>
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="m-0 text-sm font-medium text-ink">{t('Theme')}</p>
                      <p className="m-0 text-xs text-muted">{t('Light or dark interface for both portals.')}</p>
                    </div>
                    <Tabs
                      variant="segmented"
                      size="sm"
                      label={t('Theme')}
                      value={theme}
                      onChange={(v) => {
                        if (v !== theme) toggleTheme();
                      }}
                      items={[
                        { value: 'light', label: t('Light'), icon: <Sun /> },
                        { value: 'dark', label: t('Dark'), icon: <Moon /> },
                      ]}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="m-0 text-sm font-medium text-ink">{t('Language')}</p>
                      <p className="m-0 text-xs text-muted">{t('Interface language. Course content stays as written.')}</p>
                    </div>
                    <Tabs
                      variant="segmented"
                      size="sm"
                      label={t('Language')}
                      value={locale}
                      onChange={(v) => setLocale(v as AppLocale)}
                      items={[
                        { value: 'en', label: 'EN' },
                        { value: 'fr', label: 'FR' },
                        { value: 'ar', label: 'AR' },
                      ]}
                    />
                  </div>
                </div>
              </SectionCard>

              <SectionCard title={t('Institutional LMS Coexistence & Privacy')}>
                <p className="m-0 text-sm leading-6 text-muted">
                  {t(
                    'ConceptLens operates alongside institutional LMS platforms (such as Moodle) via clean Excel/CSV import/export and an SSO-ready student identity provider abstraction. Draft grades, private examinations, and peer performance are strictly isolated from students.',
                  )}
                </p>
              </SectionCard>
            </div>

            <BrandAssetsPanel />
          </div>
        )}

        {/* PROFESSOR PORTFOLIO OVERVIEW (across courses) */}
        {sidebar === 'overview' && (
          <div className="space-y-8">
            <PageHeader
              eyebrow={teacherDisplayName}
              title={t('Professor Overview')}
              description={t('Active semester courses, learning outcome progress, and quick academic actions.')}
              actions={
                <Button variant="primary" onClick={() => setShowCreateModal(true)}>
                  <Plus aria-hidden />
                  {t('Create New Course')}
                </Button>
              }
            />

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label={t('Active courses')} value={courses.length} icon={<BookOpen />} tone="accent" />
              <StatCard
                label={t('Active Students')}
                value={courses.reduce((sum, c) => sum + c.activeStudentCount, 0)}
                icon={<Users />}
              />
              <StatCard
                label={t('CLOs below target')}
                value={courses.reduce((sum, c) => sum + c.closBelowTargetCount, 0)}
                icon={<Target />}
                tone="gap"
              />
              <StatCard
                label={t('Open syllabus flags')}
                value={courses.reduce((sum, c) => sum + c.openInconsistenciesCount, 0)}
                icon={<AlertTriangle />}
                tone="partial"
              />
            </div>

            {loadingCourses && courses.length === 0 ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-52 animate-pulse rounded-card border border-line bg-surface" />
                ))}
              </div>
            ) : courses.length === 0 ? (
              <EmptyState
                icon={<BookOpen />}
                title={t('No courses yet')}
                description={t('Import a syllabus to reconstruct CLOs, PLOs, the alignment matrix and the 15-week schedule.')}
                action={
                  <Button variant="primary" onClick={() => setShowCreateModal(true)}>
                    <Plus aria-hidden />
                    {t('Create New Course')}
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {courses.map((c) => (
                  <CourseCard
                    key={c.id}
                    course={c}
                    onOpen={() => {
                      setSelectedCourseId(c.id);
                      setSidebar('courses');
                      setCourseTab('overview');
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* COURSE WORKSPACE */}
        {inCourse && (
          <>
            {loadingCourses || loadingBundle || !bundle || !activeCourse || !analytics ? (
              loadingCourses || loadingBundle ? (
                <div className="space-y-6" aria-busy="true">
                  <div className="h-20 w-2/3 animate-pulse rounded-card bg-subtle" />
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="h-28 animate-pulse rounded-card border border-line bg-surface" />
                    ))}
                  </div>
                  <p className="text-center text-sm text-muted">{t('Loading course workspace…')}</p>
                </div>
              ) : (
                <EmptyState
                  icon={<BookOpen />}
                  title={t('No course selected. Create your first course to get started.')}
                  action={
                    <Button variant="primary" onClick={() => setShowCreateModal(true)}>
                      <Plus aria-hidden />
                      {t('Create New Course')}
                    </Button>
                  }
                />
              )
            ) : (
              <div className="space-y-8">
                {/* Course header */}
                <PageHeader
                  className="no-print"
                  eyebrow={`${activeCourse.institutionName} · ${activeCourse.faculty}`}
                  title={
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-faint">{activeCourse.courseCode}</span>
                      <span>{activeCourse.courseTitle}</span>
                    </span>
                  }
                  meta={
                    <>
                      <Badge tone="neutral">{activeCourse.academicTerm}</Badge>
                      <Badge tone="neutral">{activeCourse.section}</Badge>
                      <Badge tone="accent">
                        {t('Week {n} of {total}', { n: activeCourse.currentWeek, total: activeCourse.totalWeeks })}
                      </Badge>
                      {activeCourse.isDemonstrationCourse && (
                        <Badge tone="partial">{t('Official MGT 440 Syllabus + Synthetic Demo Marks')}</Badge>
                      )}
                    </>
                  }
                  actions={
                    courseTab !== 'reports' && (
                      <>
                        <Button variant="outline" onClick={() => void loadCourseBundle(activeCourse.id)}>
                          <RefreshCw aria-hidden /> {t('Refresh')}
                        </Button>
                        <Button variant="primary" onClick={() => openCourseTab('reports')}>
                          <BarChart3 aria-hidden /> {t('Course Report')}
                        </Button>
                      </>
                    )
                  }
                />

                {courseTab === 'overview' && (
                  <CourseOverview
                    course={activeCourse}
                    analytics={analytics}
                    auditLogs={bundle.auditLogs}
                    unresolvedInconsistencies={unresolvedInconsistencies}
                    onOpenTab={openCourseTab}
                  />
                )}

                {courseTab === 'syllabus' && <SyllabusTab course={activeCourse} onUpdateCourse={handleUpdateCourse} />}

                {courseTab === 'students' && (
                  <StudentsTab
                    course={activeCourse}
                    enrolments={bundle.enrolments}
                    students={bundle.students}
                    analytics={analytics}
                    getAuthHeaders={getTeacherAuthHeaders}
                    onRefresh={() => loadCourseBundle(activeCourse.id)}
                  />
                )}

                {courseTab === 'progress' && (
                  <TeachingProgressTab
                    course={activeCourse}
                    assessments={bundle.assessments}
                    analytics={analytics}
                    onUpdateCourse={handleUpdateCourse}
                  />
                )}

                {courseTab === 'assessments' && (
                  <AssessmentsTab
                    course={activeCourse}
                    assessments={bundle.assessments}
                    enrolments={bundle.enrolments}
                    students={bundle.students}
                    grades={bundle.grades}
                    rubrics={bundle.rubrics}
                    rubricEvaluations={bundle.rubricEvaluations}
                    gradeImports={bundle.gradeImports}
                    getAuthHeaders={getTeacherAuthHeaders}
                    onRefresh={() => loadCourseBundle(activeCourse.id)}
                  />
                )}

                {courseTab === 'live_quizzes' && (
                  <div className="space-y-6">
                    <Callout tone="formative" icon={<Radio />} title={t('Formative Classroom Diagnostics (Strictly Separated from Official Grades)')}>
                      {t(
                        'Live diagnostic quizzes check real-time conceptual understanding during lectures via 6-character join codes and QR projection. By policy default, formative quiz responses never alter summative paper examination CLO attainment calculations.',
                      )}
                    </Callout>

                    <div className="grid gap-5 lg:grid-cols-5">
                      <SectionCard className="lg:col-span-2" title={t('Open Live Diagnostic Quiz Studio')}>
                        <p className="m-0 text-sm leading-6 text-muted">
                          {t(
                            'Create custom diagnostic questions, generate classroom join codes, project live misconception telemetry, and guide students through instant peer discussion.',
                          )}
                        </p>
                        <div className="mt-5 flex flex-wrap gap-2">
                          <Button variant="primary" onClick={() => navigate('/live-studio')}>
                            {t('Open Live Quiz Studio')} <ArrowRight aria-hidden />
                          </Button>
                          <Button variant="outline" disabled={liveQuizBusy} onClick={() => void handleLaunchCourseLiveQuiz()}>
                            {liveQuizBusy ? t('Launching…') : t('Launch & Link Demo Quiz to Course')}
                          </Button>
                        </div>
                      </SectionCard>

                      <SectionCard
                        className="lg:col-span-3"
                        title={t('Linked Live Sessions for {code}', { code: activeCourse.courseCode })}
                        padded={activeCourse.linkedLiveSessionIds.length === 0}
                      >
                        {activeCourse.linkedLiveSessionIds.length === 0 ? (
                          <p className="m-0 text-sm text-muted">
                            {t(
                              'No live diagnostic sessions have been linked to this course yet. Launch a demo session or open the Live Quiz Studio to run an in-class concept check.',
                            )}
                          </p>
                        ) : (
                          <ul className="m-0 list-none divide-y divide-line p-0">
                            {activeCourse.linkedLiveSessionIds.map((sid) => (
                              <li key={sid} className="flex items-center justify-between gap-3 px-5 py-3">
                                <span className="flex items-center gap-2.5">
                                  <span className="flex size-8 items-center justify-center rounded-[9px] bg-formative-soft text-formative">
                                    <Radio className="size-4" aria-hidden />
                                  </span>
                                  <span className="font-mono text-[13px] text-ink">
                                    {t('Session')} {sid}
                                  </span>
                                </span>
                                <Link to={`/present/${sid}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent-text hover:underline">
                                  {t('Projector View →')}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </SectionCard>
                    </div>
                  </div>
                )}

                {courseTab === 'outcomes' && (
                  <LearningOutcomesTab course={activeCourse} analytics={analytics} onUpdateCourse={handleUpdateCourse} />
                )}

                {courseTab === 'reports' && (
                  <ReportsTab
                    course={activeCourse}
                    assessments={bundle.assessments}
                    analytics={analytics}
                    getAuthHeaders={getTeacherAuthHeaders}
                    onUpdateCourse={handleUpdateCourse}
                  />
                )}
              </div>
            )}
          </>
        )}
      </AppShell>

      {showCreateModal && (
        <CourseCreatorModal
          onClose={() => setShowCreateModal(false)}
          getAuthHeaders={getTeacherAuthHeaders}
          onCreated={(created) => {
            setShowCreateModal(false);
            setSelectedCourseId(created.id);
            setSidebar('courses');
            setCourseTab('overview');
            void loadCourseList();
            void loadCourseBundle(created.id);
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Portfolio course card
// ---------------------------------------------------------------------------
function CourseCard({ course: c, onOpen }: { course: CourseListSummary; onOpen: () => void }) {
  const t = useT();
  const weekPct = (c.currentWeek / Math.max(1, c.totalWeeks)) * 100;
  return (
    <article className="group flex flex-col rounded-card border border-line bg-surface p-5 shadow-raise transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-float">
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-[7px] bg-brand-ink px-2 py-1 text-xs font-bold tracking-wide text-white">{c.courseCode}</span>
        {c.isDemonstrationCourse && <Badge tone="partial">{t('Demo course')}</Badge>}
      </div>
      <h3 className="mt-3 mb-0 text-base leading-snug font-semibold text-ink">{c.courseTitle}</h3>
      <p className="mt-1 mb-0 text-[13px] text-faint">
        {c.institutionName} · {c.academicTerm} · {c.section}
      </p>

      <div className="mt-5 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-muted">{t('Semester progress')}</span>
          <span className="text-faint tabular-nums">{t('Week {n} of {total}', { n: c.currentWeek, total: c.totalWeeks })}</span>
        </div>
        <ProgressBar value={weekPct} label={t('Semester progress')} />
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4">
        {[
          [t('Students'), c.activeStudentCount],
          [t('CLOs'), c.cloCount],
          [t('Assessments'), c.assessmentsCount],
        ].map(([label, value]) => (
          <div key={String(label)}>
            <dt className="text-[11px] font-medium text-faint">{label}</dt>
            <dd className="m-0 text-lg font-semibold text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {(c.closBelowTargetCount > 0 || c.openInconsistenciesCount > 0) && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {c.closBelowTargetCount > 0 && (
            <Badge tone="gap">{t('{n} CLOs below target', { n: c.closBelowTargetCount })}</Badge>
          )}
          {c.openInconsistenciesCount > 0 && (
            <Badge tone="partial">{t('{n} syllabus flags', { n: c.openInconsistenciesCount })}</Badge>
          )}
        </div>
      )}

      <Button variant="outline" className="mt-5 w-full justify-between" onClick={onOpen}>
        {t('Open Course Workspace')}
        <ArrowRight aria-hidden className="transition-transform duration-150 group-hover:translate-x-0.5" />
      </Button>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Course overview dashboard
// ---------------------------------------------------------------------------
function CourseOverview({
  course,
  analytics,
  auditLogs,
  unresolvedInconsistencies,
  onOpenTab,
}: {
  course: CourseRecord;
  analytics: CourseAnalyticsSnapshot;
  auditLogs: AuditLogEntry[];
  unresolvedInconsistencies: number;
  onOpenTab: (tab: CourseWorkspaceTab) => void;
}) {
  const t = useT();
  const withEvidence = analytics.cloSummaries.filter((c) => c.studentsWithValidEvidence > 0).length;
  const taughtNotAssessed = analytics.cloSummaries.filter((c) => c.statusCode === 'taught_not_assessed').length;
  const improved = analytics.cloSummaries.filter((c) => c.statusCode === 'improvement_observed').length;

  return (
    <div className="space-y-6">
      {course.isDemonstrationCourse && (
        <Callout tone="partial" icon={<AlertTriangle />} title={t('Official Reference Syllabus & Synthetic Demo Data')}>
          {t(
            'Course metadata, verbatim 8 CLOs, 6 Common + 3 Management PLOs, alignment matrix, and 15-week schedule come verbatim from the Université La Sagesse MGT 440 Fall 2026 syllabus PDF. The 24 enrolled students, Demo Test 1, Demo Test 2, and Final Project Rubric scores are clearly labeled synthetic data to demonstrate reassessment improvement (+40 pp on CLO2) and privacy controls.',
          )}
        </Callout>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t('Active Students')}
          value={analytics.activeEnrolledCount}
          icon={<Users />}
          tone="accent"
          hint={t('{n} withdrawn excluded from attainment', { n: analytics.withdrawnCount })}
        />
        <StatCard
          label={t('Teaching Coverage (Week {n})', { n: course.currentWeek })}
          value={`${analytics.completedChaptersByCurrentWeek} / ${analytics.scheduledChaptersByCurrentWeek}`}
          icon={<CalendarRange />}
          hint={t('{done} of {total} total chapters', { done: analytics.completedChaptersTotal, total: analytics.totalChapters })}
        >
          <ProgressBar
            value={analytics.completedChaptersTotal}
            max={Math.max(1, analytics.totalChapters)}
            tone="attained"
            label={t('Teaching coverage')}
          />
        </StatCard>
        <StatCard
          label={t('CLOs With Evidence')}
          value={`${withEvidence} / ${analytics.cloSummaries.length}`}
          icon={<Target />}
          tone="partial"
          hint={t('{n} taught — not yet assessed', { n: taughtNotAssessed })}
        />
        <StatCard
          label={t('Reassessment Progress')}
          value={improved}
          unit={t('CLO')}
          icon={<TrendingUp />}
          tone="attained"
          hint={t('Measurable cohort improvement observed')}
        />
      </div>

      <SemesterStrip course={course} onOpen={() => onOpenTab('progress')} />

      <div className="grid gap-6 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title={t('Learning Outcomes Snapshot')}
          description={t('Latest cohort attainment per CLO against the course target.')}
          actions={
            <Button variant="ghost" size="sm" onClick={() => onOpenTab('outcomes')} className="text-accent-text">
              {t('Full Outcome Dashboard →')}
            </Button>
          }
          padded={false}
        >
          <ul className="m-0 list-none divide-y divide-line p-0">
            {analytics.cloSummaries.map((c) => {
              const pct = c.latestCohortAttainmentPercent;
              const tone = cloStatusTone(c.statusCode);
              return (
                <li key={c.cloId} className="grid grid-cols-[64px_1fr] items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:grid-cols-[64px_1fr_180px_auto]">
                  <span className="text-[13px] font-semibold text-accent-text">{c.cloCode}</span>
                  <span className="min-w-0 truncate text-sm text-ink" title={c.officialWording}>
                    {c.shortDescription}
                  </span>
                  <div className="col-span-2 flex items-center gap-3 sm:col-span-1">
                    <ProgressBar
                      value={pct ?? 0}
                      threshold={c.cohortTargetPercent ?? undefined}
                      tone={tone === 'gap' ? 'gap' : tone === 'attained' ? 'attained' : 'partial'}
                      label={`${c.cloCode} ${t('attainment')}`}
                    />
                    <span className="w-10 shrink-0 text-right text-sm font-semibold text-ink tabular-nums">
                      {pct !== null ? `${Math.round(pct)}%` : '—'}
                    </span>
                  </div>
                  <span className="col-span-2 sm:col-span-1">
                    <Badge tone={tone}>{c.statusLabel}</Badge>
                  </span>
                </li>
              );
            })}
          </ul>
        </SectionCard>

        <div className="space-y-6">
          {unresolvedInconsistencies > 0 && (
            <Callout
              tone="partial"
              icon={<AlertTriangle />}
              title={t('{n} Syllabus Inconsistencies Flagged', { n: unresolvedInconsistencies })}
              action={
                <Button variant="outline" size="sm" onClick={() => onOpenTab('syllabus')}>
                  {t('Review Syllabus Warnings →')}
                </Button>
              }
            >
              {t('ConceptLens never silently guesses ambiguous weights or schedule dates. Review and confirm them in the Syllabus tab.')}
            </Callout>
          )}

          <SectionCard title={t('Quick Academic Actions')} padded={false}>
            <div className="flex flex-col p-2">
              {(
                [
                  ['assessments', t('Upload Exam / Enter Exercise Grades'), <ClipboardList key="i" />],
                  ['students', t('Import Student Roster (.xlsx / .csv)'), <Users key="i" />],
                  ['live_quizzes', t('Run Live Formative Diagnostic Quiz'), <Radio key="i" />],
                  ['reports', t('Generate Visual Course Report'), <BarChart3 key="i" />],
                ] as Array<[CourseWorkspaceTab, string, React.ReactNode]>
              ).map(([tab, label, icon]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onOpenTab(tab)}
                  className="group flex items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-hover [&_svg]:size-4"
                >
                  <span className="flex size-8 items-center justify-center rounded-[9px] bg-subtle text-muted group-hover:bg-accent-soft group-hover:text-accent-text">
                    {icon}
                  </span>
                  <span className="flex-1">{label}</span>
                  <ArrowRight className="text-faint transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
                </button>
              ))}
            </div>
          </SectionCard>

          <SectionCard title={t('Recent Course Audit Log')}>
            {auditLogs.length === 0 ? (
              <p className="m-0 text-sm text-muted">{t('No activity recorded yet.')}</p>
            ) : (
              <ol className="relative m-0 list-none space-y-4 p-0 before:absolute before:top-1 before:bottom-1 before:left-[5px] before:w-px before:bg-line">
                {auditLogs.slice(0, 5).map((log) => (
                  <li key={log.id} className="relative pl-6">
                    <span aria-hidden className="absolute top-1.5 left-0 size-[11px] rounded-full border-2 border-surface bg-accent" />
                    <p className="m-0 text-[13px] leading-5 font-medium text-ink">{log.summary}</p>
                    <p className="m-0 text-xs text-faint">
                      {log.actorName} · {new Date(log.timestamp).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

/** Compact 15-week strip (Kanban timeline-view pattern) linking to Teaching Progress. */
function SemesterStrip({ course, onOpen }: { course: CourseRecord; onOpen: () => void }) {
  const t = useT();
  const weeks = Array.from({ length: course.totalWeeks }, (_, i) => i + 1);
  const chapters = course.chapters ?? [];
  return (
    <SectionCard
      title={t('Semester timeline')}
      description={t('Chapters by week, with the current teaching week highlighted.')}
      actions={
        <Button variant="ghost" size="sm" onClick={onOpen} className="text-accent-text">
          {t('Teaching Progress')} <ArrowRight aria-hidden />
        </Button>
      }
    >
      <DataFrame className="border-0">
        <div className="min-w-[720px]">
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${course.totalWeeks}, minmax(0, 1fr))` }}>
            {weeks.map((w) => (
              <div
                key={w}
                className={cn(
                  'rounded-[6px] py-1 text-center text-[11px] font-medium tabular-nums',
                  w === course.currentWeek ? 'bg-accent text-accent-fg' : w < course.currentWeek ? 'bg-subtle text-muted' : 'text-faint',
                )}
              >
                {t('W{n}', { n: w })}
              </div>
            ))}
          </div>
          <div className="mt-2 space-y-1">
            {chapters.slice(0, 8).map((ch) => (
              <div key={ch.id} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${course.totalWeeks}, minmax(0, 1fr))` }}>
                <div
                  title={`${ch.chapterNumber} — ${ch.title}`}
                  className={cn(
                    'truncate rounded-[6px] px-2 py-1 text-[11px] font-medium',
                    ch.status === 'completed'
                      ? 'bg-attained-soft text-attained'
                      : ch.startWeek <= course.currentWeek
                        ? 'bg-accent-soft text-accent-text'
                        : 'bg-subtle text-muted',
                  )}
                  style={{ gridColumn: `${Math.max(1, ch.startWeek)} / ${Math.min(course.totalWeeks, ch.endWeek) + 1}` }}
                >
                  {ch.chapterNumber} · {ch.title}
                </div>
              </div>
            ))}
          </div>
        </div>
      </DataFrame>
    </SectionCard>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.1Z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9l3.7-2.8Z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z" />
    </svg>
  );
}
