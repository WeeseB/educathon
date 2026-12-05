import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  FilePlus2,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Presentation,
  Radio,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  Target,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { LiveClassroomPanel } from '../components/teacher/LiveClassroomPanel';
import { AssessmentCreatorPanel } from '../components/teacher/AssessmentCreatorPanel';
import { QuestionBankPanel } from '../components/teacher/QuestionBankPanel';
import { AnalyticsAndStudentsPanel } from '../components/teacher/AnalyticsAndStudentsPanel';
import { InterventionsPanel } from '../components/teacher/InterventionsPanel';
import { StaffPasswordChangeCard, StaffSignInCard } from '../components/auth/StaffAuthCards';
import { useApp, type AppLocale } from '../context/AppContext';
import {
  deleteSessionFromFirestore,
  loadTeacherQuestionBankFirestore,
  persistSessionToFirestore,
  saveQuestionToBankFirestore,
} from '../lib/firestoreSync';
import type { AcademicLevel, CourseRecord } from '../types/academic';
import type {
  ClassMisconceptionSummary,
  ClassroomAnalyticsReport,
  ClassroomParticipant,
  ClassroomSession,
  DiagnosticQuestion,
  EducationalLevel,
  PublicSessionState,
  SessionState,
} from '../types/domain';

type DashboardTab =
  | 'overview'
  | 'sessions'
  | 'live'
  | 'create'
  | 'bank'
  | 'analytics'
  | 'students'
  | 'interventions'
  | 'settings';

const NAV_ITEMS: Array<{
  id: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'sessions', label: 'Classroom Sessions', icon: FolderKanban },
  { id: 'live', label: 'Live Classroom', icon: Radio },
  { id: 'create', label: 'Create Assessment', icon: FilePlus2 },
  { id: 'bank', label: 'Question Bank', icon: BookOpen },
  { id: 'analytics', label: 'Learning Analytics', icon: BarChart3 },
  { id: 'students', label: 'Student Insights', icon: Users },
  { id: 'interventions', label: 'Interventions', icon: Target },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const EDUCATIONAL_LEVELS: EducationalLevel[] = [
  'Primary school',
  'Middle school',
  'Secondary school',
  'University',
  'Vocational training',
  'Other',
];

function mapCourseLevelToEducationalLevel(level: AcademicLevel | undefined): EducationalLevel {
  if (!level) return 'University';
  if (level === 'Undergraduate' || level === 'Graduate') return 'University';
  if (
    level === 'Primary school' ||
    level === 'Middle school' ||
    level === 'Secondary school' ||
    level === 'Vocational training'
  ) {
    return level;
  }
  return 'Other';
}

export const TeacherDashboardPage: React.FC = () => {
  const {
    user,
    staffIdentity,
    authReady,
    isStaffAuthenticated,
    isTeacherAuthenticated,
    teacherDisplayName,
    signOutAll,
    getTeacherAuthHeaders,
    theme,
    toggleTheme,
    locale,
    setLocale,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const courseIdParam = searchParams.get('courseId') || '';
  const sessionParam = searchParams.get('session');
  const tabParam = searchParams.get('tab') as DashboardTab | null;

  const [activeTab, setActiveTab] = useState<DashboardTab>(
    tabParam && NAV_ITEMS.some((n) => n.id === tabParam)
      ? tabParam
      : courseIdParam && !sessionParam
        ? 'sessions'
        : 'overview'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Linked course metadata when launched from `/professor` with `?courseId=...`
  const [linkedCourse, setLinkedCourse] = useState<CourseRecord | null>(null);

  // Core data
  const [sessions, setSessions] = useState<ClassroomSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(sessionParam);
  const [sessionQuestions, setSessionQuestions] = useState<DiagnosticQuestion[]>([]);
  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [publicState, setPublicState] = useState<PublicSessionState | null>(null);
  const [questionBank, setQuestionBank] = useState<DiagnosticQuestion[]>([]);
  const [analyticsReport, setAnalyticsReport] = useState<ClassroomAnalyticsReport | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [preselectedMisconception, setPreselectedMisconception] =
    useState<ClassMisconceptionSummary | null>(null);

  // UI status & Reset/Delete confirmations
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmSessionAction, setConfirmSessionAction] = useState<{
    sessionId: string;
    resetOnly: boolean;
  } | null>(null);

  // Create Session Form (NO hardcoded question IDs)
  const [showCreateForm, setShowCreateForm] = useState(Boolean(courseIdParam && !sessionParam));
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('Mathematics');
  const [newTopic, setNewTopic] = useState('');
  const [newLevel, setNewLevel] = useState<EducationalLevel>(
    staffIdentity?.institutionType === 'school' ? 'Secondary school' : 'University'
  );
  const [newClassName, setNewClassName] = useState('');
  const [newObjective, setNewObjective] = useState('');
  const [selectedCourseObjectives, setSelectedCourseObjectives] = useState<string[]>([]);
  const [newConfidenceEnabled, setNewConfidenceEnabled] = useState(true);
  const [newRequireAuthJoin, setNewRequireAuthJoin] = useState(false);
  const [selectedInitQIds, setSelectedInitQIds] = useState<string[]>([]);

  // Sync URL ?session= and ?tab= changes
  useEffect(() => {
    if (sessionParam) {
      setActiveSessionId(sessionParam);
    }
    if (tabParam && NAV_ITEMS.some((n) => n.id === tabParam)) {
      setActiveTab(tabParam);
    }
  }, [sessionParam, tabParam]);

  // Fetch linked academic course when `courseId` is present in query string
  useEffect(() => {
    if (!courseIdParam || !isTeacherAuthenticated) {
      setLinkedCourse(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const headers = await getTeacherAuthHeaders();
        const res = await fetch(`/api/academic/courses/${encodeURIComponent(courseIdParam)}`, {
          headers,
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const c = data.course as CourseRecord | undefined;
        if (!c || cancelled) return;
        setLinkedCourse(c);
        setNewTitle((prev) => prev || `${c.courseCode} — Week ${c.currentWeek} Live Check`);
        setNewSubject(c.courseCode.slice(0, 80));
        setNewTopic(c.courseTitle.slice(0, 120));
        setNewClassName((c.section || '').slice(0, 80));
        setNewLevel(mapCourseLevelToEducationalLevel(c.academicLevel));
        const cloStrings = c.clos
          .slice(0, 10)
          .map((clo) => `${clo.code}: ${clo.shortDescription || clo.officialWording}`.slice(0, 240));
        setSelectedCourseObjectives(cloStrings);
        if (!sessionParam) {
          setShowCreateForm(true);
        }
      } catch {
        // non-blocking
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [courseIdParam, isTeacherAuthenticated, getTeacherAuthHeaders, sessionParam]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId]
  );

  const effectiveCourseId = courseIdParam || activeSession?.courseId || '';

  const selectTab = useCallback(
    (tab: DashboardTab) => {
      setActiveTab(tab);
      setMobileMenuOpen(false);
      const next = new URLSearchParams(searchParams);
      next.set('tab', tab);
      if (activeSession?.id) next.set('session', activeSession.id);
      if (courseIdParam) next.set('courseId', courseIdParam);
      setSearchParams(next, { replace: true });
    },
    [activeSession?.id, courseIdParam, searchParams, setSearchParams]
  );

  // Load teacher sessions & question bank
  const loadWorkspace = useCallback(async () => {
    if (!isTeacherAuthenticated) return;
    setLoading(true);
    setBannerError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const [sessRes, bankRes] = await Promise.all([
        fetch('/api/sessions', { headers }),
        fetch('/api/question-bank', { headers }),
      ]);

      if (sessRes.ok) {
        const data = await sessRes.json();
        const list = (data.sessions ?? []) as ClassroomSession[];
        setSessions(list);
        setActiveSessionId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev;
          if (courseIdParam) {
            const forCourse = list.find((s) => s.courseId === courseIdParam);
            if (forCourse) return forCourse.id;
          }
          return list[0]?.id ?? null;
        });
      }

      let combinedBank: DiagnosticQuestion[] = [];
      if (bankRes.ok) {
        const bankData = await bankRes.json();
        combinedBank = (bankData.questions ?? []) as DiagnosticQuestion[];
      }

      if (user && user.emailVerified) {
        try {
          const cloudBank = await loadTeacherQuestionBankFirestore();
          const map = new Map(combinedBank.map((q) => [q.id, q]));
          cloudBank.forEach((q) => map.set(q.id, q));
          combinedBank = Array.from(map.values());
        } catch (err) {
          console.warn('Firestore question bank load skipped:', err);
        }
      }
      setQuestionBank(combinedBank);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load teacher workspace.');
    } finally {
      setLoading(false);
    }
  }, [courseIdParam, getTeacherAuthHeaders, isTeacherAuthenticated, user]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Load active session detail
  const loadActiveSessionDetail = useCallback(
    async (sessionId: string) => {
      if (!isTeacherAuthenticated) return;
      try {
        const headers = await getTeacherAuthHeaders();
        const res = await fetch(`/api/sessions/${sessionId}`, { headers });
        if (!res.ok) return;
        const data = await res.json();
        setSessionQuestions(data.questions ?? []);
        setParticipants(data.participants ?? []);
        setPublicState(data.publicState ?? null);
        if (data.session) {
          setSessions((prev) =>
            prev.map((s) => (s.id === data.session.id ? data.session : s))
          );
        }
      } catch {
        // non-blocking refresh error
      }
    },
    [getTeacherAuthHeaders, isTeacherAuthenticated]
  );

  useEffect(() => {
    if (activeSession?.id) {
      void loadActiveSessionDetail(activeSession.id);
    }
  }, [activeSession?.id, loadActiveSessionDetail]);

  // Load analytics
  const loadAnalytics = useCallback(
    async (sessionId: string) => {
      if (!isTeacherAuthenticated) return;
      try {
        const headers = await getTeacherAuthHeaders();
        const res = await fetch(`/api/sessions/${sessionId}/analytics`, { headers });
        if (!res.ok) return;
        const data = await res.json();
        setAnalyticsReport(data.report ?? null);
      } catch {
        // non-blocking
      }
    },
    [getTeacherAuthHeaders, isTeacherAuthenticated]
  );

  useEffect(() => {
    if (activeSession?.id) {
      void loadAnalytics(activeSession.id);
    }
  }, [activeSession?.id, loadAnalytics]);

  // Subscribe to real-time SSE updates for active session
  useEffect(() => {
    if (!activeSession?.id || !isTeacherAuthenticated) return;
    const es = new EventSource(`/api/sessions/${activeSession.id}/stream`);
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        const nextPub = parsed?.state ?? parsed;
        if (nextPub && nextPub.sessionId) {
          setPublicState(nextPub as PublicSessionState);
        }
        void loadActiveSessionDetail(activeSession.id);
        void loadAnalytics(activeSession.id);
      } catch {
        // ignore heartbeat/parse errors
      }
    };
    return () => es.close();
  }, [activeSession?.id, isTeacherAuthenticated, loadActiveSessionDetail, loadAnalytics]);

  // Handlers
  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('create-session');
    setBannerError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const objectivesPayload = Array.from(
        new Set(
          [
            ...selectedCourseObjectives,
            ...(newObjective.trim() ? [newObjective.trim()] : []),
          ].map((o) => o.slice(0, 240))
        )
      ).slice(0, 10);

      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: newTitle.trim(),
          subject: newSubject.trim(),
          topic: newTopic.trim(),
          educationalLevel: newLevel,
          className: newClassName.trim(),
          learningObjectives: objectivesPayload,
          confidenceEnabled: newConfidenceEnabled,
          questionIds: selectedInitQIds,
          ...(courseIdParam ? { courseId: courseIdParam } : {}),
          requireAuthenticatedJoin: newRequireAuthJoin,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create classroom session.');

      const createdSession = data.session as ClassroomSession;

      // Ensure session is also registered on the academic course's linkedLiveSessionIds
      if (courseIdParam) {
        await fetch(`/api/academic/courses/${encodeURIComponent(courseIdParam)}/live-sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ sessionId: createdSession.id }),
        }).catch(() => {});
      }

      if (user && user.emailVerified) {
        void persistSessionToFirestore(createdSession).catch((err) =>
          console.warn('Firestore session sync skipped:', err)
        );
      }

      setSessions((prev) => [createdSession, ...prev]);
      setActiveSessionId(createdSession.id);
      setShowCreateForm(false);
      setNewTitle('');
      setNewObjective('');
      setSelectedInitQIds([]);

      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('session', createdSession.id);
      nextParams.set('tab', 'live');
      if (courseIdParam) nextParams.set('courseId', courseIdParam);
      setSearchParams(nextParams, { replace: true });
      setActiveTab('live');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to create session.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTransition = async (targetState: SessionState, questionId?: string) => {
    if (!activeSession) return;
    setBusyAction('transition');
    setBannerError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch(`/api/sessions/${activeSession.id}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ targetState, questionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update classroom state.');
      if (data.session && user && user.emailVerified) {
        void persistSessionToFirestore(data.session).catch(() => {});
      }
      await loadActiveSessionDetail(activeSession.id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'State transition failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReorderOrDeleteQuestion = async (
    action: 'delete' | 'reorder',
    payload: { questionId?: string; orderedIds?: string[] }
  ) => {
    if (!activeSession) return;
    setBusyAction('queue');
    setBannerError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch(`/api/sessions/${activeSession.id}/questions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to modify question queue.');
      setSessionQuestions(data.questions ?? []);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to modify question queue.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleApproveQuestion = async (question: DiagnosticQuestion) => {
    if (!activeSession) return;
    setBusyAction('approve');
    try {
      const headers = await getTeacherAuthHeaders();
      const updated = { ...question, approved: !question.approved };
      const res = await fetch(`/api/sessions/${activeSession.id}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(updated),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not update approval.');
      }
      await loadActiveSessionDetail(activeSession.id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not update question approval.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveQuestion = async (question: DiagnosticQuestion, addToSession: boolean) => {
    const headers = await getTeacherAuthHeaders();
    const payload = effectiveCourseId ? { ...question, courseId: effectiveCourseId } : question;
    const bankRes = await fetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(payload),
    });
    const bankData = await bankRes.json();
    if (!bankRes.ok) {
      throw new Error(bankData.error || 'Could not save question to bank.');
    }

    const saved = bankData.question as DiagnosticQuestion;
    if (user && user.emailVerified) {
      void saveQuestionToBankFirestore(saved).catch(() => {});
    }
    setQuestionBank((prev) => [saved, ...prev.filter((q) => q.id !== saved.id)]);

    if (addToSession && activeSession) {
      const sessRes = await fetch(`/api/sessions/${activeSession.id}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(saved),
      });
      const sessData = await sessRes.json();
      if (!sessRes.ok) {
        throw new Error(sessData.error || 'Saved to bank, but could not add to active session.');
      }
      setSessionQuestions(sessData.questions ?? []);
    }
  };

  const handleDeleteBankQuestion = async (question: DiagnosticQuestion) => {
    const headers = await getTeacherAuthHeaders();
    const res = await fetch(`/api/question-bank/${encodeURIComponent(question.id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not delete question from bank.');
    }
    setQuestionBank((prev) => prev.filter((q) => q.id !== question.id));
    setSelectedInitQIds((prev) => prev.filter((id) => id !== question.id));
  };

  const handleResetOrDeleteSession = async (session: ClassroomSession, resetOnly: boolean) => {
    setBusyAction('delete-session');
    setBannerError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch(
        `/api/sessions/${session.id}${resetOnly ? '?reset=true' : ''}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update session.');

      if (!resetOnly && user && user.emailVerified) {
        void deleteSessionFromFirestore(session.id).catch(() => {});
      }
      setConfirmSessionAction(null);
      await loadWorkspace();
      if (resetOnly && activeSession?.id === session.id) {
        await loadActiveSessionDetail(session.id);
        await loadAnalytics(session.id);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update session.');
    } finally {
      setBusyAction(null);
    }
  };

  // =========================================================================
  // AUTH GATE
  // =========================================================================
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex flex-col">
        <TopNav />
        <div className="flex-1 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          Initializing educator workspace...
        </div>
      </div>
    );
  }

  if (!isStaffAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <TopNav />
        <main className="flex-1 max-w-xl mx-auto w-full px-4 sm:px-6 py-12 space-y-6">
          <StaffSignInCard
            badgeText="Live Diagnostic Quiz Studio"
            heading="Educator Workspace"
            description="Sign in with your institutional credentials to create live diagnostic classrooms, broadcast questions with join codes and QR projection, and manage your reusable question bank."
          />
          <div className="text-center text-xs text-slate-500 dark:text-slate-400">
            Joining a classroom session as a student?{' '}
            <Link to="/join" className="font-semibold text-teal-700 dark:text-teal-400 hover:underline">
              Enter Session Code →
            </Link>
          </div>
        </main>
      </div>
    );
  }

  if (staffIdentity?.mustChangePassword) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <TopNav />
        <main className="flex-1 max-w-xl mx-auto w-full px-4 sm:px-6 py-12">
          <StaffPasswordChangeCard />
        </main>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED TEACHER DASHBOARD SHELL
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <TopNav />

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col lg:flex-row gap-6">
        {/* Compact Mobile Top Bar (< lg) */}
        <div className="lg:hidden flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to="/professor"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 dark:text-indigo-200 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Course Workspace
            </Link>
            <p className="text-xs font-semibold truncate text-slate-700 dark:text-slate-200">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
            aria-expanded={mobileMenuOpen}
            aria-label="Toggle studio navigation"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>

        {/* Sidebar (Collapsible on mobile, persistent on lg+) */}
        <aside
          className={`${
            mobileMenuOpen ? 'block' : 'hidden'
          } lg:block lg:w-64 shrink-0 space-y-4`}
        >
          {/* Prominent Back to Course Workspace Link */}
          <Link
            to="/professor"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 px-3.5 py-2.5 text-xs font-semibold text-indigo-950 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {linkedCourse
                ? `Back to ${linkedCourse.courseCode} Workspace`
                : 'Back to Course Workspace'}
            </span>
          </Link>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Signed-in Educator
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {teacherDisplayName}
              </p>
            </div>

            {linkedCourse && (
              <div className="rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 px-2.5 py-2 text-xs">
                <span className="font-bold text-teal-900 dark:text-teal-200">
                  {linkedCourse.courseCode}
                </span>
                <span className="text-teal-800 dark:text-teal-300 block truncate">
                  {linkedCourse.courseTitle}
                </span>
              </div>
            )}

            {sessions.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Active Classroom
                </label>
                <select
                  value={activeSession?.id ?? ''}
                  onChange={(e) => {
                    const sid = e.target.value;
                    setActiveSessionId(sid);
                    const next = new URLSearchParams(searchParams);
                    next.set('session', sid);
                    setSearchParams(next, { replace: true });
                  }}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <nav
            aria-label="Live Quiz Studio sections"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 space-y-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isSelected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Pane */}
        <main className="flex-1 min-w-0 space-y-5">
          {bannerError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
            >
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-xs underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-50">
                    Live Diagnostic Quiz Studio
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Manage real-time formative checks, uncover student reasoning pathways, and
                    verify instructional impact.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(true);
                    selectTab('sessions');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Classroom Session</span>
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Classroom Sessions
                  </p>
                  <p className="mt-2 text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                    {sessions.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {sessions.filter((s) => s.state !== 'COMPLETED').length} active or open
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Joined Students
                  </p>
                  <p className="mt-2 text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                    {participants.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    In selected live session
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Reusable Bank
                  </p>
                  <p className="mt-2 text-3xl font-display font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                    {questionBank.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Diagnostic questions available
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Live Accuracy
                  </p>
                  <p className="mt-2 text-3xl font-display font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                    {analyticsReport &&
                    analyticsReport.datasetSource === 'live' &&
                    analyticsReport.overallAccuracyPercent !== null
                      ? `${analyticsReport.overallAccuracyPercent}%`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Live responses only
                  </p>
                </div>
              </div>

              {activeSession ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                      Current Active Session · Code {activeSession.code}
                    </p>
                    <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">
                      {activeSession.title}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {activeSession.subject} · {activeSession.topic} ·{' '}
                      {activeSession.educationalLevel}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => selectTab('live')}
                      className="px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg cursor-pointer"
                    >
                      Open Live Controls
                    </button>
                    <button
                      type="button"
                      onClick={() => selectTab('analytics')}
                      className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      Inspect Analytics
                    </button>
                    <Link
                      to={`/present/${activeSession.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <Presentation className="w-4 h-4" />
                      <span>Projector</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
                  <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                    {loading ? 'Loading sessions...' : 'No classroom sessions created yet'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                    Create your first diagnostic classroom session to generate a join code, project
                    live questions, and analyze student reasoning pathways.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 2. CLASSROOM SESSIONS */}
          {activeTab === 'sessions' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
                    Classroom Sessions
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {linkedCourse
                      ? `Create or manage live diagnostic sessions linked to ${linkedCourse.courseCode} (${linkedCourse.courseTitle}).`
                      : 'Create classrooms with short join codes, reopen sessions, or reset live responses cleanly.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateForm((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{showCreateForm ? 'Close Form' : 'Create Classroom Session'}</span>
                </button>
              </div>

              {showCreateForm && (
                <form
                  onSubmit={(e) => void handleCreateSession(e)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                      {linkedCourse
                        ? `New Live Quiz Session for ${linkedCourse.courseCode}`
                        : 'New Classroom Session'}
                    </h3>
                    {linkedCourse && (
                      <span className="rounded bg-teal-50 dark:bg-teal-950/60 px-2.5 py-0.5 text-xs font-semibold text-teal-800 dark:text-teal-200">
                        Auto-linked to {linkedCourse.courseCode}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Session Title *
                      </label>
                      <input
                        required
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="e.g., Week 6 Concept Check"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Class / Section (optional)
                      </label>
                      <input
                        value={newClassName}
                        onChange={(e) => setNewClassName(e.target.value)}
                        placeholder="e.g., Section A"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Subject / Course Code *
                      </label>
                      <input
                        required
                        value={newSubject}
                        onChange={(e) => setNewSubject(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Topic / Course Title *
                      </label>
                      <input
                        required
                        value={newTopic}
                        onChange={(e) => setNewTopic(e.target.value)}
                        placeholder="e.g., Market Feasibility & Cost Structure"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Educational Level
                      </label>
                      <select
                        value={newLevel}
                        onChange={(e) => setNewLevel(e.target.value as EducationalLevel)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {EDUCATIONAL_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                        Additional Learning Objective (optional)
                      </label>
                      <input
                        value={newObjective}
                        onChange={(e) => setNewObjective(e.target.value)}
                        placeholder="Optional custom objective"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  {/* Course CLO Pills when linkedCourse is loaded */}
                  {linkedCourse && linkedCourse.clos.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                        Targeted Course Learning Outcomes ({selectedCourseObjectives.length} selected)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {linkedCourse.clos.map((clo) => {
                          const label = `${clo.code}: ${
                            clo.shortDescription || clo.officialWording
                          }`.slice(0, 240);
                          const active = selectedCourseObjectives.includes(label);
                          return (
                            <button
                              key={clo.id}
                              type="button"
                              onClick={() =>
                                setSelectedCourseObjectives((prev) =>
                                  active ? prev.filter((x) => x !== label) : [...prev, label]
                                )
                              }
                              title={clo.officialWording}
                              className={`px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                                active
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {clo.code}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {questionBank.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
                        Pre-select Initial Questions from Bank (optional)
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 border border-slate-200 dark:border-slate-800 rounded-lg">
                        {questionBank.map((q) => {
                          const checked = selectedInitQIds.includes(q.id);
                          return (
                            <label
                              key={q.id}
                              className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer p-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedInitQIds((prev) =>
                                    checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                                  )
                                }
                                className="mt-0.5 accent-indigo-600"
                              />
                              <span className="line-clamp-2">
                                <strong>{q.subject}:</strong> {q.text}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newConfidenceEnabled}
                          onChange={(e) => setNewConfidenceEnabled(e.target.checked)}
                          className="accent-indigo-600"
                        />
                        <span>Enable optional 3-level student confidence selector</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newRequireAuthJoin}
                          onChange={(e) => setNewRequireAuthJoin(e.target.checked)}
                          className="accent-indigo-600"
                        />
                        <span>
                          Require verified Student Portal sign-in to join (links answers to enrolled student accounts)
                        </span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      {busyAction === 'create-session' ? 'Creating...' : 'Create & Open Lobby'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-3">
                {sessions.map((s) => {
                  const isConfirmingReset =
                    confirmSessionAction?.sessionId === s.id && confirmSessionAction.resetOnly;
                  const isConfirmingDelete =
                    confirmSessionAction?.sessionId === s.id && !confirmSessionAction.resetOnly;

                  return (
                    <div
                      key={s.id}
                      className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
                        activeSession?.id === s.id
                          ? 'border-indigo-400 dark:border-indigo-700'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                            {s.code}
                          </span>
                          <span>·</span>
                          <span>{s.state}</span>
                          <span>·</span>
                          <span>{s.subject}</span>
                          <span>·</span>
                          <span>{s.topic}</span>
                          {s.requireAuthenticatedJoin && (
                            <>
                              <span>·</span>
                              <span className="text-teal-700 dark:text-teal-300 font-semibold">
                                Verified Join
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {s.title}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSessionId(s.id);
                            selectTab('live');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg cursor-pointer"
                        >
                          Open Live
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSessionId(s.id);
                            selectTab('analytics');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                        >
                          Analytics
                        </button>
                        <Link
                          to={`/present/${s.id}`}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                        >
                          Present
                        </Link>

                        {isConfirmingReset ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs">
                            <span className="font-semibold text-amber-900 dark:text-amber-200">
                              Clear responses?
                            </span>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleResetOrDeleteSession(s, true)}
                              className="rounded bg-amber-600 px-2 py-0.5 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                            >
                              Reset
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSessionAction(null)}
                              className="px-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 text-xs">
                            <span className="font-semibold text-rose-800 dark:text-rose-200">
                              Delete session?
                            </span>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleResetOrDeleteSession(s, false)}
                              className="rounded bg-rose-600 px-2 py-0.5 text-white font-semibold hover:bg-rose-700 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSessionAction(null)}
                              className="px-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              title="Clear live participants and responses"
                              aria-label={`Reset session ${s.title}`}
                              onClick={() =>
                                setConfirmSessionAction({ sessionId: s.id, resetOnly: true })
                              }
                              className="p-1.5 text-slate-500 hover:text-amber-700 dark:hover:text-amber-400 rounded cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Delete classroom session"
                              aria-label={`Delete session ${s.title}`}
                              onClick={() =>
                                setConfirmSessionAction({ sessionId: s.id, resetOnly: false })
                              }
                              className="p-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. LIVE CLASSROOM */}
          {activeTab === 'live' &&
            (activeSession ? (
              <LiveClassroomPanel
                session={activeSession}
                publicState={publicState}
                questions={sessionQuestions}
                participants={participants}
                onTransition={handleTransition}
                onReorderOrDelete={handleReorderOrDeleteQuestion}
                onToggleApproveQuestion={handleToggleApproveQuestion}
                onRefresh={() => loadActiveSessionDetail(activeSession.id)}
                onNavigateTab={(t) => selectTab(t as DashboardTab)}
                busyAction={busyAction}
              />
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Create a classroom session first.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(true);
                    selectTab('sessions');
                  }}
                  className="px-4 py-2 text-sm font-medium text-white bg-indigo-700 rounded-lg cursor-pointer"
                >
                  Go to Classroom Sessions
                </button>
              </div>
            ))}

          {/* 4. CREATE ASSESSMENT */}
          {activeTab === 'create' && (
            <AssessmentCreatorPanel
              activeSession={activeSession}
              getAuthHeaders={getTeacherAuthHeaders}
              onSaveQuestion={handleSaveQuestion}
            />
          )}

          {/* 5. QUESTION BANK */}
          {activeTab === 'bank' && (
            <QuestionBankPanel
              questions={questionBank}
              activeSession={activeSession}
              activeSessionQuestionIds={sessionQuestions.map((q) => q.id)}
              onAddToSession={async (q) => {
                if (!activeSession) return;
                const headers = await getTeacherAuthHeaders();
                const res = await fetch(`/api/sessions/${activeSession.id}/questions`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', ...headers },
                  body: JSON.stringify(q),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Unable to add question.');
                setSessionQuestions(data.questions ?? []);
              }}
              onDuplicateQuestion={async (q) => {
                const copy: DiagnosticQuestion = {
                  ...q,
                  id: `q-copy-${Date.now().toString(36)}`,
                  version: q.version + 1,
                  sourceType: 'teacher',
                  text: `${q.text} (Copy)`,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
                await handleSaveQuestion(copy, false);
              }}
              onDeleteQuestion={handleDeleteBankQuestion}
            />
          )}

          {/* 6 & 7. LEARNING ANALYTICS & STUDENT INSIGHTS */}
          {(activeTab === 'analytics' || activeTab === 'students') &&
            (activeSession ? (
              <AnalyticsAndStudentsPanel
                view={activeTab}
                session={activeSession}
                report={analyticsReport}
                selectedStudentId={selectedStudentId}
                onSelectStudent={setSelectedStudentId}
                onJumpToStudent={(participantId) => {
                  setSelectedStudentId(participantId);
                  selectTab('students');
                }}
                onStartIntervention={(summary) => {
                  setPreselectedMisconception(summary);
                  selectTab('interventions');
                }}
                getAuthHeaders={getTeacherAuthHeaders}
              />
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
                Create or select a classroom session to inspect analytics.
              </div>
            ))}

          {/* 8. INTERVENTIONS */}
          {activeTab === 'interventions' &&
            (activeSession ? (
              <InterventionsPanel
                session={activeSession}
                report={analyticsReport}
                preselectedMisconception={preselectedMisconception}
                getAuthHeaders={getTeacherAuthHeaders}
                onInterventionRegistered={async (publishQuestionId) => {
                  await loadActiveSessionDetail(activeSession.id);
                  if (publishQuestionId) {
                    await handleTransition('QUESTION_ACTIVE', publishQuestionId);
                    selectTab('live');
                  } else {
                    await loadAnalytics(activeSession.id);
                  }
                }}
              />
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
                Create or select a classroom session to launch interventions.
              </div>
            ))}

          {/* 9. SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
                <div>
                  <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
                    Workspace Preferences &amp; Privacy
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Configure appearance, interface language, and educator account session settings.
                  </p>
                </div>

                {/* Theme Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Appearance Theme
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Switch between crisp Light mode and low-glare Deep Navy Dark mode.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Moon className="w-4 h-4 text-indigo-700" />
                    )}
                    <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>
                </div>

                {/* Language / RTL */}
                <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="max-w-lg">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                      <span>Interface Language &amp; Text Direction</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Supports English, French, and Arabic with automatic RTL layout direction.
                    </p>
                  </div>
                  <select
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as AppLocale)}
                    className="px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="en">English (LTR)</option>
                    <option value="fr">Français (LTR)</option>
                    <option value="ar">العربية (RTL Layout)</option>
                  </select>
                </div>

                {/* Privacy & Retention */}
                <div className="py-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>Data Minimization &amp; Student Privacy</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Presentation Mode displays strictly aggregate class statistics — never student
                    names beside wrong answers. AI learning insights transmit only anonymized
                    misconception counts. Formative live quiz responses remain separated from
                    official summative course grades unless explicitly configured in Course Attainment Policy.
                  </p>
                </div>

                {/* Account Actions */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Active session identity: <strong>{teacherDisplayName}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOutAll()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
