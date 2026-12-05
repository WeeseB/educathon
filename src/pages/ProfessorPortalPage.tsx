import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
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
import { BrandLogo } from '../components/BrandLogo';
import { TopNav } from '../components/TopNav';
import { AssessmentsTab } from '../components/academic/AssessmentsTab';
import { ExerciseBankTab } from '../components/academic/ExerciseBankTab';
import { BrandAssetsPanel } from '../components/academic/BrandAssetsPanel';
import { CourseCreatorModal } from '../components/academic/CourseCreatorModal';
import { LearningOutcomesTab } from '../components/academic/LearningOutcomesTab';
import { ReportsTab } from '../components/academic/ReportsTab';
import { StudentsTab } from '../components/academic/StudentsTab';
import { SyllabusTab } from '../components/academic/SyllabusTab';
import { TeachingProgressTab } from '../components/academic/TeachingProgressTab';
import { StaffPasswordChangeCard, StaffSignInCard } from '../components/auth/StaffAuthCards';
import { useApp, type AppLocale } from '../context/AppContext';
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
  | 'bank'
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
    staffIdentity,
    isStaffAuthenticated,
    isTeacherAuthenticated,
    teacherDisplayName,
    authReady,
    signOutAll,
    getTeacherAuthHeaders,
    theme,
    toggleTheme,
    locale,
    setLocale,
  } = useApp();

  const [sidebar, setSidebar] = useState<SidebarSection>('courses');
  const [courseTab, setCourseTab] = useState<CourseWorkspaceTab>('overview');
  const [courses, setCourses] = useState<CourseListSummary[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [bundle, setBundle] = useState<FullCourseBundle | null>(null);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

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

  // =========================================================================
  // UNAUTHENTICATED PROFESSOR SIGN-IN GATE
  // =========================================================================
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <TopNav />
        <div className="mx-auto max-w-md px-6 py-24 text-center text-sm text-slate-500">
          Initializing Professor Workspace…
        </div>
      </div>
    );
  }

  if (!isStaffAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <TopNav />
        <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-5 items-start">
            <div className="lg:col-span-3">
              <StaffSignInCard
                heading="Professor Academic Workspace"
                description="Sign in with the institutional email and password issued by your university or school IT department to manage syllabi, examination alignments, grades, and Course Assessment Reports."
              />
            </div>

            <div className="lg:col-span-2 flex flex-col justify-between rounded-2xl border border-indigo-200 bg-indigo-950 p-6 text-white">
              <div>
                <span className="inline-block rounded-md bg-teal-500/20 px-2.5 py-1 text-[11px] font-semibold text-teal-300">
                  Course Workflow
                </span>
                <h2 className="mt-3 text-lg font-bold">Built for Real Academic Courses</h2>
                <p className="mt-1 text-xs text-indigo-200">
                  Set up your course workspace in minutes and track student outcome mastery all semester.
                </p>
                <ul className="mt-4 space-y-2 text-xs text-indigo-100">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                    Import PDF or DOCX syllabi with verbatim CLO, PLO, and weekly schedule extraction
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                    Import student rosters via Excel or CSV and align paper exams to course outcomes
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                    Track reassessment gains, run live diagnostic quizzes, and export Course Reports
                  </li>
                </ul>
              </div>
              <div className="mt-6 border-t border-indigo-800 pt-4 text-xs text-indigo-200">
                Are you a student?{' '}
                <Link to="/student" className="font-semibold text-teal-300 hover:underline">
                  Open Student Portal →
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (staffIdentity?.mustChangePassword) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <TopNav />
        <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <StaffPasswordChangeCard />
        </main>
      </div>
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="no-print">
        <TopNav />
      </div>

      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Left Navigation Sidebar */}
        <aside className="no-print w-full shrink-0 border-b border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:min-h-[calc(100vh-4rem)] lg:w-64 lg:border-b-0 lg:border-r">
          {/* Course Switcher */}
          <div className="mb-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Active Course
              </span>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-950 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600"
              >
                <Plus className="h-3 w-3" /> New
              </button>
            </div>
            <select
              value={selectedCourseId}
              onChange={(e) => {
                setSelectedCourseId(e.target.value);
                if (sidebar === 'settings') setSidebar('courses');
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.courseCode} · {c.academicTerm}
                </option>
              ))}
            </select>
          </div>

          <nav className="space-y-1">
            {(
              [
                ['overview', 'Overview', LayoutDashboard],
                ['courses', 'My Courses', BookOpen],
                ['students', 'Students', Users],
                ['assessments', 'Assessments', ClipboardList],
                ['live_quizzes', 'Live Quizzes', Radio],
                ['outcomes', 'Learning Outcomes', Target],
                ['reports', 'Reports', BarChart3],
                ['settings', 'Settings & Brand Kit', Settings],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = sidebar === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSidebarSelect(id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-teal-600 dark:text-teal-400' : ''}`} />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Professor Identity Footer */}
          <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
              {teacherDisplayName}
            </div>
            <div className="truncate text-[11px] text-slate-500">
              {staffIdentity?.institutionName || 'Authenticated Professor'}
            </div>
            <button
              type="button"
              onClick={() => void signOutAll()}
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-rose-600 dark:text-slate-400"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </aside>

        {/* Main Workspace Canvas */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {loadError && (
            <div className="no-print mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {loadError}
            </div>
          )}

          {/* SETTINGS & BRAND KIT */}
          {sidebar === 'settings' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Workspace Settings & ConceptLens Brand Kit
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Manage display preferences, language, and download vector ConceptLens logo assets.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Appearance & Interface Language
                  </h2>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700"
                    >
                      {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                      Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
                    </button>

                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700">
                      <Globe className="h-3.5 w-3.5 text-slate-500" />
                      {(['en', 'fr', 'ar'] as AppLocale[]).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => setLocale(loc)}
                          className={`rounded px-2 py-0.5 font-semibold uppercase ${
                            locale === loc
                              ? 'bg-indigo-950 text-white dark:bg-indigo-600'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Institutional LMS Coexistence & Privacy
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    ConceptLens operates alongside institutional LMS platforms (such as Moodle) via clean
                    Excel/CSV import/export and an SSO-ready student identity provider abstraction. Draft
                    grades, private examinations, and peer performance are strictly isolated from students.
                  </p>
                </div>
              </div>

              <BrandAssetsPanel />
            </div>
          )}

          {/* PROFESSOR PORTFOLIO OVERVIEW (across courses) */}
          {sidebar === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                    Professor Overview
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Active semester courses, learning outcome progress, and quick academic actions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600"
                >
                  <Plus className="h-4 w-4" />
                  Create New Course
                </button>
              </div>

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {courses.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-indigo-950 px-2 py-0.5 text-xs font-bold text-white dark:bg-indigo-600">
                          {c.courseCode}
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-base font-bold text-slate-900 dark:text-white">
                        {c.courseTitle}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {c.institutionName} · {c.academicTerm} · {c.section}
                      </p>
                      <div className="mt-4 flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                        <span>{c.activeStudentCount} active students</span>
                        <span>{c.cloCount} CLOs</span>
                        <span>
                          Wk {c.currentWeek}/{c.totalWeeks}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(c.id);
                        setSidebar('courses');
                        setCourseTab('overview');
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-300"
                    >
                      Open Course Workspace <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* COURSE WORKSPACE (with 8 Course Tabs) */}
          {sidebar !== 'settings' && sidebar !== 'overview' && (
            <>
              {loadingCourses || loadingBundle || !bundle || !activeCourse || !analytics ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  {loadingCourses || loadingBundle ? (
                    'Loading course workspace…'
                  ) : (
                    <div className="space-y-4">
                      <p>No course selected yet. Create your first course to get started.</p>
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600"
                      >
                        <Plus className="h-4 w-4" />
                        Create Your First Course
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Course Workspace Header */}
                  <div className="no-print flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-950 px-2.5 py-0.5 text-xs font-bold text-white dark:bg-indigo-600">
                          {activeCourse.courseCode}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          {activeCourse.academicTerm} · {activeCourse.section} · Week{' '}
                          {activeCourse.currentWeek} of {activeCourse.totalWeeks}
                        </span>
                      </div>
                      <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {activeCourse.courseTitle}
                      </h1>
                      <p className="text-xs text-slate-500">
                        {activeCourse.institutionName} · {activeCourse.faculty} · {activeCourse.programme}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadCourseBundle(activeCourse.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Refresh
                      </button>
                      <button
                        type="button"
                        onClick={() => setCourseTab('reports')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-600"
                      >
                        <BarChart3 className="h-3.5 w-3.5" /> Course Report
                      </button>
                    </div>
                  </div>

                  {/* 8 Course Workspace Tabs */}
                  <div className="no-print flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
                    {(
                      [
                        ['overview', 'Overview', LayoutDashboard],
                        ['syllabus', 'Syllabus', FileText],
                        ['students', 'Students', Users],
                        ['progress', 'Teaching Progress', Calendar],
                        ['assessments', 'Assessments', ClipboardList],
                        ['bank', 'Exercise Bank', BookOpen],
                        ['live_quizzes', 'Live Quizzes', Radio],
                        ['outcomes', 'Learning Outcomes', Target],
                        ['reports', 'Reports', BarChart3],
                      ] as const
                    ).map(([id, label, Icon]) => {
                      const active = courseTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setCourseTab(id)}
                          className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
                            active
                              ? 'border-teal-600 text-indigo-950 dark:border-teal-400 dark:text-white'
                              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {/* TAB 1: COURSE OVERVIEW */}
                  {courseTab === 'overview' && (
                    <div className="space-y-6">

                      {/* KPI Pulse Strip */}
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="text-xs font-medium text-slate-500">Active Students</div>
                          <div className="mt-1 text-2xl font-bold tabular-nums">
                            {analytics.activeEnrolledCount}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {analytics.withdrawnCount} withdrawn excluded from attainment
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="text-xs font-medium text-slate-500">
                            Teaching Coverage (Week {activeCourse.currentWeek})
                          </div>
                          <div className="mt-1 text-2xl font-bold tabular-nums">
                            {analytics.completedChaptersByCurrentWeek} /{' '}
                            {analytics.scheduledChaptersByCurrentWeek}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {analytics.completedChaptersTotal} of {analytics.totalChapters} total chapters
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="text-xs font-medium text-slate-500">CLOs With Evidence</div>
                          <div className="mt-1 text-2xl font-bold tabular-nums">
                            {
                              analytics.cloSummaries.filter((c) => c.studentsWithValidEvidence > 0)
                                .length
                            }{' '}
                            / {analytics.cloSummaries.length}
                          </div>
                          <div className="mt-0.5 text-xs text-amber-700 dark:text-amber-300">
                            {
                              analytics.cloSummaries.filter(
                                (c) => c.statusCode === 'taught_not_assessed'
                              ).length
                            }{' '}
                            taught — not yet assessed
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="text-xs font-medium text-slate-500">
                            Reassessment Progress
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-teal-700 dark:text-teal-300">
                            <TrendingUp className="h-5 w-5" />
                            {
                              analytics.cloSummaries.filter(
                                (c) => c.statusCode === 'improvement_observed'
                              ).length
                            }{' '}
                            CLO
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            Measurable cohort improvement observed
                          </div>
                        </div>
                      </div>

                      {/* Flagged Syllabus Inconsistencies + Quick Actions */}
                      <div className="grid gap-6 lg:grid-cols-3">
                        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                              Learning Outcomes Snapshot
                            </h2>
                            <button
                              type="button"
                              onClick={() => setCourseTab('outcomes')}
                              className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300"
                            >
                              Full Outcome Dashboard →
                            </button>
                          </div>
                          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                            {analytics.cloSummaries.map((c) => (
                              <div
                                key={c.cloId}
                                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <span className="font-bold text-indigo-950 dark:text-indigo-300">
                                    {c.cloCode}
                                  </span>
                                  <span className="ml-2 text-slate-700 dark:text-slate-300">
                                    {c.shortDescription}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="tabular-nums font-semibold">
                                    {c.latestCohortAttainmentPercent !== null
                                      ? `${Math.round(c.latestCohortAttainmentPercent)}%`
                                      : '—'}
                                  </span>
                                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    {c.statusLabel}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-4">
                          {unresolvedInconsistencies > 0 && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
                              <div className="flex items-center gap-2 text-xs font-bold text-amber-950 dark:text-amber-200">
                                <AlertTriangle className="h-4 w-4 text-amber-600" />
                                {unresolvedInconsistencies} Syllabus Inconsistencies Flagged
                              </div>
                              <p className="mt-1 text-xs text-amber-900/90 dark:text-amber-300">
                                ConceptLens never silently guesses ambiguous weights or schedule dates.
                                Review and confirm them in the Syllabus tab.
                              </p>
                              <button
                                type="button"
                                onClick={() => setCourseTab('syllabus')}
                                className="mt-2.5 text-xs font-semibold text-amber-950 underline dark:text-amber-200"
                              >
                                Review Syllabus Warnings →
                              </button>
                            </div>
                          )}

                          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                              Quick Academic Actions
                            </h3>
                            <div className="mt-3 space-y-2">
                              <button
                                type="button"
                                onClick={() => setCourseTab('assessments')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                <span>Upload Exam / Enter Exercise Grades</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setCourseTab('students')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                <span>Import Student Roster (.xlsx / .csv)</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setCourseTab('live_quizzes')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                <span>Run Live Formative Diagnostic Quiz</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setCourseTab('reports')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                <span>Generate Visual Course Report</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                            </div>
                          </div>

                          {/* Recent Audit Trail */}
                          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                              Recent Course Audit Log
                            </h3>
                            <ul className="mt-2.5 space-y-2 text-[11px] text-slate-600 dark:text-slate-400">
                              {bundle.auditLogs.slice(0, 5).map((log) => (
                                <li key={log.id} className="border-l-2 border-indigo-200 pl-2.5 dark:border-indigo-800">
                                  <div className="font-medium text-slate-800 dark:text-slate-200">
                                    {log.summary}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {log.actorName} · {new Date(log.timestamp).toLocaleString()}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: SYLLABUS */}
                  {courseTab === 'syllabus' && (
                    <SyllabusTab course={activeCourse} onUpdateCourse={handleUpdateCourse} />
                  )}

                  {/* TAB 3: STUDENTS */}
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

                  {/* TAB 4: TEACHING PROGRESS */}
                  {courseTab === 'progress' && (
                    <TeachingProgressTab
                      course={activeCourse}
                      assessments={bundle.assessments}
                      analytics={analytics}
                      onUpdateCourse={handleUpdateCourse}
                    />
                  )}

                  {/* TAB 5: ASSESSMENTS, EXAM ALIGNMENT, GRADEBOOK & RUBRICS */}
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

                  {/* TAB 6: LIVE DIAGNOSTIC QUIZZES (PRESERVED & COURSE-LINKED) */}
                  {courseTab === 'live_quizzes' && (
                    <div className="space-y-5">
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100">
                        <strong>Formative Classroom Diagnostics (Strictly Separated from Official Grades):</strong>{' '}
                        Live diagnostic quizzes check real-time conceptual understanding during lectures via
                        6-character join codes and QR projection. By policy default, formative quiz responses
                        never alter summative paper examination CLO attainment calculations.
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                            <Radio className="h-5 w-5" />
                          </div>
                          <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                            Open Live Diagnostic Quiz Studio
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            Create custom diagnostic questions, generate classroom join codes, project
                            live misconception telemetry, and guide students through instant peer discussion.
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => navigate('/live-studio')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-950 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600"
                            >
                              Open Live Quiz Studio <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Linked Live Sessions for {activeCourse.courseCode}
                          </h3>
                          {activeCourse.linkedLiveSessionIds.length === 0 ? (
                            <p className="mt-2 text-xs text-slate-500">
                              No live diagnostic sessions have been linked to {activeCourse.courseCode} yet.
                              Open the Live Quiz Studio to create and run an in-class concept check.
                            </p>
                          ) : (
                            <ul className="mt-3 space-y-2 text-xs">
                              {activeCourse.linkedLiveSessionIds.map((sid) => (
                                <li
                                  key={sid}
                                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
                                >
                                  <span className="font-mono text-slate-700 dark:text-slate-300">
                                    Session {sid}
                                  </span>
                                  <Link
                                    to={`/present/${sid}`}
                                    className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                                  >
                                    Projector View →
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {courseTab === 'bank' && (
                    <ExerciseBankTab
                      course={activeCourse}
                      getAuthHeaders={getTeacherAuthHeaders}
                      onRefresh={() => loadCourseBundle(activeCourse.id)}
                    />
                  )}

                  {/* TAB 7: LEARNING OUTCOMES */}
                  {courseTab === 'outcomes' && (
                    <LearningOutcomesTab
                      course={activeCourse}
                      analytics={analytics}
                      onUpdateCourse={handleUpdateCourse}
                    />
                  )}

                  {/* TAB 8: VISUAL COURSE ASSESSMENT REPORTS */}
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
        </main>
      </div>

      {showCreateModal && (
        <CourseCreatorModal
          defaultInstitutionName={staffIdentity?.institutionName}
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
    </div>
  );
}
