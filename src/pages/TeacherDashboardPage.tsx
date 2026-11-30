import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  FilePlus2,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Play,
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
import { EmptyState, Overline, PageHeader, SectionCard, SelectField, StatCard, cn } from '../design/components';
import { AuthLayout } from '../design/shell/AuthLayout';
import { AppShell, SidebarUser, type NavGroup } from '../design/shell/AppShell';
import { Badge } from '../design/ui/Badge';
import { Button } from '../design/ui/Button';
import { Input } from '../design/ui/Input';
import { Tabs } from '../design/ui/Tabs';
import { useT } from '../i18n/t';
import { LiveClassroomPanel } from '../components/teacher/LiveClassroomPanel';
import { AssessmentCreatorPanel } from '../components/teacher/AssessmentCreatorPanel';
import { QuestionBankPanel } from '../components/teacher/QuestionBankPanel';
import { AnalyticsAndStudentsPanel } from '../components/teacher/AnalyticsAndStudentsPanel';
import { InterventionsPanel } from '../components/teacher/InterventionsPanel';
import { useApp, type AppLocale } from '../context/AppContext';
import { DEMO_PRESETS } from '../data/curatedQuestions';
import {
  deleteSessionFromFirestore,
  loadTeacherQuestionBankFirestore,
  persistSessionToFirestore,
  saveQuestionToBankFirestore,
} from '../lib/firestoreSync';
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

const NAV_ITEMS: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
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

/** Session state → status badge (presentational). */
const SESSION_STATE_BADGE: Record<SessionState, { label: string; tone: 'neutral' | 'formative' | 'attained' | 'partial' | 'accent' | 'not-graded' }> = {
  CREATED: { label: 'Draft', tone: 'neutral' },
  LOBBY: { label: 'Lobby open', tone: 'formative' },
  QUESTION_ACTIVE: { label: 'Question live', tone: 'attained' },
  QUESTION_CLOSED: { label: 'Submissions closed', tone: 'partial' },
  RESULTS: { label: 'Results released', tone: 'accent' },
  COMPLETED: { label: 'Completed', tone: 'not-graded' },
};

const EDUCATIONAL_LEVELS: EducationalLevel[] = [
  'Primary school',
  'Middle school',
  'Secondary school',
  'University',
  'Vocational training',
  'Other',
];

export const TeacherDashboardPage: React.FC = () => {
  const {
    user,
    authReady,
    authError,
    isTeacherAuthenticated,
    isDemoTeacher,
    teacherDisplayName,
    signInWithGoogle,
    signOutAll,
    launchInteractiveDemo,
    getTeacherAuthHeaders,
    theme,
    toggleTheme,
    locale,
    setLocale,
  } = useApp();
  const t = useT();
  const navigate = useNavigate();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as DashboardTab) || 'overview';
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    NAV_ITEMS.some((n) => n.id === initialTab) ? initialTab : 'overview'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Core data
  const [sessions, setSessions] = useState<ClassroomSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    searchParams.get('session')
  );
  const [sessionQuestions, setSessionQuestions] = useState<DiagnosticQuestion[]>([]);
  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [publicState, setPublicState] = useState<PublicSessionState | null>(null);
  const [questionBank, setQuestionBank] = useState<DiagnosticQuestion[]>([]);
  const [analyticsMode, setAnalyticsMode] = useState<'live' | 'synthetic_demo'>('live');
  const [analyticsReport, setAnalyticsReport] = useState<ClassroomAnalyticsReport | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [preselectedMisconception, setPreselectedMisconception] =
    useState<ClassMisconceptionSummary | null>(null);

  // UI status
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [launchingPreset, setLaunchingPreset] = useState<string | null>(null);

  // Create Session Form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('Mathematics');
  const [newTopic, setNewTopic] = useState('Order of Operations');
  const [newLevel, setNewLevel] = useState<EducationalLevel>('Middle school');
  const [newClassName, setNewClassName] = useState('');
  const [newObjective, setNewObjective] = useState('');
  const [newConfidenceEnabled, setNewConfidenceEnabled] = useState(true);
  const [selectedInitQIds, setSelectedInitQIds] = useState<string[]>(['q-math-ops-1', 'q-math-ops-2']);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId]
  );

  const selectTab = useCallback(
    (tab: DashboardTab) => {
      setActiveTab(tab);
      setMobileMenuOpen(false);
      const next = new URLSearchParams(searchParams);
      next.set('tab', tab);
      if (activeSession?.id) next.set('session', activeSession.id);
      setSearchParams(next, { replace: true });
    },
    [activeSession?.id, searchParams, setSearchParams]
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
          return list[0]?.id ?? null;
        });
      }

      let combinedBank: DiagnosticQuestion[] = [];
      if (bankRes.ok) {
        const bankData = await bankRes.json();
        combinedBank = (bankData.questions ?? []) as DiagnosticQuestion[];
      }

      // Merge Google-signed-in teacher's persisted Firestore question bank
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
  }, [getTeacherAuthHeaders, isTeacherAuthenticated, user]);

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

  // Load analytics when viewing analytics / students / interventions / overview
  const loadAnalytics = useCallback(
    async (sessionId: string, mode: 'live' | 'synthetic_demo') => {
      if (!isTeacherAuthenticated) return;
      try {
        const headers = await getTeacherAuthHeaders();
        const res = await fetch(`/api/sessions/${sessionId}/analytics?mode=${mode}`, { headers });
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
      void loadAnalytics(activeSession.id, analyticsMode);
    }
  }, [activeSession?.id, analyticsMode, loadAnalytics]);

  // Subscribe to real-time SSE updates for active session
  useEffect(() => {
    if (!activeSession?.id || !isTeacherAuthenticated) return;
    const es = new EventSource(`/api/sessions/${activeSession.id}/stream`);
    es.onmessage = (evt) => {
      try {
        const pub = JSON.parse(evt.data) as PublicSessionState;
        setPublicState(pub);
        void loadActiveSessionDetail(activeSession.id);
        if (analyticsMode === 'live') {
          void loadAnalytics(activeSession.id, 'live');
        }
      } catch {
        // ignore heartbeat/parse errors
      }
    };
    return () => es.close();
  }, [activeSession?.id, analyticsMode, isTeacherAuthenticated, loadActiveSessionDetail, loadAnalytics]);

  // Handlers
  const handleLaunchPreset = async (presetId: string) => {
    setLaunchingPreset(presetId);
    setBannerError(null);
    try {
      const created = await launchInteractiveDemo(presetId);
      if (created) {
        setActiveSessionId(created.id);
        await loadWorkspace();
        selectTab('live');
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to launch demo classroom.');
    } finally {
      setLaunchingPreset(null);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('create-session');
    setBannerError(null);
    try {
      const headers = await getTeacherAuthHeaders();
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: newTitle.trim(),
          subject: newSubject.trim(),
          topic: newTopic.trim(),
          educationalLevel: newLevel,
          className: newClassName.trim(),
          learningObjectives: newObjective.trim() ? [newObjective.trim()] : [],
          confidenceEnabled: newConfidenceEnabled,
          questionIds: selectedInitQIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create classroom session.');

      const createdSession = data.session as ClassroomSession;
      if (user && user.emailVerified) {
        void persistSessionToFirestore(createdSession).catch((err) =>
          console.warn('Firestore session sync skipped:', err)
        );
      }

      setSessions((prev) => [createdSession, ...prev]);
      setActiveSessionId(createdSession.id);
      setShowCreateForm(false);
      setNewTitle('');
      setNewClassName('');
      setNewObjective('');
      selectTab('live');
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
    const bankRes = await fetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(question),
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
      await loadWorkspace();
      if (resetOnly && activeSession?.id === session.id) {
        await loadActiveSessionDetail(session.id);
        await loadAnalytics(session.id, analyticsMode);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update session.');
    } finally {
      setBusyAction(null);
    }
  };

  // =========================================================================
  // AUTH GATE (When neither Google Teacher nor Interactive Demo is active)
  // =========================================================================
  if (!authReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-page">
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="size-4 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden />
          {t('Initializing educator workspace...')}
        </div>
      </div>
    );
  }

  if (!isTeacherAuthenticated) {
    return (
      <AuthLayout
        audience={t('Live Studio')}
        aside={
          <>
            <Overline className="text-teal-200">{t('Launch an Interactive Live Demo (No Sign-In Required)')}</Overline>
            <p className="mt-2 text-sm leading-6 text-indigo-200">
              {t(
                'Starts a real multi-device classroom with a live QR code, real-time question broadcasting, Gemini distractors, and an isolated 16-student synthetic dataset for analytics exploration.',
              )}
            </p>
            <div className="mt-6 space-y-2.5">
              {DEMO_PRESETS.map((preset) => (
                <div key={preset.id} className="rounded-[12px] border border-white/10 bg-white/5 p-4">
                  <p className="m-0 text-xs font-semibold text-teal-200">{preset.label}</p>
                  <p className="m-0 mt-1 text-sm font-semibold text-white">{preset.title}</p>
                  <button
                    type="button"
                    disabled={launchingPreset !== null}
                    onClick={() => void handleLaunchPreset(preset.id)}
                    className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-control bg-white px-3 text-[13px] font-medium text-brand-ink transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Play className="size-3.5" aria-hidden />
                    {launchingPreset === preset.id ? t('Launching...') : t('Launch Demo Classroom')}
                  </button>
                </div>
              ))}
            </div>
          </>
        }
      >
        <Overline>{t('Module A · Learning Intelligence')}</Overline>
        <h1 className="m-0 mt-2 text-2xl font-semibold tracking-tight text-ink">{t('Educator Workspace')}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          {t(
            'Sign in with your Google teacher account to persist your classroom sessions and reusable diagnostic question bank in Firebase Firestore, or immediately launch an interactive live demo session.',
          )}
        </p>
        {(authError || bannerError) && (
          <div role="alert" className="mt-5 rounded-control border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
            {authError || bannerError}
          </div>
        )}
        <div className="mt-6 space-y-2.5">
          <Button variant="primary" size="lg" className="w-full" onClick={() => void signInWithGoogle()}>
            <LogIn aria-hidden />
            {t('Sign in with Google')}
          </Button>
          <Link
            to="/join"
            className="inline-flex h-10 w-full items-center justify-center rounded-control border border-line bg-surface px-4 text-[15px] font-medium text-ink transition-colors hover:bg-hover"
          >
            {t('Joining as a Student instead?')}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  // =========================================================================
  // AUTHENTICATED LIVE STUDIO SHELL (shared ConceptLens AppShell)
  // =========================================================================
  const navGroups: Array<{ label: string; ids: DashboardTab[] }> = [
    { label: t('Classroom'), ids: ['overview', 'sessions', 'live'] },
    { label: t('Content'), ids: ['create', 'bank'] },
    { label: t('Insights'), ids: ['analytics', 'students', 'interventions'] },
  ];
  const navFor = (id: DashboardTab) => {
    const item = NAV_ITEMS.find((n) => n.id === id)!;
    const Icon = item.icon;
    return {
      id,
      label: t(item.label),
      icon: <Icon />,
      active: activeTab === id,
      onSelect: () => selectTab(id),
      badge:
        id === 'live' && activeSession && (activeSession.state === 'LOBBY' || activeSession.state === 'QUESTION_ACTIVE') ? (
          <span className="size-2 rounded-full bg-attained ring-4 ring-attained/15" aria-label={t('Live')} />
        ) : undefined,
    };
  };

  const studioNav: NavGroup[] = [
    {
      label: t('Workspace'),
      items: [
        {
          id: 'professor-portal',
          label: t('Professor Portal'),
          icon: <ArrowLeft />,
          onSelect: () => navigate('/professor'),
        },
      ],
    },
    ...navGroups.map((g) => ({ label: g.label, items: g.ids.map(navFor) })),
    { label: t('Account'), items: [navFor('settings')] },
  ];

  return (
    <AppShell
      portalLabel={t('Live Studio')}
      homeHref="/professor"
      nav={studioNav}
      sidebarTop={
        sessions.length > 0 ? (
          <label className="block space-y-1.5">
            <span className="block text-overline font-semibold tracking-[0.08em] text-faint uppercase">{t('Active Classroom')}</span>
            <SelectField value={activeSession?.id ?? ''} onChange={(e) => setActiveSessionId(e.target.value)} className="w-full">
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.code})
                </option>
              ))}
            </SelectField>
          </label>
        ) : undefined
      }
      sidebarFooter={
        <div className="space-y-3">
          {isDemoTeacher && (
            <Button variant="outline" size="sm" className="w-full" onClick={() => void signInWithGoogle()}>
              <LogIn aria-hidden />
              {t('Sign in with Google')}
            </Button>
          )}
          <SidebarUser
            name={teacherDisplayName}
            subtitle={isDemoTeacher ? t('Interactive Demo Mode') : t('Signed-in Educator')}
            onSignOut={() => void signOutAll()}
          />
        </div>
      }
      topbarLeft={
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden font-semibold text-ink sm:inline">{t('Live Studio')}</span>
          <span className="hidden text-faint sm:inline" aria-hidden>
            /
          </span>
          <span className="truncate text-muted">{t(NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? '')}</span>
          {activeSession && (
            <span className="ml-1 hidden md:inline-flex">
              <Badge tone="formative" className="font-mono">
                {activeSession.code}
              </Badge>
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-6">
          {bannerError && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-card border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
              <span>{bannerError}</span>
              <Button variant="ghost" size="sm" onClick={() => setBannerError(null)} className="text-danger">
                {t('Dismiss')}
              </Button>
            </div>
          )}


          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <PageHeader
                eyebrow={t('Live Studio')}
                title={t('Learning Intelligence Overview')}
                description={t('Manage live diagnostic classrooms, uncover student reasoning pathways, and verify instructional impact.')}
                actions={
                  <Button
                    variant="primary"
                    onClick={() => {
                      setShowCreateForm(true);
                      selectTab('sessions');
                    }}
                  >
                    <Plus className="size-4" aria-hidden />
                    <span>{t('New Classroom Session')}</span>
                  </Button>
                }
              />

              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label={t('Classroom Sessions')}
                  value={sessions.length}
                  icon={<FolderKanban />}
                  tone="accent"
                  hint={t('{n} active or open', { n: sessions.filter((s) => s.state !== 'COMPLETED').length })}
                />
                <StatCard
                  label={t('Joined Students')}
                  value={participants.length}
                  icon={<Users />}
                  tone="formative"
                  hint={t('In selected live session')}
                />
                <StatCard
                  label={t('Reusable Bank')}
                  value={questionBank.length}
                  icon={<BookOpen />}
                  tone="neutral"
                  hint={t('Diagnostic questions available')}
                />
                <StatCard
                  label={t('Live Accuracy')}
                  value={
                    analyticsReport &&
                    analyticsReport.datasetSource === 'live' &&
                    analyticsReport.overallAccuracyPercent !== null
                      ? `${analyticsReport.overallAccuracyPercent}%`
                      : '—'
                  }
                  icon={<Target />}
                  tone="attained"
                  hint={t('Live responses only')}
                />
              </div>

              {activeSession ? (
                <section className="rounded-card border border-line bg-surface shadow-raise">
                  <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Overline>{t('Current Active Session')}</Overline>
                        <Badge size="sm" tone="formative" className="font-mono">{activeSession.code}</Badge>
                        <Badge size="sm" tone={SESSION_STATE_BADGE[activeSession.state].tone}>
                          {t(SESSION_STATE_BADGE[activeSession.state].label)}
                        </Badge>
                      </div>
                      <h2 className="m-0 truncate text-lg font-semibold text-ink">{activeSession.title}</h2>
                      <p className="m-0 text-sm text-muted">
                        {activeSession.subject} · {activeSession.topic} · {activeSession.educationalLevel}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="primary" onClick={() => selectTab('live')}>
                        <Radio className="size-4" aria-hidden />
                        <span>{t('Open Live Controls')}</span>
                      </Button>
                      <Button variant="outline" onClick={() => selectTab('analytics')}>
                        <BarChart3 className="size-4" aria-hidden />
                        <span>{t('Inspect Analytics')}</span>
                      </Button>
                      <Link
                        to={`/present/${activeSession.id}`}
                        className="inline-flex h-9 items-center gap-2 rounded-control bg-subtle px-3.5 text-sm font-medium text-ink transition-colors hover:bg-active"
                      >
                        <Presentation className="size-4" aria-hidden />
                        <span>{t('Projector')}</span>
                      </Link>
                    </div>
                  </div>
                </section>
              ) : (
                <EmptyState
                  icon={<FolderKanban />}
                  title={loading ? t('Loading sessions...') : t('No classroom sessions created yet')}
                  description={t('Create a new diagnostic classroom session or launch one of the curated subject demonstrations below.')}
                />
              )}

              {/* Quick Demo Presets */}
              <SectionCard
                title={t('Curated Subject Demo Presets')}
                description={t('Launch a ready-to-present live session with pre-validated diagnostic distractors in one click.')}
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {DEMO_PRESETS.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex flex-col justify-between gap-4 rounded-card border border-line bg-subtle/40 p-4 transition-colors hover:border-line-strong"
                    >
                      <div className="space-y-1">
                        <Badge size="sm" tone="accent">{preset.label}</Badge>
                        <p className="m-0 pt-1 text-sm font-semibold text-ink">{preset.title}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={launchingPreset !== null}
                        onClick={() => void handleLaunchPreset(preset.id)}
                      >
                        <Play className="size-3.5" aria-hidden />
                        <span>{launchingPreset === preset.id ? t('Starting...') : t('Launch Preset')}</span>
                      </Button>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}

          {/* 2. CLASSROOM SESSIONS */}
          {activeTab === 'sessions' && (
            <div className="space-y-6">
              <PageHeader
                eyebrow={t('Classroom')}
                title={t('Classroom Sessions')}
                description={t('Create classrooms with short join codes, reopen sessions, or reset live demo responses cleanly.')}
                actions={
                  <Button variant={showCreateForm ? 'outline' : 'primary'} onClick={() => setShowCreateForm((v) => !v)}>
                    <Plus className="size-4" aria-hidden />
                    <span>{showCreateForm ? t('Close Form') : t('Create Classroom Session')}</span>
                  </Button>
                }
              />

              {showCreateForm && (
                <form onSubmit={(e) => void handleCreateSession(e)}>
                  <SectionCard title={t('New Classroom Session')} padded={false}>
                    <div className="space-y-5 p-5">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-medium text-ink">{t('Session Title')}</span>
                          <Input
                            required
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            placeholder={t('e.g., Grade 8 Algebra Warm-Up')}
                          />
                        </label>
                        <label className="block space-y-1.5">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="text-[13px] font-medium text-ink">{t('Class Name')}</span>
                            <span className="text-xs text-faint">{t('Optional')}</span>
                          </span>
                          <Input
                            value={newClassName}
                            onChange={(e) => setNewClassName(e.target.value)}
                            placeholder={t('e.g., Section 8B')}
                          />
                        </label>
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-medium text-ink">{t('Subject')}</span>
                          <Input required value={newSubject} onChange={(e) => setNewSubject(e.target.value)} />
                        </label>
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-medium text-ink">{t('Topic')}</span>
                          <Input required value={newTopic} onChange={(e) => setNewTopic(e.target.value)} />
                        </label>
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-medium text-ink">{t('Educational Level')}</span>
                          <SelectField
                            className="w-full"
                            value={newLevel}
                            onChange={(e) => setNewLevel(e.target.value as EducationalLevel)}
                          >
                            {EDUCATIONAL_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {t(lvl)}
                              </option>
                            ))}
                          </SelectField>
                        </label>
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-medium text-ink">{t('Primary Learning Objective')}</span>
                          <Input
                            value={newObjective}
                            onChange={(e) => setNewObjective(e.target.value)}
                            placeholder={t('Optional learning objective')}
                          />
                        </label>
                      </div>

                      <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
                        <legend className="flex w-full items-baseline justify-between gap-2 p-0">
                          <span className="text-[13px] font-medium text-ink">{t('Pre-select Initial Questions from Bank')}</span>
                          <span className="text-xs text-faint tabular-nums">
                            {t('{n} selected', { n: selectedInitQIds.length })}
                          </span>
                        </legend>
                        <div className="scroll-thin grid max-h-44 grid-cols-1 gap-1 overflow-y-auto rounded-control border border-line p-1.5 md:grid-cols-2">
                          {questionBank.map((q) => {
                            const checked = selectedInitQIds.includes(q.id);
                            return (
                              <label
                                key={q.id}
                                className={cn(
                                  'flex cursor-pointer items-start gap-2 rounded-[8px] p-2 text-xs text-muted transition-colors',
                                  checked ? 'bg-accent-soft text-ink' : 'hover:bg-hover',
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedInitQIds((prev) =>
                                      checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                                    )
                                  }
                                  className="mt-0.5 size-3.5 accent-[var(--ui-accent)]"
                                />
                                <span className="line-clamp-2">
                                  <strong className="font-semibold text-ink">{q.subject}:</strong> {q.text}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    </div>

                    <div className="flex flex-col gap-3 border-t border-line bg-subtle/40 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
                        <input
                          type="checkbox"
                          checked={newConfidenceEnabled}
                          onChange={(e) => setNewConfidenceEnabled(e.target.checked)}
                          className="size-4 accent-[var(--ui-accent)]"
                        />
                        <span>{t('Enable optional 3-level student confidence selector')}</span>
                      </label>
                      <Button type="submit" variant="primary" disabled={busyAction !== null}>
                        {busyAction === 'create-session' ? t('Creating...') : t('Create & Open Lobby')}
                      </Button>
                    </div>
                  </SectionCard>
                </form>
              )}

              {sessions.length === 0 ? (
                <EmptyState
                  icon={<FolderKanban />}
                  title={loading ? t('Loading sessions...') : t('No classroom sessions created yet')}
                  description={t('Create a new diagnostic classroom session or launch one of the curated subject demonstrations below.')}
                />
              ) : (
                <ul className="m-0 list-none space-y-3 p-0">
                  {sessions.map((s) => {
                    const isActive = activeSession?.id === s.id;
                    const badge = SESSION_STATE_BADGE[s.state];
                    return (
                      <li
                        key={s.id}
                        className={cn(
                          'flex flex-col gap-4 rounded-card border bg-surface p-4 shadow-raise sm:p-5 md:flex-row md:items-center md:justify-between',
                          isActive ? 'border-accent/40 ring-1 ring-accent/20' : 'border-line',
                        )}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge size="sm" tone="formative" className="font-mono">{s.code}</Badge>
                            <Badge size="sm" tone={badge.tone}>
                              {(s.state === 'LOBBY' || s.state === 'QUESTION_ACTIVE') && (
                                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                              )}
                              {t(badge.label)}
                            </Badge>
                            {s.isDemo && <Badge size="sm" tone="partial">{t('Demo')}</Badge>}
                            {isActive && <Badge size="sm" tone="accent">{t('Selected')}</Badge>}
                          </div>
                          <h3 className="m-0 truncate text-[15px] font-semibold text-ink">{s.title}</h3>
                          <p className="m-0 truncate text-xs text-muted">
                            {s.subject} · {s.topic}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setActiveSessionId(s.id);
                              selectTab('live');
                            }}
                          >
                            <Radio className="size-3.5" aria-hidden />
                            <span>{t('Open Live')}</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setActiveSessionId(s.id);
                              selectTab('analytics');
                            }}
                          >
                            {t('Analytics')}
                          </Button>
                          <Link
                            to={`/present/${s.id}`}
                            className="inline-flex h-8 items-center rounded-control border border-line bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:bg-hover"
                          >
                            {t('Present')}
                          </Link>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title={t('Clear live participants and responses')}
                            aria-label={t('Clear live participants and responses')}
                            onClick={() => void handleResetOrDeleteSession(s, true)}
                            className="hover:text-partial"
                          >
                            <RotateCcw />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title={t('Delete classroom session')}
                            aria-label={t('Delete classroom session')}
                            onClick={() => void handleResetOrDeleteSession(s, false)}
                            className="hover:text-gap"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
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
                onNavigateTab={(tab) => selectTab(tab as DashboardTab)}
                busyAction={busyAction}
              />
            ) : (
              <EmptyState
                icon={<Radio />}
                title={t('Create a classroom session or launch a demo preset first.')}
                action={
                  <Button variant="primary" onClick={() => selectTab('sessions')}>
                    {t('Go to Classroom Sessions')}
                  </Button>
                }
              />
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
            />
          )}

          {/* 6 & 7. LEARNING ANALYTICS & STUDENT INSIGHTS */}
          {(activeTab === 'analytics' || activeTab === 'students') &&
            (activeSession ? (
              <AnalyticsAndStudentsPanel
                view={activeTab}
                session={activeSession}
                report={analyticsReport}
                analyticsMode={analyticsMode}
                onChangeMode={setAnalyticsMode}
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
              <EmptyState icon={<BarChart3 />} title={t('Create or select a classroom session to inspect analytics.')} />
            ))}

          {/* 8. INTERVENTIONS */}
          {activeTab === 'interventions' &&
            (activeSession ? (
              <InterventionsPanel
                session={activeSession}
                report={analyticsReport}
                analyticsMode={analyticsMode}
                onChangeMode={setAnalyticsMode}
                preselectedMisconception={preselectedMisconception}
                getAuthHeaders={getTeacherAuthHeaders}
                onInterventionRegistered={async (publishQuestionId) => {
                  await loadActiveSessionDetail(activeSession.id);
                  if (publishQuestionId) {
                    await handleTransition('QUESTION_ACTIVE', publishQuestionId);
                    selectTab('live');
                  } else {
                    await loadAnalytics(activeSession.id, analyticsMode);
                  }
                }}
              />
            ) : (
              <EmptyState icon={<Target />} title={t('Create or select a classroom session to launch interventions.')} />
            ))}

          {/* 9. SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <PageHeader
                eyebrow={t('Account')}
                title={t('Workspace Preferences & Privacy')}
                description={t('Configure appearance, interface language, and educator account session settings.')}
              />

              <div className="grid gap-5 md:grid-cols-2">
                <SectionCard title={t('Appearance & Interface Language')}>
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="m-0 text-sm font-medium text-ink">{t('Theme')}</p>
                        <p className="m-0 text-xs text-muted">{t('Switch between crisp Light mode and low-glare Deep Navy Dark mode.')}</p>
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
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
                      <div className="min-w-0 max-w-sm">
                        <p className="m-0 flex items-center gap-1.5 text-sm font-medium text-ink">
                          <Globe className="size-4 text-muted" aria-hidden />
                          {t('Interface Language & Text Direction')}
                        </p>
                        <p className="m-0 text-xs leading-5 text-muted">
                          {t('Supports English, French, and Arabic (RTL layout). Note: The official 30-item O*NET® Mini Interest Profiler items remain in validated English per CC BY-ND 4.0 licensing.')}
                        </p>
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

                <SectionCard
                  title={
                    <span className="inline-flex items-center gap-2">
                      <ShieldCheck className="size-4 text-attained" aria-hidden />
                      {t('Data Minimization & Student Privacy')}
                    </span>
                  }
                >
                  <p className="m-0 text-sm leading-6 text-muted">
                    {t('Students join live classrooms without passwords, email addresses, or tracking profiles. Presentation Mode displays strictly aggregate class statistics — never student names beside wrong answers. AI learning insights transmit only anonymized misconception counts. Career orientation results stay private in students’ local browser storage by default and are never linked to classroom errors.')}
                  </p>
                </SectionCard>
              </div>

              <SectionCard title={t('Educator Account')}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 text-sm text-muted">
                    {t('Active session identity')}: <strong className="font-semibold text-ink">{teacherDisplayName}</strong>
                    {isDemoTeacher && (
                      <Badge size="sm" tone="partial" className="ml-2">
                        {t('Interactive Demo Mode')}
                      </Badge>
                    )}
                  </div>
                  <Button variant="outline" className="text-gap" onClick={() => void signOutAll()}>
                    <LogOut className="size-4" aria-hidden />
                    <span>{isDemoTeacher ? t('Exit Demo Mode') : t('Sign Out')}</span>
                  </Button>
                </div>
              </SectionCard>
            </div>
          )}
      </div>
    </AppShell>
  );
};
