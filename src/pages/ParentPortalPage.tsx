import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  HeartHandshake,
  KeyRound,
  LogOut,
  MessageSquare,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { TopNav } from '../components/TopNav';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import { roundDisplay } from '../lib/outcomeEngine';
import type { ParentGuardianPublic, PublicInstitutionDirectoryItem } from '../types/rbac';
import type { EnrolledCourseCard, StudentWorkspaceData } from './StudentPortalPage';

interface LinkedChildBundle {
  student: {
    userId: string;
    studentId: string;
    firstName: string;
    lastName: string;
    gradeLevel?: string;
    homeroom?: string;
  };
  courses: EnrolledCourseCard[];
  courseWorkspaces: StudentWorkspaceData[];
}

interface ParentOverviewResponse {
  guardian: ParentGuardianPublic;
  children: LinkedChildBundle[];
}

export const ParentPortalPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const {
    parentIdentity,
    isParentAuthenticated,
    signInParent,
    signOutParent,
    getParentAuthHeaders,
  } = useApp();
  const { t } = useI18n();

  // Sign-in state
  const [institutions, setInstitutions] = useState<PublicInstitutionDirectoryItem[]>([]);
  const [selectedInstitutionId, setSelectedInstitutionId] = useState('');
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Authenticated overview state
  const [overview, setOverview] = useState<ParentOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedChildUserId, setSelectedChildUserId] = useState<string>('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');

  useEffect(() => {
    fetch('/api/public/institutions')
      .then((r) => (r.ok ? r.json() : { institutions: [] }))
      .then((data) => {
        const all = (
          Array.isArray(data) ? data : data.institutions || []
        ) as PublicInstitutionDirectoryItem[];
        const parentEnabled = all.filter((i) => i.parentPortalEnabled);
        const list = parentEnabled.length > 0 ? parentEnabled : all;
        setInstitutions(list);

        const paramCode = (searchParams.get('school') || searchParams.get('inst') || '')
          .trim()
          .toUpperCase();
        if (paramCode) {
          const found = list.find(
            (i) =>
              i.shortCode.toUpperCase() === paramCode ||
              i.id.toUpperCase() === paramCode
          );
          if (found) {
            setSelectedInstitutionId(found.id);
            return;
          }
        }
        if (list.length === 1) {
          setSelectedInstitutionId(list[0].id);
        }
      })
      .catch(() => {});
  }, [searchParams]);

  const loadParentOverview = useCallback(async () => {
    if (!isParentAuthenticated) return;
    setLoading(true);
    setLoadError(null);
    try {
      const headers = getParentAuthHeaders();
      let res = await fetch('/api/parent/overview', { headers });
      if (res.status === 404) {
        res = await fetch('/api/parent/children', { headers });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load your family progress overview.');
      }
      const payload = (data.overview ?? data) as ParentOverviewResponse;
      setOverview(payload);

      const kids = payload.children || [];
      if (kids.length > 0) {
        const activeKid =
          kids.find((k) => k.student.userId === selectedChildUserId) || kids[0];
        setSelectedChildUserId(activeKid.student.userId);
        if (activeKid.courseWorkspaces.length > 0) {
          const hasCourse = activeKid.courseWorkspaces.some(
            (cw) => cw.course.id === selectedCourseId
          );
          if (!hasCourse) {
            setSelectedCourseId(activeKid.courseWorkspaces[0].course.id);
          }
        }
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Connection interrupted while loading family progress.'
      );
    } finally {
      setLoading(false);
    }
  }, [isParentAuthenticated, getParentAuthHeaders, selectedChildUserId, selectedCourseId]);

  useEffect(() => {
    void loadParentOverview();
  }, [loadParentOverview]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    try {
      const inst = institutions.find((i) => i.id === selectedInstitutionId);
      await signInParent({
        institutionId: selectedInstitutionId || undefined,
        institutionShortCode: inst?.shortCode || undefined,
        accessCodeId: accessCodeInput.trim().toUpperCase(),
        passcode: passcodeInput,
      });
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Invalid guardian access code or passcode.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeChild = useMemo(
    () =>
      overview?.children.find((c) => c.student.userId === selectedChildUserId) ??
      overview?.children[0] ??
      null,
    [overview?.children, selectedChildUserId]
  );

  const activeWorkspace = useMemo(() => {
    if (!activeChild) return null;
    return (
      activeChild.courseWorkspaces.find((cw) => cw.course.id === selectedCourseId) ??
      activeChild.courseWorkspaces[0] ??
      null
    );
  }, [activeChild, selectedCourseId]);

  // =========================================================================
  // UNAUTHENTICATED PARENT / GUARDIAN SIGN-IN
  // =========================================================================
  if (!isParentAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />

        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
              <div className="mb-6">
                <BrandLogo variant="horizontal" size="sm" />
                <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  <HeartHandshake className="w-4 h-4" />
                  <span>Family &amp; Guardian Read-Only Access</span>
                </div>
                <h1 className="mt-1.5 font-display text-2xl font-bold text-[#1E1B4B] dark:text-white">
                  {t('parent.portalTitle')}
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('parent.portalSubtitle')}
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {institutions.length > 0 && (
                  <div>
                    <label
                      htmlFor="parent-inst-select"
                      className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      School / Institution
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                      <select
                        id="parent-inst-select"
                        value={selectedInstitutionId}
                        onChange={(e) => setSelectedInstitutionId(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      >
                        {institutions.length > 1 && (
                          <option value="">Select your child’s school…</option>
                        )}
                        {institutions.map((inst) => (
                          <option key={inst.id} value={inst.id}>
                            {inst.shortCode} — {inst.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="parent-code-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    {t('parent.accessCodeLabel')}
                  </label>
                  <input
                    id="parent-code-input"
                    type="text"
                    required
                    autoComplete="username"
                    value={accessCodeInput}
                    onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                    placeholder="PAR-XXXX-XXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="parent-passcode-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    {t('parent.passcodeLabel')}
                  </label>
                  <div className="relative">
                    <input
                      id="parent-passcode-input"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                      placeholder="Enter guardian passcode from school"
                      className="w-full px-3.5 pr-10 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((v) => !v)}
                      aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                      className="absolute right-2.5 top-2.5 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Guardian credentials are issued directly by your child’s school office.
                  </p>
                </div>

                {loginError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{submitting ? 'Signing in…' : t('parent.signInBtn')}</span>
                </button>
              </form>
            </div>

            {/* Warm Family Highlights */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Partnering with families around real learning
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Instead of a single opaque total score, ConceptLens helps parents see which
                      skills their child has mastered, how they improved after practice, and which
                      topics are coming up next.
                    </p>
                  </div>
                </div>

                <ul className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Released Tests &amp; Teacher Feedback:</strong> View published marks
                      and individualized teacher comments per question and rubric criterion.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <TrendingUp className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Plain-Language Strengths &amp; Practice Areas:</strong> Know exactly
                      which chapters or skills to encourage at home without heavy technical jargon.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Strict Student Privacy:</strong> Read-only access scoped exclusively
                      to your linked child(ren).
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED PARENT / GUARDIAN PORTAL
  // =========================================================================
  const strengths =
    activeWorkspace?.myOutcomes.filter(
      (o) =>
        o.meetsThresholdOnLatest === true ||
        (o.improvementDeltaPoints !== null && o.improvementDeltaPoints >= 10)
    ) ?? [];

  const practiceAreas =
    activeWorkspace?.learningGaps.filter((g) => g.type === 'below_threshold') ?? [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Guardian Header Banner */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                <HeartHandshake className="w-3.5 h-3.5" />
                <span>{parentIdentity?.relationship || 'Parent / Guardian'}</span>
              </span>
              <span className="text-xs text-slate-500">
                {parentIdentity?.institutionName}
              </span>
            </div>
            <h1 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#1E1B4B] dark:text-white">
              Welcome, {parentIdentity?.fullName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Read-only family learning summary • Showing published results and teacher feedback
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Summary</span>
            </button>

            <button
              type="button"
              onClick={() => void loadParentOverview()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => void signOutParent()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadParentOverview()}
              className="font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading && !overview && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
            Loading linked student progress…
          </div>
        )}

        {overview && overview.children.length === 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
            No active student profiles are currently linked to this guardian code. Contact your
            school office if this looks unexpected.
          </div>
        )}

        {activeChild && (
          <div className="space-y-6">
            {/* Child Selector (if multiple children) + Child Info Bar */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              {overview && overview.children.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 no-print">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 mr-1">
                    Linked Children:
                  </span>
                  {overview.children.map((child) => {
                    const isSelected = child.student.userId === activeChild.student.userId;
                    return (
                      <button
                        key={child.student.userId}
                        type="button"
                        onClick={() => {
                          setSelectedChildUserId(child.student.userId);
                          setSelectedCourseId(
                            child.courseWorkspaces[0]?.course.id || ''
                          );
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {child.student.firstName} {child.student.lastName}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                    {activeChild.student.firstName} {activeChild.student.lastName}
                  </h2>
                  <p className="text-xs text-slate-500 font-mono">
                    ID: {activeChild.student.studentId}
                    {activeChild.student.gradeLevel
                      ? ` • ${activeChild.student.gradeLevel}`
                      : ''}
                    {activeChild.student.homeroom
                      ? ` • Homeroom ${activeChild.student.homeroom}`
                      : ''}
                  </p>
                </div>

                {activeChild.courseWorkspaces.length > 0 && (
                  <div className="no-print">
                    <label htmlFor="parent-course-switcher" className="sr-only">
                      Select class or course
                    </label>
                    <select
                      id="parent-course-switcher"
                      value={activeWorkspace?.course.id || ''}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white"
                    >
                      {activeChild.courseWorkspaces.map((cw) => (
                        <option key={cw.course.id} value={cw.course.id}>
                          {cw.course.courseCode} — {cw.course.courseTitle} ({cw.course.ownerName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {!activeWorkspace ? (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                {activeChild.student.firstName} is not enrolled in any active classes with released
                records yet.
              </div>
            ) : (
              <div className="space-y-6">
                {/* Class Banner */}
                <div className="bg-indigo-950 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
                      {activeWorkspace.course.academicTerm} • Educator:{' '}
                      {activeWorkspace.course.ownerName}
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold">
                      {activeWorkspace.course.courseCode} — {activeWorkspace.course.courseTitle}
                    </h3>
                    <p className="text-xs text-indigo-200 mt-0.5">
                      Week {activeWorkspace.course.currentWeek} of{' '}
                      {activeWorkspace.course.totalWeeks}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-center bg-white/10 rounded-xl px-4 py-2.5 text-xs">
                    <div>
                      <div className="font-mono text-lg font-bold text-teal-300">
                        {strengths.length}
                      </div>
                      <div className="text-[11px] text-indigo-200">Strengths</div>
                    </div>
                    <div>
                      <div className="font-mono text-lg font-bold text-amber-300">
                        {practiceAreas.length}
                      </div>
                      <div className="text-[11px] text-indigo-200">To Practice</div>
                    </div>
                    <div>
                      <div className="font-mono text-lg font-bold text-white">
                        {activeWorkspace.myResults.length}
                      </div>
                      <div className="text-[11px] text-indigo-200">Released Tests</div>
                    </div>
                  </div>
                </div>

                {/* Strengths & Areas to Revisit Side-by-Side */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Strengths */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 print-break-inside-avoid">
                    <h4 className="font-display text-sm font-bold text-teal-800 dark:text-teal-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-teal-600" />
                      <span>Learning Strengths &amp; Progress</span>
                    </h4>
                    {strengths.length === 0 ? (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Strengths will highlight here automatically once graded assessments are
                        released by {activeWorkspace.course.ownerName}.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {strengths.map((s) => (
                          <div
                            key={s.cloId}
                            className="rounded-lg border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {s.shortDescription}
                              </span>
                              {s.latestPercent !== null && (
                                <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                                  {roundDisplay(s.latestPercent)}%
                                </span>
                              )}
                            </div>
                            <p className="text-slate-600 dark:text-slate-300">
                              {s.officialWording}
                            </p>
                            {s.improvementDeltaPoints !== null &&
                              s.improvementDeltaPoints >= 10 && (
                                <p className="text-teal-800 dark:text-teal-300 font-semibold">
                                  Improved by +{roundDisplay(s.improvementDeltaPoints)} percentage
                                  points on the latest assessment!
                                </p>
                              )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Areas to Practice Together */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 print-break-inside-avoid">
                    <h4 className="font-display text-sm font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-600" />
                      <span>Skills &amp; Chapters to Revisit</span>
                    </h4>
                    {practiceAreas.length === 0 ? (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        No released skills are currently below the class target threshold.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {practiceAreas.map((g) => (
                          <div
                            key={g.cloId}
                            className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 p-3 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {g.shortDescription}
                              </span>
                              <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                                Recent: {roundDisplay(g.latestPercent)}%
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300">
                              {g.officialWording}
                            </p>
                            {g.chapters.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {g.chapters.map((ch) => (
                                  <span
                                    key={ch.id}
                                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                                  >
                                    Review {ch.chapterNumber}: {ch.title}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Released Assessment Results & Teacher Comments */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
                    <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Released Assessment Results &amp; Teacher Comments
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Published tests, assignments, and projects with exercise-level teacher notes.
                    </p>
                  </div>

                  {activeWorkspace.myResults.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No graded assessments have been published for this class yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {activeWorkspace.myResults.map((res) => (
                        <div
                          key={res.assessmentId}
                          className="p-4 sm:p-5 space-y-3 print-break-inside-avoid"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <span className="text-xs font-mono text-slate-500">
                                Week {res.academicWeek}
                                {res.actualDate ? ` • ${res.actualDate}` : ''}
                              </span>
                              <h5 className="font-display font-bold text-base text-slate-900 dark:text-white">
                                {res.name}
                              </h5>
                            </div>

                            <div className="sm:text-right">
                              {res.status === 'absent' ? (
                                <span className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                                  Absent
                                </span>
                              ) : res.percent !== null ? (
                                <div>
                                  <span className="font-mono text-lg font-bold text-[#1E1B4B] dark:text-white">
                                    {roundDisplay(res.earnedMarks, 1)} / {res.maxMarks}
                                  </span>
                                  <span className="ml-2 font-mono text-sm font-semibold text-teal-700 dark:text-teal-400">
                                    ({roundDisplay(res.percent, 1)}%)
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-500">Pending</span>
                              )}
                            </div>
                          </div>

                          {res.overallComment && (
                            <div className="rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 p-3 text-xs text-slate-800 dark:text-slate-200 flex items-start gap-2">
                              <MessageSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                              <span>
                                <strong>Teacher Comment:</strong> {res.overallComment}
                              </span>
                            </div>
                          )}

                          {res.items.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              {res.items.map((it) => (
                                <div
                                  key={it.itemId}
                                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-slate-800 dark:text-slate-200">
                                      {it.numberLabel}: {it.title}
                                    </span>
                                    <span className="font-mono font-semibold shrink-0">
                                      {it.status === 'valid' || it.status === 'zero'
                                        ? `${it.earnedMarks} / ${it.maxMarks ?? '?'}`
                                        : it.status}
                                    </span>
                                  </div>
                                  {it.comment && (
                                    <p className="text-indigo-700 dark:text-indigo-300 text-[11px]">
                                      Note: {it.comment}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Upcoming Scheduled Assessments */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 print-break-inside-avoid">
                  <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-indigo-600" />
                    <span>Upcoming Scheduled Assessments</span>
                  </h4>
                  {activeWorkspace.upcomingSchedule.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No upcoming assessments are currently scheduled on the class calendar.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {activeWorkspace.upcomingSchedule.map((u) => (
                        <div
                          key={u.assessmentId}
                          className="py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {u.name}
                          </span>
                          <span className="font-mono text-slate-500">
                            Week {u.academicWeek}
                            {u.plannedDate ? ` • ${u.plannedDate}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
