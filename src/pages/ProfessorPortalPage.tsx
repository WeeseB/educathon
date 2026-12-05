import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Link2,
  LogOut,
  Menu,
  Moon,
  Plus,
  Presentation,
  Radio,
  RefreshCw,
  Settings,
  Sun,
  Target,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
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
import { getInstitutionTerminology } from '../lib/institutionProfile';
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
import type { ClassroomSession } from '../types/domain';
import type { InstitutionType } from '../types/rbac';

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
  institutionType?: InstitutionType;
  gradeLevel?: string;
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
  gradeRevisions?: GradeRevisionRecord[];
  revisions?: GradeRevisionRecord[];
  linkedLiveSessions?: ClassroomSession[];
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [courses, setCourses] = useState<CourseListSummary[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [bundle, setBundle] = useState<FullCourseBundle | null>(null);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Educator live sessions for linking & displaying rich session cards in Live Quizzes tab
  const [allTeacherSessions, setAllTeacherSessions] = useState<ClassroomSession[]>([]);
  const [sessionToLinkId, setSessionToLinkId] = useState<string>('');
  const [linkingSession, setLinkingSession] = useState(false);
  const [liveQuizFeedback, setLiveQuizFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  const staffTerms = getInstitutionTerminology(staffIdentity?.institutionType);
  const activeTerms = getInstitutionTerminology(
    bundle?.course.institutionType || staffIdentity?.institutionType
  );

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);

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
        institutionType: row.course.institutionType,
        gradeLevel: row.course.gradeLevel,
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
    async (courseId: string, options?: { silent?: boolean }) => {
      if (!courseId) {
        setBundle(null);
        return;
      }
      if (!options?.silent) {
        setLoadingBundle(true);
      }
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
        if (!options?.silent) {
          setLoadingBundle(false);
        }
      }
    },
    [getTeacherAuthHeaders]
  );

  const loadTeacherLiveSessions = useCallback(async () => {
    if (!isTeacherAuthenticated) return;
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch('/api/sessions', { headers });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      setAllTeacherSessions(Array.isArray(data.sessions) ? (data.sessions as ClassroomSession[]) : []);
    } catch {
      // non-blocking
    }
  }, [getTeacherAuthHeaders, isTeacherAuthenticated]);

  useEffect(() => {
    setSelectedCourseId('');
    setBundle(null);
    setLoadError(null);
  }, [staffIdentity?.id]);

  useEffect(() => {
    if (isTeacherAuthenticated) {
      void loadCourseList();
      void loadTeacherLiveSessions();
    } else {
      setCourses([]);
      setSelectedCourseId('');
      setBundle(null);
      setAllTeacherSessions([]);
    }
  }, [isTeacherAuthenticated, staffIdentity?.id, loadCourseList, loadTeacherLiveSessions]);

  useEffect(() => {
    if (isTeacherAuthenticated && selectedCourseId) {
      setLiveQuizFeedback(null);
      void loadCourseBundle(selectedCourseId);
    }
  }, [isTeacherAuthenticated, selectedCourseId, loadCourseBundle]);

  useEffect(() => {
    if (isTeacherAuthenticated && courseTab === 'live_quizzes') {
      void loadTeacherLiveSessions();
    }
  }, [isTeacherAuthenticated, courseTab, loadTeacherLiveSessions]);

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
    await loadCourseBundle(bundle.course.id, { silent: true });
    await loadCourseList();
  };

  // Sync sidebar clicks cleanly with course tabs
  const handleSidebarSelect = (section: SidebarSection) => {
    setSidebar(section);
    setMobileNavOpen(false);
    if (section === 'students') setCourseTab('students');
    else if (section === 'assessments') setCourseTab('assessments');
    else if (section === 'live_quizzes') setCourseTab('live_quizzes');
    else if (section === 'outcomes') setCourseTab('outcomes');
    else if (section === 'reports') setCourseTab('reports');
    else if (section === 'courses') setCourseTab('overview');
  };

  // Sync horizontal course tab clicks back to sidebar active highlight
  const handleCourseTabSelect = (tab: CourseWorkspaceTab) => {
    setCourseTab(tab);
    if (tab === 'students') setSidebar('students');
    else if (tab === 'assessments' || tab === 'bank') setSidebar('assessments');
    else if (tab === 'live_quizzes') setSidebar('live_quizzes');
    else if (tab === 'outcomes') setSidebar('outcomes');
    else if (tab === 'reports') setSidebar('reports');
    else setSidebar('courses');
  };

  const activeCourse = bundle?.course ?? null;
  const analytics = bundle?.analytics ?? null;
  const gradeRevisions = bundle?.gradeRevisions ?? bundle?.revisions ?? [];

  // Resolved linked live sessions + unlinked sessions for dropdown
  const resolvedLinkedSessions = useMemo(() => {
    if (!activeCourse) return [];
    const byId = new Map<string, ClassroomSession>();
    for (const s of bundle?.linkedLiveSessions ?? []) {
      byId.set(s.id, s);
    }
    for (const s of allTeacherSessions) {
      if (
        activeCourse.linkedLiveSessionIds.includes(s.id) ||
        (s.courseId && s.courseId === activeCourse.id)
      ) {
        byId.set(s.id, s);
      }
    }
    return Array.from(byId.values());
  }, [activeCourse, bundle?.linkedLiveSessions, allTeacherSessions]);

  const unlinkedSessions = useMemo(() => {
    if (!activeCourse) return [];
    const linkedIds = new Set([
      ...activeCourse.linkedLiveSessionIds,
      ...resolvedLinkedSessions.map((s) => s.id),
    ]);
    return allTeacherSessions.filter((s) => !linkedIds.has(s.id));
  }, [activeCourse, resolvedLinkedSessions, allTeacherSessions]);

  useEffect(() => {
    if (unlinkedSessions.length > 0) {
      if (!sessionToLinkId || !unlinkedSessions.some((s) => s.id === sessionToLinkId)) {
        setSessionToLinkId(unlinkedSessions[0].id);
      }
    } else {
      setSessionToLinkId('');
    }
  }, [unlinkedSessions, sessionToLinkId]);

  const handleLinkExistingSession = async () => {
    if (!activeCourse || !sessionToLinkId) return;
    setLinkingSession(true);
    setLiveQuizFeedback(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch(`/api/academic/courses/${activeCourse.id}/live-sessions`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionToLinkId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not link live session.');
      setLiveQuizFeedback({
        tone: 'ok',
        text: 'Linked live diagnostic session to this workspace.',
      });
      await loadCourseBundle(activeCourse.id, { silent: true });
      await loadTeacherLiveSessions();
    } catch (err) {
      setLiveQuizFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to link live session.',
      });
    } finally {
      setLinkingSession(false);
    }
  };

  // =========================================================================
  // UNAUTHENTICATED EDUCATOR SIGN-IN GATE
  // =========================================================================
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <TopNav />
        <div className="mx-auto max-w-md px-6 py-24 text-center text-sm text-slate-500">
          Initializing Academic Workspace…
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
                heading="Educator Academic Workspace"
                description="Sign in with the institutional email and password issued by your university or school IT department to manage syllabi & curriculum plans, assessment alignments, grades, live quizzes, and Outcome Reports."
              />
            </div>

            <div className="lg:col-span-2 flex flex-col justify-between rounded-2xl border border-indigo-200 bg-indigo-950 p-6 text-white">
              <div>
                <span className="inline-block rounded-md bg-teal-500/20 px-2.5 py-1 text-[11px] font-semibold text-teal-300">
                  University &amp; K-12 Ready
                </span>
                <h2 className="mt-3 text-lg font-bold">Built for Real Courses &amp; Classes</h2>
                <p className="mt-1 text-xs text-indigo-200">
                  Set up your course or class workspace in minutes and track student outcome mastery all term.
                </p>
                <ul className="mt-4 space-y-2 text-xs text-indigo-100">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                    Import PDF or DOCX syllabi &amp; curriculum plans with verbatim outcomes and weekly schedules
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                    Import student rosters via Excel or CSV and align exams, homework, or rubrics to outcomes
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                    Track reassessment gains, launch course-linked live quizzes, and export Assessment Reports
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
  // AUTHENTICATED EDUCATOR WORKSPACE SHELL
  // =========================================================================
  const activeSyllabusVer = activeCourse?.syllabusVersions.find(
    (v) => v.version === activeCourse.activeSyllabusVersion
  );
  const unresolvedInconsistencies =
    activeSyllabusVer?.inconsistencies.filter((i) => !i.resolved).length ?? 0;

  const sidebarItems = [
    ['overview', 'Overview', LayoutDashboard],
    ['courses', `My ${activeTerms.coursePlural}`, BookOpen],
    ['students', 'Students', Users],
    ['assessments', 'Assessments', ClipboardList],
    ['live_quizzes', 'Live Quizzes', Radio],
    [
      'outcomes',
      activeTerms.institutionType === 'school' ? 'Learning Objectives' : 'Learning Outcomes',
      Target,
    ],
    ['reports', 'Reports', BarChart3],
    ['settings', 'Settings & Brand Kit', Settings],
  ] as const;

  const renderSidebarContent = () => (
    <>
      {/* Course Switcher */}
      <div className="mb-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active {activeTerms.courseSingular}
          </span>
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setShowCreateModal(true);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-indigo-950 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600 cursor-pointer"
          >
            <Plus className="h-3 w-3" /> New
          </button>
        </div>
        {courses.length > 0 && (
          <select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setMobileNavOpen(false);
              if (sidebar === 'settings' || sidebar === 'overview') setSidebar('courses');
            }}
            aria-label={`Select active ${activeTerms.courseSingular.toLowerCase()}`}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.courseCode, c.academicTerm].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        )}
      </div>

      <nav aria-label="Workspace navigation" className="space-y-1 flex-1">
        {sidebarItems.map(([id, label, Icon]) => {
          const active = sidebar === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSidebarSelect(id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition cursor-pointer ${
                active
                  ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-600 dark:text-teal-400' : ''}`} />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Educator Identity Footer */}
      <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
          {teacherDisplayName}
        </div>
        <div className="truncate text-[11px] text-slate-500">
          {staffIdentity?.institutionName || `Authenticated ${activeTerms.educatorSingular}`}
        </div>
        <button
          type="button"
          onClick={() => void signOutAll()}
          className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-rose-600 dark:text-slate-400 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </>
  );

  const renderCollaboratorsPanel = (course: CourseRecord) => {
    const collabs = course.collaborators ?? [];
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
            <UserCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Co-Teachers &amp; TAs ({collabs.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Owner: <strong className="text-slate-800 dark:text-slate-200">{course.ownerName}</strong>
          </span>
        </div>
        {collabs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 leading-relaxed">
            No co-teachers or teaching assistants assigned yet. Institution IT Administrators can
            assign <code className="font-mono text-[11px]">co_teacher</code> or{' '}
            <code className="font-mono text-[11px]">ta_grader</code> collaborators in{' '}
            <code className="font-mono text-[11px]">/admin</code>.
          </p>
        ) : (
          <ul className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {collabs.map((col) => (
              <li
                key={col.staffId}
                className="py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {col.fullName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{col.email}</div>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    col.role === 'co_teacher'
                      ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                  }`}
                >
                  {col.role === 'co_teacher' ? 'Co-Teacher' : 'TA / Grader'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  const isInitialBundleLoad =
    !bundle && (loadingCourses || loadingBundle) && Boolean(selectedCourseId || loadingCourses);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="no-print">
        <TopNav />
      </div>

      {/* Compact Mobile Top Bar (< lg) — keeps workspace content immediately above the fold on 375x812 */}
      <div className="no-print lg:hidden sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 backdrop-blur px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-expanded={mobileNavOpen}
            aria-label="Open workspace navigation"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          {courses.length > 0 ? (
            <select
              value={selectedCourseId}
              onChange={(e) => {
                setSelectedCourseId(e.target.value);
                if (sidebar === 'settings' || sidebar === 'overview') setSidebar('courses');
              }}
              aria-label={`Active ${activeTerms.courseSingular}`}
              className="min-w-0 flex-1 truncate rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {[c.courseCode, c.academicTerm].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
              {activeTerms.educatorPortalTitle}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-950 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> New
        </button>
      </div>

      {/* Collapsible Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white p-4 shadow-2xl dark:bg-slate-900 overflow-y-auto">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-950 dark:text-indigo-300">
                Workspace Menu
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Desktop Left Navigation Sidebar (lg+) */}
        <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 min-h-[calc(100vh-4rem)]">
          {renderSidebarContent()}
        </aside>

        {/* Main Workspace Canvas */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {loadError && (
            <div
              role="alert"
              className="no-print mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {loadError}
            </div>
          )}

          {/* SETTINGS & BRAND KIT */}
          {sidebar === 'settings' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Workspace Settings &amp; ConceptLens Brand Kit
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Manage display preferences, interface language (EN / FR / AR), collaborators, and brand assets.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Appearance &amp; Interface Language
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Switch theme or select English, Français, or العربية (RTL).
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700 cursor-pointer"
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
                          className={`rounded px-2 py-0.5 font-semibold uppercase cursor-pointer ${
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
                    Institutional LMS Coexistence &amp; Privacy
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    ConceptLens operates alongside institutional LMS platforms (such as Moodle or Google Classroom) via
                    Excel/CSV import/export and an SSO-ready identity abstraction. Draft grades, private exams, and peer
                    performance are strictly isolated from students.
                  </p>
                </div>
              </div>

              {activeCourse && renderCollaboratorsPanel(activeCourse)}

              <BrandAssetsPanel />
            </div>
          )}

          {/* EDUCATOR PORTFOLIO OVERVIEW (across courses/classes) */}
          {sidebar === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                    {staffTerms.educatorSingular} Overview
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Active {staffTerms.coursePlural.toLowerCase()}, outcome mastery progress, and quick academic actions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Create New {staffTerms.courseSingular}
                </button>
              </div>

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {courses.map((c) => {
                  const cTerms = getInstitutionTerminology(
                    c.institutionType || staffIdentity?.institutionType
                  );
                  const cardMeta = [c.institutionName, c.academicTerm, c.section, c.gradeLevel]
                    .filter((s) => Boolean(s && String(s).trim()))
                    .join(' · ');
                  return (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-indigo-950 px-2 py-0.5 text-xs font-bold text-white dark:bg-indigo-600">
                            {c.courseCode}
                          </span>
                          {c.institutionType === 'school' && (
                            <span className="rounded bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 text-[10px] font-semibold text-teal-800 dark:text-teal-300">
                              K-12 Class
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2.5 text-base font-bold text-slate-900 dark:text-white">
                          {c.courseTitle}
                        </h3>
                        {cardMeta && <p className="mt-0.5 text-xs text-slate-500">{cardMeta}</p>}
                        <div className="mt-4 flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                          <span>{c.activeStudentCount} active students</span>
                          <span>
                            {c.cloCount} {cTerms.outcomeCodePrefix}s
                          </span>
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
                        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-300 cursor-pointer"
                      >
                        Open {cTerms.courseSingular} Workspace <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* COURSE / CLASS WORKSPACE */}
          {sidebar !== 'settings' && sidebar !== 'overview' && (
            <>
              {isInitialBundleLoad || !bundle || !activeCourse || !analytics ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  {loadingCourses || loadingBundle ? (
                    `Loading ${activeTerms.courseSingular.toLowerCase()} workspace…`
                  ) : (
                    <div className="space-y-4">
                      <p>
                        No {activeTerms.courseSingular.toLowerCase()} selected yet. Create your first{' '}
                        {activeTerms.courseSingular.toLowerCase()} to get started.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        Create Your First {activeTerms.courseSingular}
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
                          {[
                            activeCourse.academicTerm,
                            activeCourse.section,
                            activeCourse.gradeLevel,
                            `Week ${activeCourse.currentWeek} of ${activeCourse.totalWeeks}`,
                          ]
                            .filter((s) => Boolean(s && String(s).trim()))
                            .join(' · ')}
                        </span>
                      </div>
                      <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {activeCourse.courseTitle}
                      </h1>
                      <p className="text-xs text-slate-500">
                        {[
                          activeCourse.institutionName,
                          activeCourse.faculty,
                          activeCourse.department,
                          activeCourse.programme,
                        ]
                          .filter((s) => Boolean(s && String(s).trim()))
                          .join(' · ')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadCourseBundle(activeCourse.id, { silent: true })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Refresh
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCourseTabSelect('reports')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-600 cursor-pointer"
                      >
                        <BarChart3 className="h-3.5 w-3.5" /> {activeTerms.courseSingular} Report
                      </button>
                    </div>
                  </div>

                  {/* 9 Course Workspace Tabs */}
                  <div className="no-print flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
                    {(
                      [
                        ['overview', 'Overview', LayoutDashboard],
                        [
                          'syllabus',
                          activeTerms.institutionType === 'school' ? 'Curriculum Plan' : 'Syllabus',
                          FileText,
                        ],
                        ['students', 'Students', Users],
                        ['progress', 'Teaching Progress', Calendar],
                        ['assessments', 'Assessments', ClipboardList],
                        ['bank', 'Exercise Bank', BookOpen],
                        ['live_quizzes', 'Live Quizzes', Radio],
                        [
                          'outcomes',
                          activeTerms.institutionType === 'school'
                            ? 'Learning Objectives'
                            : 'Learning Outcomes',
                          Target,
                        ],
                        ['reports', 'Reports', BarChart3],
                      ] as const
                    ).map(([id, label, Icon]) => {
                      const active = courseTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleCourseTabSelect(id)}
                          className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${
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

                  {/* TAB 1: COURSE / CLASS OVERVIEW */}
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
                            {analytics.completedChaptersTotal} of {analytics.totalChapters} total units
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <div className="text-xs font-medium text-slate-500">
                            {activeTerms.outcomeCodePrefix}s With Evidence
                          </div>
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
                            {activeTerms.outcomeCodePrefix}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            Measurable cohort improvement observed
                          </div>
                        </div>
                      </div>

                      {/* Outcomes Snapshot + Quick Actions + Co-Teachers */}
                      <div className="grid gap-6 lg:grid-cols-3">
                        <div className="lg:col-span-2 space-y-6">
                          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                            <div className="flex items-center justify-between gap-2">
                              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                {activeTerms.outcomePlural} Snapshot
                              </h2>
                              <button
                                type="button"
                                onClick={() => handleCourseTabSelect('outcomes')}
                                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300 cursor-pointer"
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

                          {/* Co-Teachers & TAs Panel */}
                          {renderCollaboratorsPanel(activeCourse)}
                        </div>

                        <div className="space-y-4">
                          {unresolvedInconsistencies > 0 && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
                              <div className="flex items-center gap-2 text-xs font-bold text-amber-950 dark:text-amber-200">
                                <AlertTriangle className="h-4 w-4 text-amber-600" />
                                {unresolvedInconsistencies} {activeTerms.syllabusLabel} Inconsistencies Flagged
                              </div>
                              <p className="mt-1 text-xs text-amber-900/90 dark:text-amber-300">
                                ConceptLens never silently guesses ambiguous weights or schedule dates.
                                Review and confirm them in the {activeTerms.syllabusLabel} tab.
                              </p>
                              <button
                                type="button"
                                onClick={() => handleCourseTabSelect('syllabus')}
                                className="mt-2.5 text-xs font-semibold text-amber-950 underline dark:text-amber-200 cursor-pointer"
                              >
                                Review Warnings →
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
                                onClick={() => handleCourseTabSelect('assessments')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <span>Manage Assessments &amp; Enter Grades</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCourseTabSelect('students')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <span>Import Student Roster (.xlsx / .csv)</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCourseTabSelect('live_quizzes')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <span>Launch Live Quiz for {activeCourse.courseCode}</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCourseTabSelect('reports')}
                                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <span>Generate Visual {activeTerms.courseSingular} Report</span>
                                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                            </div>
                          </div>

                          {/* Recent Audit Trail */}
                          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                              Recent Audit Log
                            </h3>
                            <ul className="mt-2.5 space-y-2 text-[11px] text-slate-600 dark:text-slate-400">
                              {bundle.auditLogs.slice(0, 5).map((log) => (
                                <li
                                  key={log.id}
                                  className="border-l-2 border-indigo-200 pl-2.5 dark:border-indigo-800"
                                >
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

                  {/* TAB 2: SYLLABUS / CURRICULUM PLAN */}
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
                      onRefresh={() => loadCourseBundle(activeCourse.id, { silent: true })}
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
                      gradeRevisions={gradeRevisions}
                      getAuthHeaders={getTeacherAuthHeaders}
                      onRefresh={() => loadCourseBundle(activeCourse.id, { silent: true })}
                    />
                  )}

                  {/* TAB 6: LIVE DIAGNOSTIC QUIZZES (UNIFIED & COURSE-LINKED) */}
                  {courseTab === 'live_quizzes' && (
                    <div className="space-y-5">
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100">
                        <strong>Formative Classroom Diagnostics (Separated from Official Grades by Default):</strong>{' '}
                        Live diagnostic quizzes check real-time conceptual understanding during class via
                        6-character join codes and QR projection. Unless explicitly enabled in Attainment Policy,
                        formative quiz responses never alter summative {activeTerms.outcomeCodePrefix} attainment calculations.
                      </div>

                      {liveQuizFeedback && (
                        <div
                          role={liveQuizFeedback.tone === 'err' ? 'alert' : 'status'}
                          className={`rounded-xl border px-4 py-3 text-xs ${
                            liveQuizFeedback.tone === 'ok'
                              ? 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
                              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                          }`}
                        >
                          {liveQuizFeedback.text}
                        </div>
                      )}

                      <div className="grid gap-4 lg:grid-cols-12">
                        {/* Launch Live Quiz Card */}
                        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between space-y-4">
                          <div>
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                              <Radio className="h-5 w-5" />
                            </div>
                            <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                              Live Diagnostic Quiz Studio
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              Launch a live classroom check pre-filled with {activeCourse.courseCode}{' '}
                              details and {activeTerms.outcomeCodePrefix}s, generate a 6-character join code &amp; QR screen,
                              and inspect misconception telemetry in real time.
                            </p>
                          </div>

                          <div className="space-y-3">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/live-studio?courseId=${encodeURIComponent(activeCourse.id)}`
                                )
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600 cursor-pointer"
                            >
                              Launch Live Quiz for {activeCourse.courseCode}{' '}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>

                            {/* Link an existing unlinked session */}
                            {unlinkedSessions.length > 0 && (
                              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                  Link Existing Unlinked Session
                                </label>
                                <div className="flex items-center gap-2">
                                  <select
                                    value={sessionToLinkId}
                                    onChange={(e) => setSessionToLinkId(e.target.value)}
                                    className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                                  >
                                    {unlinkedSessions.map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.title} ({s.code})
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={linkingSession || !sessionToLinkId}
                                    onClick={() => void handleLinkExistingSession()}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Link2 className="h-3.5 w-3.5" />
                                    {linkingSession ? 'Linking…' : 'Link'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Linked Live Sessions List */}
                        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Linked Live Sessions for {activeCourse.courseCode} (
                            {Math.max(
                              resolvedLinkedSessions.length,
                              activeCourse.linkedLiveSessionIds.length
                            )}
                            )
                          </h3>
                          {resolvedLinkedSessions.length === 0 &&
                          activeCourse.linkedLiveSessionIds.length === 0 ? (
                            <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                              No live diagnostic sessions have been linked to {activeCourse.courseCode} yet.
                              Click <strong>Launch Live Quiz for {activeCourse.courseCode}</strong> to create
                              an in-class concept check or link an existing session.
                            </p>
                          ) : (
                            <ul className="mt-3 space-y-2.5 text-xs">
                              {resolvedLinkedSessions.length > 0
                                ? resolvedLinkedSessions.map((s) => (
                                    <li
                                      key={s.id}
                                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                    >
                                      <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono font-bold px-2 py-0.5 rounded bg-indigo-950 text-white dark:bg-indigo-600">
                                            {s.code}
                                          </span>
                                          <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:text-slate-300">
                                            {s.state}
                                          </span>
                                          <span className="text-slate-500">
                                            {s.questionIds?.length ?? 0} question
                                            {(s.questionIds?.length ?? 0) === 1 ? '' : 's'}
                                          </span>
                                        </div>
                                        <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                                          {s.title}
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        <Link
                                          to={`/live-studio?courseId=${encodeURIComponent(
                                            activeCourse.id
                                          )}&session=${encodeURIComponent(s.id)}&tab=live`}
                                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 px-3 py-1.5 font-semibold text-white"
                                        >
                                          Open Controls
                                        </Link>
                                        <Link
                                          to={`/present/${encodeURIComponent(s.id)}`}
                                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                        >
                                          <Presentation className="h-3.5 w-3.5" />
                                          Projector View
                                        </Link>
                                      </div>
                                    </li>
                                  ))
                                : activeCourse.linkedLiveSessionIds.map((sid) => (
                                    <li
                                      key={sid}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700"
                                    >
                                      <span className="font-mono text-slate-700 dark:text-slate-300">
                                        Session {sid}
                                      </span>
                                      <div className="flex items-center gap-3">
                                        <Link
                                          to={`/live-studio?courseId=${encodeURIComponent(
                                            activeCourse.id
                                          )}&session=${encodeURIComponent(sid)}&tab=live`}
                                          className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                                        >
                                          Open Controls →
                                        </Link>
                                        <Link
                                          to={`/present/${encodeURIComponent(sid)}`}
                                          className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                                        >
                                          Projector View →
                                        </Link>
                                      </div>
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
                      onRefresh={() => void loadCourseBundle(activeCourse.id, { silent: true })}
                    />
                  )}

                  {/* TAB 7: LEARNING OUTCOMES / OBJECTIVES */}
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
          defaultInstitutionType={activeCourse?.institutionType || staffIdentity?.institutionType}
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
