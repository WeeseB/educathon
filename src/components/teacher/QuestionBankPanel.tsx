import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { MathText } from '../MathText';
import type { ClassroomSession, DiagnosticQuestion } from '../../types/domain';

interface QuestionBankPanelProps {
  questions: DiagnosticQuestion[];
  activeSession: ClassroomSession | null;
  activeSessionQuestionIds: string[];
  onAddToSession: (question: DiagnosticQuestion) => Promise<void>;
  onDuplicateQuestion: (question: DiagnosticQuestion) => Promise<void>;
  onDeleteQuestion?: (question: DiagnosticQuestion) => Promise<void>;
}

export const QuestionBankPanel: React.FC<QuestionBankPanelProps> = ({
  questions,
  activeSession,
  activeSessionQuestionIds,
  onAddToSession,
  onDuplicateQuestion,
  onDeleteQuestion,
}) => {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const subjects = useMemo(
    () => Array.from(new Set(questions.map((q) => q.subject))).sort(),
    [questions]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return questions.filter((q) => {
      if (subjectFilter !== 'ALL' && q.subject !== subjectFilter) return false;
      if (sourceFilter !== 'ALL' && q.sourceType !== sourceFilter) return false;
      if (!query) return true;
      return (
        q.text.toLowerCase().includes(query) ||
        q.topic.toLowerCase().includes(query) ||
        q.learningObjective.toLowerCase().includes(query) ||
        q.targetedMisconceptionIds.some((id) => id.toLowerCase().includes(query))
      );
    });
  }, [questions, search, subjectFilter, sourceFilter]);

  const handleAdd = async (q: DiagnosticQuestion) => {
    setAddingId(q.id);
    setErrorMsg(null);
    try {
      await onAddToSession(q);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add question to session.');
    } finally {
      setAddingId(null);
    }
  };

  const handleDelete = async (q: DiagnosticQuestion) => {
    if (!onDeleteQuestion) return;
    setDeletingId(q.id);
    setErrorMsg(null);
    try {
      await onDeleteQuestion(q);
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete question from bank.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Reusable Question Bank
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {questions.length} diagnostic question{questions.length === 1 ? '' : 's'} with explicit
              misconception mappings ready for classroom reuse.
            </p>
          </div>
          {activeSession && (
            <span className="text-xs font-medium text-indigo-700 dark:text-indigo-400">
              Target session: {activeSession.title} ({activeSession.code})
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by question text, topic, objective, or misconception ID..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All subjects</option>
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All sources</option>
              <option value="builtin">Pre-validated Built-in</option>
              <option value="teacher">Teacher Authored</option>
              <option value="ai_generated">AI Draft (Approved)</option>
            </select>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No diagnostic questions match your current filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => {
            const isExpanded = expandedId === q.id;
            const inSession = activeSessionQuestionIds.includes(q.id);
            const canDelete = Boolean(onDeleteQuestion && q.sourceType !== 'builtin');
            const isConfirming = confirmDeleteId === q.id;

            return (
              <div
                key={q.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                        {q.subject}
                      </span>
                      <span>·</span>
                      <span>{q.topic}</span>
                      <span>·</span>
                      <span>{q.educationalLevel}</span>
                      <span>·</span>
                      <span>{q.difficulty}</span>
                      <span>·</span>
                      <span className="capitalize">{q.sourceType.replace('_', ' ')}</span>
                    </div>
                    <div className="text-base font-medium text-slate-900 dark:text-slate-100">
                      <MathText text={q.text} />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Objective: {q.learningObjective}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : q.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>{isExpanded ? 'Hide Mapping' : 'Inspect Options'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDuplicateQuestion(q)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Duplicate</span>
                    </button>

                    {canDelete &&
                      (isConfirming ? (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 text-xs">
                          <button
                            type="button"
                            disabled={deletingId === q.id}
                            onClick={() => void handleDelete(q)}
                            className="rounded bg-rose-600 px-2 py-0.5 text-white font-semibold hover:bg-rose-700 cursor-pointer"
                          >
                            {deletingId === q.id ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(q.id)}
                          aria-label={`Delete question: ${q.text.slice(0, 40)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      ))}

                    {activeSession && (
                      <button
                        type="button"
                        disabled={inSession || addingId === q.id}
                        onClick={() => void handleAdd(q)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg disabled:opacity-45 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{inSession ? 'In Session' : 'Add to Session'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {q.options.map((opt, idx) => (
                        <div
                          key={opt.id}
                          className={`p-3 rounded-lg border text-xs space-y-1 ${
                            opt.isCorrect
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30'
                          }`}
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {String.fromCharCode(65 + idx)}. <MathText text={opt.text} />
                            {opt.isCorrect ? ' · Correct' : ''}
                          </div>
                          {opt.misconceptionId && (
                            <div className="font-mono text-[11px] text-indigo-700 dark:text-indigo-400">
                              {opt.misconceptionId}
                            </div>
                          )}
                          {opt.reasoningPathway && (
                            <p className="text-slate-600 dark:text-slate-400">
                              {opt.reasoningPathway}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                    {q.explanation && (
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        <strong className="text-slate-800 dark:text-slate-200">Explanation:</strong>{' '}
                        <MathText text={q.explanation} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
