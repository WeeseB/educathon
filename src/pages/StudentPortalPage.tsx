import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  KeyRound,
  LogOut,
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
import { TopNav } from '../components/TopNav';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { roundDisplay } from '../lib/outcomeEngine';
import type { StudentCloSummary } from '../types/academic';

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
    changeStudentPassword,
    signOutStudent,
    getStudentAuthHeaders,
  } = useApp();

  const [studentIdInput, setStudentIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [providerLabel, setProviderLabel] = useState('');

  // First-login temporary password change state
  const [currPwInput, setCurrPwInput] = useState('');
  const [newPwInput, setNewPwInput] = useState('');
  const [confirmPwInput, setConfirmPwInput] = useState('');
  const [pwChangeError, setPwChangeError] = useState<string | null>(null);
  const [pwChanging, setPwChanging] = useState(false);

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
        if (d.studentIdentityProvider?.label) setProviderLabel(d.studentIdentityProvider.label);
      })
      .catch(() => {});
  }, []);

  const loadStudentCourses = useCallback(async () => {
    if (!isStudentAuthenticated || studentIdentity?.mustChangePassword) return;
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
  }, [isStudentAuthenticated, studentIdentity?.mustChangePassword, getStudentAuthHeaders, selectedCourseId]);

  useEffect(() => {
    void loadStudentCourses();
  }, [loadStudentCourses]);

  useEffect(() => {
    if (!isStudentAuthenticated || studentIdentity?.mustChangePassword || !selectedCourseId) {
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
  }, [isStudentAuthenticated, studentIdentity?.mustChangePassword, selectedCourseId, getStudentAuthHeaders]);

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



  if (!isStudentAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Login Form */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
              <div className="mb-6">
                <BrandLogo variant="horizontal" size="sm" />
                <h1 className="mt-4 font-display text-2xl font-bold text-[#1E1B4B] dark:text-white">
                  Student Academic Portal
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Sign in with your university-style Student ID and password to inspect released
                  assessment marks, learning outcome progression, and areas to revisit.
                </p>
              </div>

              <div className="mb-5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {providerLabel || 'Institutional Student Identity Provider'}
                  </p>
                  <p className="mt-0.5">
                    Sign in using the Student ID and password issued by your institution or course
                    instructor. Institutional SSO (OIDC / SAML / authorized Moodle OAuth) connects
                    directly through this identity layer.
                  </p>
                </div>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="student-id-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    University Student ID (Leading Zeros Preserved)
                  </label>
                  <input
                    id="student-id-input"
                    type="text"
                    value={studentIdInput}
                    onChange={(e) => setStudentIdInput(e.target.value)}
                    placeholder="e.g., 002026001"
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="student-password-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="student-password-input"
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                {loginError && (
                  <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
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
                  {submitting ? 'Verifying credentials...' : 'Sign In to Student Portal'}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span>Joining an impromptu classroom quiz?</span>
                <Link
                  to="/join"
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Join with Session Code
                </Link>
              </div>
            </div>

            {/* Student Portal Highlights */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                    Private Student Learning View
                  </p>
                  <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    See how every assessment connects to your learning outcomes
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Your portal shows only your own released marks and outcome mastery—never peer
                    scores or unpublished draft grades.
                  </p>
                </div>

                <ul className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Exercise-Level Results:</strong> Inspect each released exam and
                      project breakdown alongside professor feedback.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Target className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Outcome Progression:</strong> Compare latest and cumulative
                      achievement across every Course Learning Outcome.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <TrendingUp className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Targeted Study Focus:</strong> Identify specific chapters to revisit
                      whenever an outcome is below the course threshold.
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

  if (studentIdentity?.mustChangePassword) {
    const handlePwChange = async (e: React.FormEvent) => {
      e.preventDefault();
      setPwChangeError(null);
      if (newPwInput !== confirmPwInput) {
        setPwChangeError('New password and confirmation do not match.');
        return;
      }
      setPwChanging(true);
      try {
        await changeStudentPassword({
          currentPassword: currPwInput,
          newPassword: newPwInput,
        });
        setCurrPwInput('');
        setNewPwInput('');
        setConfirmPwInput('');
      } catch (err) {
        setPwChangeError(err instanceof Error ? err.message : 'Could not update password.');
      } finally {
        setPwChanging(false);
      }
    };

    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xs">
            <h1 className="font-display text-xl font-bold text-[#1E1B4B] dark:text-white">
              Set Your Personal Student Password
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Welcome, <strong>{studentIdentity.firstName} {studentIdentity.lastName}</strong> (ID{' '}
              <span className="font-mono">{studentIdentity.studentId}</span>). Replace your
              temporary password before viewing your courses.
            </p>

            {pwChangeError && (
              <div className="mt-4 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
                {pwChangeError}
              </div>
            )}

            <form onSubmit={handlePwChange} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                  Temporary Password
                </label>
                <input
                  type="password"
                  required
                  value={currPwInput}
                  onChange={(e) => setCurrPwInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                  New Password (8+ chars, letters & numbers)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPwInput}
                  onChange={(e) => setNewPwInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPwInput}
                  onChange={(e) => setConfirmPwInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={pwChanging}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {pwChanging ? 'Saving Password…' : 'Save Password & View Courses'}
              </button>
            </form>
            <button
              type="button"
              onClick={signOutStudent}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-600"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </main>
      </div>
    );
  }

  // --- Authenticated Student Portal ---
  const chartData =
    workspace?.myOutcomes.map((o) => ({
      name: o.cloCode,
      Latest: o.latestPercent !== null ? roundDisplay(o.latestPercent) : null,
      Cumulative: o.cumulativePercent !== null ? roundDisplay(o.cumulativePercent) : null,
    })) ?? [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Student Identity Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-xl font-bold text-[#1E1B4B] dark:text-white">
                {studentIdentity?.firstName} {studentIdentity?.lastName}
              </h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Student ID: {studentIdentity?.studentId}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Private student view • Showing only your own released assessment results and learning
              outcomes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {selectedCourseId && courses.length > 1 && (
              <button
                type="button"
                onClick={() => setSelectedCourseId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All Courses
              </button>
            )}
            <button
              type="button"
              onClick={signOutStudent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Course Selector Cards */}
        {!selectedCourseId && (
          <section className="space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              My Enrolled Courses ({courses.length})
            </h2>
            {loading && courses.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading courses...</div>
            ) : courses.length === 0 ? (
              <div className="p-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
                No active course enrolments found for Student ID {studentIdentity?.studentId}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {courses.map((c) => (
                  <button
                    key={c.courseId}
                    type="button"
                    onClick={() => {
                      setSelectedCourseId(c.courseId);
                      setActiveTab('overview');
                    }}
                    className="text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 p-5 transition-colors cursor-pointer space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                          {c.courseCode} • {c.academicTerm}
                        </span>
                        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {c.courseTitle}
                        </h3>
                        <p className="text-xs text-slate-500">{c.professorName}</p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <p className="text-slate-500">CLOs Met</p>
                        <p className="font-mono font-bold text-teal-700 dark:text-teal-400">
                          {c.closMetLatestCount} / {c.totalClosCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Needs Attention</p>
                        <p className="font-mono font-bold text-amber-700 dark:text-amber-400">
                          {c.closBelowThresholdCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Improvements</p>
                        <p className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                          {c.closImprovedCount}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Active Student Course Workspace */}
        {workspace && (
          <div className="space-y-6">
            {/* Course Header + Workspace Tabs */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                    {workspace.course.institutionName} • {workspace.course.academicTerm}
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1E1B4B] dark:text-white">
                    {workspace.course.courseCode} — {workspace.course.courseTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {workspace.course.ownerName} • Week {workspace.course.currentWeek} of{' '}
                    {workspace.course.totalWeeks}
                    {workspace.student.groupName ? ` • Project Group: ${workspace.student.groupName}` : ''}
                  </p>
                </div>
                {workspace.course.individualThresholdPercent !== null && (
                  <div className="text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                    <span className="text-slate-500">Outcome Threshold: </span>
                    <strong className="font-mono text-slate-900 dark:text-white">
                      {workspace.course.individualThresholdPercent}%
                    </strong>
                  </div>
                )}
              </div>

              <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 px-3">
                {(
                  [
                    { id: 'overview', label: 'Overview', icon: BookOpen },
                    { id: 'results', label: 'My Results', icon: CheckCircle2 },
                    { id: 'outcomes', label: 'My Learning Outcomes', icon: Target },
                    {
                      id: 'gaps',
                      label: `My Learning Gaps (${workspace.learningGaps.filter((g) => g.type === 'below_threshold').length})`,
                      icon: TrendingUp,
                    },
                    { id: 'schedule', label: 'Course Schedule', icon: Calendar },
                    { id: 'live_quiz', label: 'Join Live Quiz', icon: QrCode },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'border-indigo-700 text-indigo-700 dark:text-indigo-400 dark:border-indigo-400'
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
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
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} unit="%" />
                        <Tooltip
                          formatter={(val) =>
                            val !== null && val !== undefined ? `${val}%` : 'No evidence'
                          }
                        />
                        {workspace.course.individualThresholdPercent !== null && (
                          <ReferenceLine
                            y={workspace.course.individualThresholdPercent}
                            stroke="#0D9488"
                            strokeDasharray="4 4"
                            label={{
                              value: `Threshold ${workspace.course.individualThresholdPercent}%`,
                              position: 'right',
                              fontSize: 11,
                              fill: '#0D9488',
                            }}
                          />
                        )}
                        <Bar dataKey="Latest" fill="#3730A3" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Cumulative" fill="#14B8A6" radius={[4, 4, 0, 0]} />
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
                              <span className="font-mono text-xl font-bold text-[#1E1B4B] dark:text-white tabular-nums">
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

            {/* TAB 4: MY LEARNING GAPS */}
            {activeTab === 'gaps' && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <p>
                    This section highlights topics where your released marks are below the course
                    threshold so you can decide independently what to revisit. Outcomes without
                    released evidence are listed separately—missing evidence is not poor performance.
                  </p>
                </div>

                {workspace.learningGaps.length === 0 ? (
                  <div className="bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl p-6 text-sm text-teal-900 dark:text-teal-200">
                    All currently assessed learning outcomes meet the configured threshold.
                  </div>
                ) : (
                  workspace.learningGaps.map((g) => (
                    <div
                      key={g.cloId}
                      className={`rounded-xl border p-5 space-y-2.5 ${
                        g.type === 'below_threshold'
                          ? 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-800'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                            {g.cloCode}
                          </span>
                          <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                            {g.shortDescription}
                          </h3>
                        </div>
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded ${
                            g.type === 'below_threshold'
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {g.type === 'below_threshold'
                            ? `Latest: ${roundDisplay(g.latestPercent)}%`
                            : 'Insufficient released evidence'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {g.constructiveMessage}
                      </p>

                      {g.chapters.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-2">
                          {g.chapters.map((ch) => (
                            <span
                              key={ch.id}
                              className="text-xs px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            >
                              Revisit {ch.chapterNumber}: {ch.title} ({ch.weeks})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 5: COURSE SCHEDULE */}
            {activeTab === 'schedule' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.course.chapters.map((ch) => (
                  <div
                    key={ch.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                          Weeks {ch.startWeek}–{ch.endWeek}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {ch.chapterNumber}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 mt-0.5">{ch.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Outcomes: {ch.cloIds.join(', ')}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded self-start sm:self-center ${
                        ch.status === 'completed'
                          ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                          : ch.status === 'in_progress'
                            ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {ch.status === 'completed'
                        ? 'Covered'
                        : ch.status === 'in_progress'
                          ? 'In Progress'
                          : 'Scheduled'}
                    </span>
                  </div>
                ))}
                {workspace.upcomingSchedule.length > 0 && (
                  <div className="p-4 bg-slate-50 dark:bg-slate-800/40 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Upcoming Scheduled Assessments
                    </p>
                    {workspace.upcomingSchedule.map((u) => (
                      <div key={u.assessmentId} className="text-xs flex justify-between">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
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
            )}

            {/* TAB 6: JOIN LIVE QUIZ */}
            {activeTab === 'live_quiz' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-w-lg space-y-4">
                <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                  Join an Impromptu Live Diagnostic Quiz
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Enter the session code displayed by your professor (or scan their classroom QR
                  code). Live quizzes are formative and never automatically change formal course
                  grades.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g., A7K4M2"
                    className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm uppercase"
                  />
                  <Link
                    to={joinCodeInput.trim() ? `/join/${joinCodeInput.trim()}` : '/join'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 text-white text-sm font-semibold"
                  >
                    <QrCode className="w-4 h-4" />
                    Join Session
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
