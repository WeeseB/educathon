import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import {
  OFFICIAL_INSTRUCTIONS,
  OFFICIAL_MINI_IP_ITEMS,
  OFFICIAL_RESPONSE_ANCHORS,
  ONET_MINI_IP_METADATA,
  RIASEC_DIMENSIONS,
  RIASEC_ORDER,
} from '../data/onetMiniIp';
import type { RiasecDimension, RiasecScores } from '../types/domain';

const DRAFT_KEY = 'conceptlens_career_draft_v1';
const RESULT_KEY = 'conceptlens_career_result_v1';

interface PublicMiniIpItem {
  index: number;
  text: string;
}

export const CareerAssessmentPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'manual' ? 'manual' : 'mini_ip';

  // Official 30-item items (never exposing RIASEC dimension codes during test!)
  const [items, setItems] = useState<PublicMiniIpItem[]>(() =>
    OFFICIAL_MINI_IP_ITEMS.map(({ index, text }) => ({ index, text }))
  );

  // Answers persisted locally across reloads; NEVER default unanswered items to 0
  const [answers, setAnswers] = useState<Record<number, number>>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (!saved) return {};
      const parsed = JSON.parse(saved) as Record<string, number>;
      const valid: Record<number, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const idx = Number(k);
        if (idx >= 1 && idx <= 30 && Number.isInteger(v) && v >= 0 && v <= 4) {
          valid[idx] = v;
        }
      }
      return valid;
    } catch {
      return {};
    }
  });

  const [currentIdx, setCurrentIdx] = useState<number>(() => {
    // Start at first unanswered item if resuming
    for (let i = 1; i <= 30; i++) {
      if (answers[i] === undefined) return i - 1;
    }
    return 0;
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual official O*NET score entry state
  const [manualScaleMax, setManualScaleMax] = useState<number>(40);
  const [manualScores, setManualScores] = useState<RiasecScores>({
    R: 0,
    I: 0,
    A: 0,
    S: 0,
    E: 0,
    C: 0,
  });

  // Fetch official questionnaire from server (keeps server authoritative)
  useEffect(() => {
    let active = true;
    fetch('/api/careers/questionnaire')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.items?.length === 30) {
          setItems(data.items);
        }
      })
      .catch(() => {
        // Fallback already populated with exact verbatim items
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-save local progress
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(answers));
    } catch {
      // ignore storage quota errors
    }
  }, [answers]);

  const answeredCount = Object.keys(answers).length;
  const allAnswered = answeredCount === 30;
  const currentItem = items[currentIdx];
  const currentVal = currentItem ? answers[currentItem.index] : undefined;

  const handleSelectAnchor = (value: number) => {
    if (!currentItem) return;
    setError(null);
    setAnswers((prev) => ({ ...prev, [currentItem.index]: value }));
    // Smoothly advance if not on last item
    if (currentIdx < items.length - 1) {
      setTimeout(() => {
        setCurrentIdx((idx) => Math.min(items.length - 1, idx + 1));
      }, 140);
    }
  };

  const handleResetDraft = () => {
    setAnswers({});
    setCurrentIdx(0);
    setError(null);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const handleSubmitMiniIp = async () => {
    if (!allAnswered) {
      const firstMissing = items.find((it) => answers[it.index] === undefined);
      setError(
        `Please answer all 30 items before viewing results. ${30 - answeredCount} remaining${
          firstMissing ? ` (starting at Item ${firstMissing.index})` : ''
        }.`
      );
      if (firstMissing) setCurrentIdx(firstMissing.index - 1);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/careers/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not calculate official Mini-IP scores.');
      }

      try {
        localStorage.setItem(RESULT_KEY, JSON.stringify(data));
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      navigate('/careers/results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit questionnaire.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/careers/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual_official_scores',
          maxPossiblePerDimension: manualScaleMax,
          scores: manualScores,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not process official scores.');
      }
      try {
        localStorage.setItem(RESULT_KEY, JSON.stringify(data));
      } catch {
        // ignore
      }
      navigate('/careers/results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save manual scores.');
    } finally {
      setSubmitting(false);
    }
  };

  const setMode = (nextMode: 'mini_ip' | 'manual') => {
    const next = new URLSearchParams(searchParams);
    if (nextMode === 'manual') next.set('mode', 'manual');
    else next.delete('mode');
    setSearchParams(next, { replace: true });
    setError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Top bar: Exit + Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/careers"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Exit to Career Orientation</span>
          </Link>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-white dark:bg-slate-900 text-xs">
            <button
              type="button"
              onClick={() => setMode('mini_ip')}
              className={`px-3 py-1.5 font-medium rounded-md transition-colors ${
                mode === 'mini_ip'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              30-Item Mini-IP
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`px-3 py-1.5 font-medium rounded-md transition-colors ${
                mode === 'manual'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Manual Official Scores
            </button>
          </div>
        </div>

        {/* MODE 1: OFFICIAL 30-ITEM MINI-IP */}
        {mode === 'mini_ip' && currentItem && (
          <div className="space-y-6">
            {/* Progress Header */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-teal-700 dark:text-teal-400">
                  O*NET® Mini Interest Profiler (Official 30-Item Instrument)
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  {answeredCount} / 30 answered · Progress auto-saved locally
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-300"
                  style={{ width: `${Math.round((answeredCount / 30) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {OFFICIAL_INSTRUCTIONS[2]} {OFFICIAL_INSTRUCTIONS[3]} Simply rate how much you would
                like or dislike doing the activity itself.
              </p>
            </div>

            {/* Active Question Card (Zero RIASEC dimension codes displayed!) */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="font-mono uppercase tracking-wider">
                  Activity {currentItem.index} of 30
                </span>
                {currentVal !== undefined && (
                  <span className="text-teal-700 dark:text-teal-400 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Answered
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-950 dark:text-white leading-snug">
                {currentItem.text}
              </h1>

              <div
                role="radiogroup"
                aria-label={`How would you feel about: ${currentItem.text}`}
                className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2"
              >
                {OFFICIAL_RESPONSE_ANCHORS.map((anchor) => {
                  const selected = currentVal === anchor.value;
                  return (
                    <button
                      key={anchor.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectAnchor(anchor.value)}
                      className={`px-3 py-4 rounded-xl border text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                        selected
                          ? 'bg-teal-700 border-teal-700 text-white font-semibold'
                          : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-teal-500 dark:hover:border-teal-500'
                      }`}
                    >
                      <span className="block text-sm">{anchor.label}</span>
                    </button>
                  );
                })}
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Prev / Next / Submit */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-40"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>
                  {answeredCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetDraft}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {currentIdx < items.length - 1 && (
                    <button
                      type="button"
                      onClick={() => setCurrentIdx((i) => Math.min(items.length - 1, i + 1))}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <span>Next</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}

                  {allAnswered && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSubmitMiniIp()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{submitting ? 'Scoring Profile...' : 'See My Career Profile'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Compact 30-Item Navigator */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold uppercase tracking-wider">Jump to Item</span>
                <span>All 30 items must be answered to compute official scores</span>
              </div>
              <div className="grid grid-cols-10 gap-1.5">
                {items.map((item, idx) => {
                  const answered = answers[item.index] !== undefined;
                  const active = idx === currentIdx;
                  return (
                    <button
                      key={item.index}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      aria-label={`Item ${item.index}${answered ? ' answered' : ' unanswered'}`}
                      className={`h-8 rounded-md text-xs font-mono font-medium transition-colors ${
                        active
                          ? 'bg-indigo-700 text-white'
                          : answered
                            ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {item.index}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MODE 2: MANUAL OFFICIAL O*NET SCORE ENTRY */}
        {mode === 'manual' && (
          <form
            onSubmit={(e) => void handleSubmitManual(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-2">
              <h1 className="text-2xl font-display font-bold text-slate-950 dark:text-white">
                Enter Official O*NET Interest Profiler Scores
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Already completed the official 60-item or 30-item O*NET Interest Profiler on{' '}
                <a
                  href={ONET_MINI_IP_METADATA.officialLinks.onlineProfiler}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-700 dark:text-teal-400 font-medium underline inline-flex items-center gap-1"
                >
                  onetinterestprofiler.org
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                ? Enter your six official scores below to explore matching O*NET® 31.0 occupations
                and preparation pathways inside ConceptLens.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Official Instrument Score Scale
              </label>
              <select
                value={manualScaleMax}
                onChange={(e) => setManualScaleMax(Number(e.target.value))}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value={40}>60-Item Short Form / My Next Move (0 – 40 per dimension)</option>
                <option value={20}>30-Item Mini-IP (0 – 20 per dimension)</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {RIASEC_ORDER.map((dim: RiasecDimension) => {
                const meta = RIASEC_DIMENSIONS[dim];
                return (
                  <div
                    key={dim}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40"
                  >
                    <label
                      htmlFor={`manual-${dim}`}
                      className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {meta.name} ({dim})
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2">
                      {meta.shortFocus}
                    </p>
                    <input
                      id={`manual-${dim}`}
                      type="number"
                      min={0}
                      max={manualScaleMax}
                      required
                      value={manualScores[dim]}
                      onChange={(e) =>
                        setManualScores((prev) => ({
                          ...prev,
                          [dim]: Math.max(0, Math.min(manualScaleMax, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                );
              })}
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
              >
                <span>{submitting ? 'Matching Occupations...' : 'Generate Career Matches'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
          {ONET_MINI_IP_METADATA.prescribedAttribution}
        </div>
      </footer>
    </div>
  );
};
