import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Download, Plus, Sparkles, Trash2, AlertTriangle } from 'lucide-react';
import type { CourseRecord } from '../../types/academic';

interface BankExercise {
  id: string;
  title: string;
  text: string;
  maxMarks: number;
  estimatedMinutes: number;
  minutesAreEstimated: boolean;
  cloAllocations: Record<string, number>;
  source: 'manual' | 'imported_from_assessment';
  usedInAssessmentIds: string[];
}

interface ExerciseBankTabProps {
  course: CourseRecord;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => void;
}

const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900';
const input =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const btn = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:opacity-50';

export function ExerciseBankTab({ course, getAuthHeaders, onRefresh }: ExerciseBankTabProps) {
  const [exercises, setExercises] = useState<BankExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Builder state
  const [selected, setSelected] = useState<string[]>([]);
  const [intendedClos, setIntendedClos] = useState<string[]>([]);
  const [timeLimit, setTimeLimit] = useState(90);
  const [targetMarks, setTargetMarks] = useState<string>('');
  const [testName, setTestName] = useState('Test 3');
  const [week, setWeek] = useState<number>(course.currentWeek);
  const [suggestion, setSuggestion] = useState<{ source: string; rationale: string } | null>(null);

  // Add-exercise form
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: '', text: '', maxMarks: '10', minutes: '15', clo: '', clo2: '', clo2Marks: '' });

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/exercise-bank${path}`, {
        ...init,
        headers: { ...headers, 'Content-Type': 'application/json', ...(init?.headers || {}) },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
      return data;
    },
    [course.id, getAuthHeaders]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('');
      setExercises(data.exercises || []);
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not load the exercise bank.' });
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const cloCode = useCallback((id: string) => course.clos.find((c) => c.id === id)?.code ?? id, [course.clos]);

  const summary = useMemo(() => {
    const picked = exercises.filter((e) => selected.includes(e.id));
    const covered = new Set(picked.flatMap((e) => Object.keys(e.cloAllocations)));
    return {
      count: picked.length,
      marks: picked.reduce((s, e) => s + e.maxMarks, 0),
      minutes: picked.reduce((s, e) => s + e.estimatedMinutes, 0),
      missing: intendedClos.filter((c) => !covered.has(c)),
      reused: picked.filter((e) => e.usedInAssessmentIds.length > 0).length,
    };
  }, [exercises, selected, intendedClos]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  };

  const handleImport = () =>
    run(async () => {
      const data = await api('/import', { method: 'POST', body: '{}' });
      await load();
      setMessage({ kind: 'ok', text: `Imported ${data.added} exercise(s) from this course's existing assessments.` });
    });

  const handleAdd = () =>
    run(async () => {
      const maxMarks = Number(form.maxMarks);
      const cloAllocations: Record<string, number> = {};
      if (form.clo) cloAllocations[form.clo] = form.clo2 ? maxMarks - Number(form.clo2Marks || 0) : maxMarks;
      if (form.clo2 && form.clo2 !== form.clo) cloAllocations[form.clo2] = Number(form.clo2Marks || 0);
      await api('', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          text: form.text,
          maxMarks,
          estimatedMinutes: Number(form.minutes),
          cloAllocations,
        }),
      });
      setForm({ title: '', text: '', maxMarks: '10', minutes: '15', clo: '', clo2: '', clo2Marks: '' });
      setShowAdd(false);
      await load();
      setMessage({ kind: 'ok', text: 'Exercise added to the bank.' });
    });

  const handleDelete = (id: string) =>
    run(async () => {
      await api(`/${id}`, { method: 'DELETE' });
      setSelected((s) => s.filter((x) => x !== id));
      await load();
    });

  const handleSuggest = () =>
    run(async () => {
      const data = await api('/suggest', {
        method: 'POST',
        body: JSON.stringify({
          intendedCloIds: intendedClos,
          timeLimitMinutes: timeLimit,
          targetMarks: targetMarks ? Number(targetMarks) : null,
        }),
      });
      setSelected(data.check.exerciseIds);
      setSuggestion({ source: data.source, rationale: data.rationale });
    });

  const handleCreate = () =>
    run(async () => {
      const data = await api('/create-test', {
        method: 'POST',
        body: JSON.stringify({ name: testName, academicWeek: week, exerciseIds: selected, intendedCloIds: intendedClos }),
      });
      await load();
      onRefresh();
      setMessage({
        kind: 'ok',
        text: `Created draft "${data.assessment.name}" (${summary.marks} marks, ~${summary.minutes} min). Open the Assessments tab to review, print or enter grades.`,
      });
      setSelected([]);
      setSuggestion(null);
    });

  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <div className="space-y-5">
      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            message.kind === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* TEST BUILDER */}
      <div className={card}>
        <h3 className="text-base font-bold text-indigo-950 dark:text-white">Build a Test from the Exercise Bank</h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Choose the learning outcomes and time limit, then let AI suggest a combination of your own exercises — or tick
          exercises manually below. ConceptLens never writes or edits exercises; every suggestion is checked against your
          constraints.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Test name
            <input className={input} value={testName} onChange={(e) => setTestName(e.target.value)} />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Academic week
            <input type="number" min={1} className={input} value={week} onChange={(e) => setWeek(Number(e.target.value))} />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Time limit (minutes)
            <input type="number" min={5} className={input} value={timeLimit} onChange={(e) => setTimeLimit(Number(e.target.value))} />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Target marks (optional)
            <input type="number" min={1} className={input} value={targetMarks} onChange={(e) => setTargetMarks(e.target.value)} />
          </label>
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Intended learning outcomes</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {course.clos.map((c) => {
              const on = intendedClos.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  title={c.officialWording}
                  onClick={() => setIntendedClos((s) => toggle(s, c.id))}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    on
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 text-slate-600 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {c.code}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !intendedClos.length || !exercises.length}
            onClick={handleSuggest}
            className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
          >
            <Sparkles className="h-4 w-4" /> {busy ? 'Working…' : 'Suggest combination with AI'}
          </button>
          <button
            type="button"
            disabled={busy || !selected.length}
            onClick={handleCreate}
            className={`${btn} bg-teal-600 text-white hover:bg-teal-700`}
          >
            <CheckCircle2 className="h-4 w-4" /> Create draft test from selection
          </button>
          <button
            type="button"
            disabled={busy || !selected.length}
            onClick={() => {
              setSelected([]);
              setSuggestion(null);
            }}
            className={`${btn} border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300`}
          >
            Clear selection
          </button>
        </div>

        {suggestion && (
          <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
            <span className="font-bold">{suggestion.source === 'ai' ? 'AI suggestion (validated)' : 'Built-in selector'}:</span>{' '}
            {suggestion.rationale}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">Selected</p>
            <p className="text-lg font-bold text-indigo-950 dark:text-white">{summary.count} exercises</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">Total marks</p>
            <p className="text-lg font-bold text-indigo-950 dark:text-white">{summary.marks}</p>
          </div>
          <div className={`rounded-xl p-3 ${summary.minutes > timeLimit ? 'bg-red-50 dark:bg-red-950/40' : 'bg-slate-50 dark:bg-slate-800/60'}`}>
            <p className="text-[11px] uppercase tracking-wide text-slate-500">Time</p>
            <p className={`text-lg font-bold ${summary.minutes > timeLimit ? 'text-red-700' : 'text-indigo-950 dark:text-white'}`}>
              {summary.minutes} / {timeLimit} min
            </p>
          </div>
          <div className={`rounded-xl p-3 ${summary.missing.length ? 'bg-amber-50 dark:bg-amber-950/40' : 'bg-slate-50 dark:bg-slate-800/60'}`}>
            <p className="text-[11px] uppercase tracking-wide text-slate-500">Outcome coverage</p>
            <p className="text-sm font-bold text-indigo-950 dark:text-white">
              {intendedClos.length === 0
                ? 'No outcomes chosen'
                : summary.missing.length === 0
                  ? 'All intended outcomes covered'
                  : `Missing: ${summary.missing.map(cloCode).join(', ')}`}
            </p>
          </div>
        </div>
        {summary.reused > 0 && (
          <p className="mt-2 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" /> {summary.reused} selected exercise(s) were used in a previous assessment.
          </p>
        )}
      </div>

      {/* BANK */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-indigo-950 dark:text-white">Exercise Bank ({exercises.length})</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Professor-authored exercises for {course.courseCode}.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={handleImport} className={`${btn} border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200`}>
              <Download className="h-4 w-4" /> Import from existing assessments
            </button>
            <button type="button" onClick={() => setShowAdd((v) => !v)} className={`${btn} bg-indigo-950 text-white dark:bg-indigo-600`}>
              <Plus className="h-4 w-4" /> Add exercise
            </button>
          </div>
        </div>

        {showAdd && (
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 sm:col-span-2">
              Title
              <input className={input} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 sm:col-span-2">
              Exercise text
              <textarea rows={3} className={input} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Max marks
              <input type="number" min={1} className={input} value={form.maxMarks} onChange={(e) => setForm({ ...form, maxMarks: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Time (minutes)
              <input type="number" min={1} className={input} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Primary CLO
              <select className={input} value={form.clo} onChange={(e) => setForm({ ...form, clo: e.target.value })}>
                <option value="">Select…</option>
                {course.clos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.shortDescription}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Second CLO (optional)
                <select className={input} value={form.clo2} onChange={(e) => setForm({ ...form, clo2: e.target.value })}>
                  <option value="">None</option>
                  {course.clos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Marks for 2nd CLO
                <input type="number" min={0} disabled={!form.clo2} className={input} value={form.clo2Marks} onChange={(e) => setForm({ ...form, clo2Marks: e.target.value })} />
              </label>
            </div>
            <div className="sm:col-span-2">
              <button type="button" disabled={busy || !form.title || !form.clo} onClick={handleAdd} className={`${btn} bg-teal-600 text-white hover:bg-teal-700`}>
                Save exercise
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <p className="text-sm text-slate-500">Loading exercise bank…</p>
          ) : exercises.length === 0 ? (
            <p className="text-sm text-slate-500">
              The bank is empty. Add exercises or import them from this course's assessments.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-2">Pick</th>
                  <th className="py-2 pr-2">Exercise</th>
                  <th className="py-2 pr-2">Marks</th>
                  <th className="py-2 pr-2">Time</th>
                  <th className="py-2 pr-2">Learning outcomes</th>
                  <th className="py-2 pr-2">History</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {exercises.map((e) => {
                  const on = selected.includes(e.id);
                  return (
                    <tr key={e.id} className={`border-t border-slate-100 dark:border-slate-800 ${on ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''}`}>
                      <td className="py-2 pr-2">
                        <input
                          type="checkbox"
                          checked={on}
                          aria-label={`Select ${e.title}`}
                          onChange={() => setSelected((s) => toggle(s, e.id))}
                          className="h-4 w-4 accent-indigo-600"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <p className="font-semibold text-indigo-950 dark:text-white">{e.title}</p>
                        {e.text && e.text !== e.title && <p className="line-clamp-2 text-xs text-slate-500">{e.text}</p>}
                      </td>
                      <td className="py-2 pr-2 font-mono">{e.maxMarks}</td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" /> {e.estimatedMinutes} min
                        </span>
                        {e.minutesAreEstimated && <span className="ml-1 text-[10px] text-slate-400">(est.)</span>}
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(e.cloAllocations).map(([clo, m]) => (
                            <span key={clo} className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
                              {cloCode(clo)} · {m}m
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 pr-2 text-xs text-slate-500">
                        {e.usedInAssessmentIds.length ? `Used ${e.usedInAssessmentIds.length}×` : 'Never used'}
                      </td>
                      <td className="py-2 text-right">
                        <button type="button" aria-label={`Delete ${e.title}`} disabled={busy} onClick={() => handleDelete(e.id)} className="text-slate-400 hover:text-red-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
