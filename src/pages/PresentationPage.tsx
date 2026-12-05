import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Maximize2, Minimize2, Users } from 'lucide-react';
import { MathText } from '../components/MathText';
import type { PublicSessionState } from '../types/domain';

interface PresentationPayload {
  publicState: PublicSessionState;
  aggregateMisconceptions: Array<{
    misconceptionId: string;
    title: string;
    studentsAssessed: number;
    studentsWithSupportingEvidence: number;
    studentsWithRepeatedIndication: number;
  }>;
  interventionSummaries: Array<{
    misconceptionTitle: string;
    matchedStudentCount: number;
    matchedBeforePercent: number | null;
    matchedAfterPercent: number | null;
    percentagePointChange: number | null;
  }>;
}

export const PresentationPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<PresentationPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const loadData = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/presentation`);
      if (!res.ok) {
        setError('Presentation classroom session not found.');
        return;
      }
      const body = (await res.json()) as PresentationPayload;
      setData(body);
      setError(null);
    } catch {
      setError('Unable to reach classroom stream.');
    }
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    void loadData();

    const es = new EventSource(`/api/sessions/${encodeURIComponent(sessionId)}/stream`);
    es.onmessage = () => {
      void loadData();
    };
    const poll = setInterval(() => void loadData(), 6000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [sessionId, loadData]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore if fullscreen blocked by iframe sandbox
    }
  };

  if (error) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <h1 className="text-2xl font-display font-bold mb-3">Presentation unavailable</h1>
        <p className="text-slate-400 mb-6">{error}</p>
        <Link
          to={
            sessionId
              ? `/live-studio?session=${encodeURIComponent(sessionId)}&tab=live`
              : '/live-studio'
          }
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-semibold"
        >
          Return to Live Quiz Studio
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-200 flex items-center justify-center text-lg">
        Loading classroom display...
      </div>
    );
  }

  const { publicState, aggregateMisconceptions, interventionSummaries } = data;
  const joinUrl = `${window.location.origin}/join/${publicState.code}`;
  const controlsUrl = `/live-studio?session=${encodeURIComponent(publicState.sessionId)}${
    publicState.courseId ? `&courseId=${encodeURIComponent(publicState.courseId)}` : ''
  }&tab=live`;
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-50 flex flex-col">
      {/* High-Contrast Projector Header */}
      <header className="px-8 py-5 border-b border-slate-800 flex items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <span className="text-2xl font-display font-extrabold tracking-tight text-white whitespace-nowrap">
            ConceptLens
          </span>
          <span className="text-slate-600" aria-hidden="true">
            |
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-display font-semibold text-slate-100 truncate">
              {publicState.title}
            </h1>
            <p className="text-sm text-slate-400 truncate">
              {publicState.subject} · {publicState.topic}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <div className="flex items-center gap-2 text-lg font-mono tabular-nums text-teal-300">
            <Users className="w-5 h-5" aria-hidden="true" />
            <span>{publicState.participantCount} joined</span>
          </div>
          <div className="px-3.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg font-mono text-lg font-bold tracking-widest text-white">
            {publicState.code}
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
            className="p-2.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
          <Link
            to={controlsUrl}
            className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Controls
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-8 py-10 flex flex-col justify-center">
        {/* LOBBY VIEW: Large QR & Joining Instructions */}
        {(publicState.state === 'CREATED' || publicState.state === 'LOBBY') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-lg font-medium text-teal-400">
                {publicState.requireAuthenticatedJoin
                  ? 'Join from any smartphone — verified Student Portal sign-in required'
                  : 'Join from any smartphone — no account required'}
              </p>
              <h2 className="text-5xl font-display font-extrabold tracking-tight text-white leading-tight">
                Scan the QR code or enter code{' '}
                <span className="font-mono text-indigo-300">{publicState.code}</span>
              </h2>
              <p className="text-xl text-slate-300 font-mono break-all">{joinUrl}</p>
              <div className="pt-4 flex items-center gap-8 text-slate-300">
                <div>
                  <p className="text-5xl font-mono font-bold tabular-nums text-white">
                    {publicState.participantCount}
                  </p>
                  <p className="text-sm text-slate-400 mt-1">Students connected</p>
                </div>
                <div className="h-12 w-px bg-slate-800" aria-hidden="true" />
                <div>
                  <p className="text-5xl font-mono font-bold tabular-nums text-white">
                    {publicState.questionCount}
                  </p>
                  <p className="text-sm text-slate-400 mt-1">Prepared diagnostic questions</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center">
              <div className="bg-white p-7 rounded-2xl">
                <QRCodeSVG value={joinUrl} size={300} level="M" includeMargin={false} />
                <p className="text-center font-mono text-2xl font-bold text-slate-900 tracking-widest mt-4">
                  {publicState.code}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ACTIVE / CLOSED QUESTION VIEW */}
        {(publicState.state === 'QUESTION_ACTIVE' || publicState.state === 'QUESTION_CLOSED') &&
          publicState.activeQuestion && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <p className="text-lg font-medium text-indigo-300 tabular-nums">
                  Question {publicState.activeQuestion.questionIndex} of{' '}
                  {publicState.activeQuestion.totalQuestions}
                  {publicState.state === 'QUESTION_CLOSED' ? ' · Submissions closed' : ' · Accepting responses'}
                </p>
                <p className="text-2xl font-mono font-bold tabular-nums text-teal-300">
                  {publicState.activeResponseCount} / {publicState.participantCount} submitted
                </p>
              </div>

              <h2 className="text-4xl font-display font-bold text-white leading-snug">
                <MathText text={publicState.activeQuestion.text} />
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                {publicState.activeQuestion.options.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className="bg-slate-900 border border-slate-700 rounded-xl p-6 flex items-center gap-5"
                  >
                    <span className="w-12 h-12 rounded-xl bg-indigo-950 border border-indigo-700 text-indigo-200 font-mono text-2xl font-bold flex items-center justify-center shrink-0">
                      {letters[idx] ?? idx + 1}
                    </span>
                    <span className="text-2xl text-slate-100 leading-snug">
                      <MathText text={opt.text} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* RELEASED AGGREGATE RESULTS & MISCONCEPTION INSIGHTS (NEVER EXPOSES INDIVIDUAL NAMES) */}
        {publicState.state === 'RESULTS' &&
          publicState.activeQuestion &&
          publicState.releasedSummary && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <p className="text-lg font-medium text-emerald-400">
                  Aggregate Class Results · {publicState.releasedSummary.totalResponses} responses
                </p>
                <p className="text-sm text-slate-400">
                  Public display — individual student responses remain private
                </p>
              </div>

              <h2 className="text-3xl font-display font-bold text-white">
                <MathText text={publicState.activeQuestion.text} />
              </h2>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-7 space-y-4">
                  {publicState.releasedSummary.diagnosticInsights.map((item, idx) => (
                    <div
                      key={item.optionId}
                      className={`p-5 rounded-xl border ${
                        item.isCorrect
                          ? 'bg-emerald-950/50 border-emerald-500'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 mb-2">
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-lg font-bold text-slate-400">
                            {letters[idx]}
                          </span>
                          <span className="text-xl font-semibold text-white">
                            <MathText text={item.optionText} />
                          </span>
                          {item.isCorrect && (
                            <span className="text-sm font-semibold text-emerald-400">
                              Correct
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xl font-bold tabular-nums text-white">
                          {item.percentage}% ({item.count})
                        </span>
                      </div>
                      <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={item.isCorrect ? 'h-full bg-emerald-500' : 'h-full bg-violet-500'}
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                      {!item.isCorrect && item.diagnosticStatus === 'diagnostic' && item.count > 0 && (
                        <p className="text-sm text-violet-300 mt-2.5">
                          Possible reasoning pattern: <MathText text={item.reasoningPathway} />
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="lg:col-span-5 space-y-5">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-sm font-semibold text-slate-400 mb-2">Explanation</h3>
                    <p className="text-lg text-slate-100 leading-relaxed">
                      <MathText text={publicState.releasedSummary.explanation} />
                    </p>
                  </div>

                  {interventionSummaries.length > 0 && (
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                      <h3 className="text-sm font-semibold text-teal-400 mb-3">
                        Before &amp; After Intervention (Matched Cohort)
                      </h3>
                      {interventionSummaries.map((iv, i) => (
                        <div key={i} className="space-y-2">
                          <p className="text-base font-medium text-white">{iv.misconceptionTitle}</p>
                          <div className="grid grid-cols-3 gap-3 pt-1 font-mono tabular-nums">
                            <div>
                              <p className="text-xs text-slate-400">Before</p>
                              <p className="text-2xl font-bold text-slate-200">
                                {iv.matchedBeforePercent ?? '—'}%
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400">After</p>
                              <p className="text-2xl font-bold text-emerald-400">
                                {iv.matchedAfterPercent ?? '—'}%
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400">Change</p>
                              <p className="text-2xl font-bold text-teal-300">
                                {iv.percentagePointChange !== null
                                  ? `${iv.percentagePointChange >= 0 ? '+' : ''}${iv.percentagePointChange} pp`
                                  : '—'}
                              </p>
                            </div>
                          </div>
                          <p className="text-xs text-slate-400">
                            Based on {iv.matchedStudentCount} students who answered both items.
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        {/* COMPLETED SUMMARY */}
        {publicState.state === 'COMPLETED' && (
          <div className="max-w-4xl mx-auto text-center space-y-6">
            <h2 className="text-4xl font-display font-bold text-white">Assessment Complete</h2>
            <p className="text-xl text-slate-300">
              {publicState.participantCount} students participated in {publicState.title}.
            </p>
            {aggregateMisconceptions.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left pt-4">
                {aggregateMisconceptions.slice(0, 4).map((m) => (
                  <div
                    key={m.misconceptionId}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-5"
                  >
                    <p className="text-base font-semibold text-white">{m.title}</p>
                    <p className="text-sm text-slate-400 mt-1 tabular-nums">
                      {m.studentsWithSupportingEvidence} of {m.studentsAssessed} assessed students
                      showed supporting responses ({m.studentsWithRepeatedIndication} repeated)
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
