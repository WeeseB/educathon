import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  Copy,
  Layers,
  Play,
  Plus,
  Presentation,
  Radio,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { DEMO_PRESETS } from '../../data/curatedQuestions';
import type {
  ClassroomSession,
  DiagnosticQuestion,
  EducationalLevel,
} from '../../types/domain';

export interface SessionSummaryRow {
  session: ClassroomSession;
  participantCount: number;
  responseCount: number;
  questionCount: number;
  accuracyPercent: number | null;
}

const SUBJECT_SUGGESTIONS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'History',
  'Economics',
  'Literature',
  'Other',
];

const EDUCATIONAL_LEVELS: EducationalLevel[] = [
  'Primary school',
  'Middle school',
  'Secondary school',
  'University',
  'Vocational training',
  'Other',
];

interface OverviewProps {
  sessions: SessionSummaryRow[];
  activeSessionId: string | null;
  questionBankCount: number;
  isDemoTeacher: boolean;
  onSelectSession: (sessionId: string, goToTab?: string) => void;
  onLaunchPreset: (presetId: string) => Promise<void>;
  onNavigateTab: (tab: string) => void;
}

export const TeacherOverviewView: React.FC<OverviewProps> = ({
  sessions,
  activeSessionId,
  questionBankCount,
  isDemoTeacher,
  onSelectSession,
  onLaunchPreset,
  onNavigateTab,
}) => {
  const [launchingPreset, setLaunchingPreset] = useState<string | null>(null);

  const stats = useMemo(() => {
    const activeCount = sessions.filter((s) => s.session.state !== 'COMPLETED').length;
    const completedCount = sessions.filter((s) => s.session.state === 'COMPLETED').length;
    const totalParticipants = sessions.reduce((acc, s) => acc + s.participantCount, 0);
    const totalResponses = sessions.reduce((acc, s) => acc + s.responseCount, 0);
    const accSessions = sessions.filter((s) => s.accuracyPercent !== null);
    const avgAccuracy =
      accSessions.length > 0
        ? Math.round(
            accSessions.reduce((acc, s) => acc + (s.accuracyPercent ?? 0), 0) / accSessions.length
          )
        : null;
    const uniqueObjectives = new Set(
      sessions.flatMap((s) => s.session.learningObjectives.filter(Boolean))
    ).size;

    return {
      activeCount,
      completedCount,
      totalParticipants,
      totalResponses,
      avgAccuracy,
      uniqueObjectives,
    };
  }, [sessions]);

  const activeRow = sessions.find((s) => s.session.id === activeSessionId) ?? sessions[0] ?? null;

  const handlePreset = async (presetId: string) => {
    setLaunchingPreset(presetId);
    try {
      await onLaunchPreset(presetId);
    } finally {
      setLaunchingPreset(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Learning Intelligence Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time diagnostic telemetry across your classroom sessions. Zero invented figures — every metric reflects recorded responses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('sessions')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Classroom Session
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('create')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Create Diagnostic Question
          </button>
        </div>
      </div>

      {isDemoTeacher && (
        <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-teal-900 dark:text-teal-200">
            <span className="font-semibold">Interactive Demo Mode active.</span> Live students can join your classroom on real phones via QR code or session code. Switch to the Synthetic Demonstration Dataset inside Learning Analytics to inspect a full 16-student before/after intervention study.
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('analytics')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 dark:text-teal-300 hover:underline whitespace-nowrap shrink-0"
          >
            Open Analytics
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Primary KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Active Classrooms</span>
            <Radio className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {stats.activeCount}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.completedCount} completed · {sessions.length} total
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Live Participants</span>
            <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="mt-2 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {stats.totalParticipants}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.totalResponses} recorded live responses
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Recorded Accuracy</span>
            <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {stats.avgAccuracy !== null ? `${stats.avgAccuracy}%` : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.avgAccuracy !== null
              ? 'Across live assessed sessions'
              : 'Waiting for first student submission'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Question Bank & Objectives</span>
            <BookOpen className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          </div>
          <div className="mt-2 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {questionBankCount}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.uniqueObjectives} learning objectives tracked
          </p>
        </div>
      </div>

      {/* Active Session Spotlight */}
      {activeRow ? (
        <section className="p-6 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                Active Classroom Session · Code {activeRow.session.code}
              </p>
              <h2 className="mt-1 text-xl font-display font-bold text-slate-900 dark:text-slate-50">
                {activeRow.session.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {activeRow.session.subject} · {activeRow.session.topic} · {activeRow.session.educationalLevel} · State: {activeRow.session.state.replace('_', ' ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectSession(activeRow.session.id, 'live')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors"
              >
                <Play className="w-4 h-4" />
                Open Live Controls
              </button>
              <Link
                to={`/present/${activeRow.session.id}`}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <Presentation className="w-4 h-4" />
                Projector Mode
              </Link>
              <button
                type="button"
                onClick={() => onSelectSession(activeRow.session.id, 'analytics')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <BarChart3 className="w-4 h-4" />
                Analytics
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="p-8 rounded-xl bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700 text-center">
          <Layers className="w-8 h-8 mx-auto text-slate-400" />
          <h2 className="mt-3 text-lg font-display font-semibold text-slate-900 dark:text-slate-50">
            No classroom sessions yet
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Create your own classroom session with custom or AI-assisted diagnostic items, or launch a prevalidated subject preset below.
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('sessions')}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg"
          >
            <Plus className="w-4 h-4" />
            Create First Classroom
          </button>
        </section>
      )}

      {/* Prevalidated Subject Presets */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">
              Prevalidated Diagnostic Presets
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Launch a ready-to-run classroom session with curated misconception distractors in one click.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {DEMO_PRESETS.map((preset) => (
            <div
              key={preset.id}
              className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
            >
              <div>
                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">
                  {preset.label} · {preset.educationalLevel}
                </p>
                <h3 className="mt-1 text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                  {preset.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {preset.description}
                </p>
              </div>
              <button
                type="button"
                disabled={launchingPreset !== null}
                onClick={() => void handlePreset(preset.id)}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg transition-colors disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {launchingPreset === preset.id ? 'Launching...' : 'Launch Preset Session'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

interface SessionsManagerProps {
  sessions: SessionSummaryRow[];
  activeSessionId: string | null;
  questionBank: DiagnosticQuestion[];
  onCreateSession: (payload: {
    title: string;
    subject: string;
    topic: string;
    educationalLevel: EducationalLevel;
    className: string;
    learningObjectives: string[];
    confidenceEnabled: boolean;
    questionIds: string[];
  }) => Promise<void>;
  onSelectSession: (sessionId: string, goToTab?: string) => void;
  onDeleteOrResetSession: (sessionId: string, resetDemo: boolean) => Promise<void>;
}

export const TeacherSessionsView: React.FC<SessionsManagerProps> = ({
  sessions,
  activeSessionId,
  questionBank,
  onCreateSession,
  onSelectSession,
  onDeleteOrResetSession,
}) => {
  const [showCreateForm, setShowCreateForm] = useState(sessions.length === 0);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [customSubject, setCustomSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [educationalLevel, setEducationalLevel] = useState<EducationalLevel>('Secondary school');
  const [className, setClassName] = useState('');
  const [objectivesText, setObjectivesText] = useState('');
  const [confidenceEnabled, setConfidenceEnabled] = useState(true);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toggleQuestionId = (id: string) => {
    setSelectedQuestionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const resolvedSubject = subject === 'Other' ? customSubject.trim() || 'Other' : subject;
    if (title.trim().length < 2 || topic.trim().length < 1) {
      setError('Enter a classroom title and chapter or topic.');
      return;
    }

    setSubmitting(true);
    try {
      const learningObjectives = objectivesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      await onCreateSession({
        title: title.trim(),
        subject: resolvedSubject,
        topic: topic.trim(),
        educationalLevel,
        className: className.trim(),
        learningObjectives,
        confidenceEnabled,
        questionIds: selectedQuestionIds,
      });

      setTitle('');
      setTopic('');
      setClassName('');
      setObjectivesText('');
      setSelectedQuestionIds([]);
      setShowCreateForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create classroom session.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyJoinLink = async (code: string, sessionId: string) => {
    const url = `${window.location.origin}/join/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(sessionId);
      setTimeout(() => setCopiedId((prev) => (prev === sessionId ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Classroom Sessions
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create live diagnostic classrooms with short join codes and QR links, or switch between active sessions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Close Form' : 'Create Classroom Session'}
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="p-6 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5"
        >
          <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-50">
            New Classroom Session
          </h2>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Classroom Session Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Grade 8 Algebra Diagnostic Check"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Class or Group Name (optional)
              </label>
              <input
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g., Period 3 · Section B"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Subject
              </label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {SUBJECT_SUGGESTIONS.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
              {subject === 'Other' && (
                <input
                  type="text"
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  placeholder="Enter custom subject name"
                  className="mt-2 w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Topic or Chapter
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Linear Equations, Newton's Laws, Cell Respiration"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Educational Level
              </label>
              <select
                value={educationalLevel}
                onChange={(e) => setEducationalLevel(e.target.value as EducationalLevel)}
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {EDUCATIONAL_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confidenceEnabled}
                  onChange={(e) => setConfidenceEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Enable optional student confidence selector (Not sure / Somewhat sure / Very sure)</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Learning Objectives (one per line)
            </label>
            <textarea
              rows={2}
              value={objectivesText}
              onChange={(e) => setObjectivesText(e.target.value)}
              placeholder="Apply the distributive property accurately when solving linear equations."
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {questionBank.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Pre-load approved questions from Question Bank (optional · {selectedQuestionIds.length} selected)
              </p>
              <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                {questionBank.filter((q) => q.approved).map((q) => (
                  <label
                    key={q.id}
                    className="flex items-start gap-3 p-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedQuestionIds.includes(q.id)}
                      onChange={() => toggleQuestionId(q.id)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium text-slate-900 dark:text-slate-100 truncate">
                        {q.text}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {q.subject} · {q.topic} · {q.educationalLevel}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Creating Session...' : 'Create & Open Session'}
            </button>
          </div>
        </form>
      )}

      {/* Session List */}
      <div className="space-y-3">
        {sessions.length === 0 ? (
          <div className="p-8 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-600 dark:text-slate-400">
            No classroom sessions created yet. Use the form above to start your first diagnostic classroom.
          </div>
        ) : (
          sessions.map((row) => {
            const isSelected = row.session.id === activeSessionId;
            return (
              <div
                key={row.session.id}
                className={`p-5 rounded-xl bg-white dark:bg-[#111827] border transition-colors ${
                  isSelected
                    ? 'border-indigo-500 dark:border-indigo-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                        CODE {row.session.code}
                      </span>
                      <span>·</span>
                      <span>{row.session.subject}</span>
                      <span>·</span>
                      <span>{row.session.topic}</span>
                      <span>·</span>
                      <span>{row.session.educationalLevel}</span>
                      {row.session.isDemo && (
                        <>
                          <span>·</span>
                          <span className="text-teal-700 dark:text-teal-400">Demo Preset</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-display font-semibold text-slate-900 dark:text-slate-50 truncate">
                      {row.session.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      State: {row.session.state.replace('_', ' ')} · {row.questionCount} question
                      {row.questionCount === 1 ? '' : 's'} · {row.participantCount} live participant
                      {row.participantCount === 1 ? '' : 's'} · {row.responseCount} response
                      {row.responseCount === 1 ? '' : 's'}
                      {row.accuracyPercent !== null ? ` · ${row.accuracyPercent}% accuracy` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyJoinLink(row.session.code, row.session.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                    >
                      {copiedId === row.session.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copied Link
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Join Link
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSession(row.session.id, 'live')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      Live Controls
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSession(row.session.id, 'analytics')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Analytics
                    </button>
                    <Link
                      to={`/present/${row.session.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                    >
                      <Presentation className="w-3.5 h-3.5" />
                      Present
                    </Link>
                    {row.session.isDemo ? (
                      <button
                        type="button"
                        onClick={() => void onDeleteOrResetSession(row.session.id, true)}
                        title="Reset live demo responses & participants"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onDeleteOrResetSession(row.session.id, false)}
                        title="Delete classroom session"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
