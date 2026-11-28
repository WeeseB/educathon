import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, QrCode, ShieldCheck } from 'lucide-react';
import { TopNav } from '../components/TopNav';

export const StudentJoinPage: React.FC = () => {
  const { code: urlCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const [code, setCode] = useState((urlCode || '').toUpperCase());
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (urlCode) {
      setCode(urlCode.toUpperCase());
    }
  }, [urlCode]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setError('Enter the 6-character classroom code shown by your teacher.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      // Check if student already joined a session with this code so browser refresh / rejoin doesn't duplicate
      let existingParticipantId: string | undefined;
      try {
        const lookupRes = await fetch(`/api/public/sessions/code/${encodeURIComponent(cleanCode)}`);
        if (lookupRes.ok) {
          const lookupData = (await lookupRes.json()) as { sessionId: string };
          const savedRaw = localStorage.getItem(`conceptlens_student_${lookupData.sessionId}`);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as { participantId?: string };
            existingParticipantId = saved.participantId;
          }
        }
      } catch {
        // ignore lookup cache failure; join endpoint will validate code cleanly
      }

      const res = await fetch('/api/sessions/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          displayName: displayName.trim() || undefined,
          existingParticipantId,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        setError(body.error || 'Could not join that classroom.');
        return;
      }

      try {
        localStorage.setItem(
          `conceptlens_student_${body.sessionId}`,
          JSON.stringify({
            sessionId: body.sessionId,
            code: cleanCode,
            participantId: body.participant.id,
            displayName: body.participant.displayName,
            studentToken: body.studentToken,
            submittedQuestionKeys: body.submittedQuestionKeys || [],
          })
        );
      } catch {
        // ignore storage quota errors
      }

      navigate(`/classroom/${encodeURIComponent(body.sessionId)}`, {
        state: {
          participant: body.participant,
          studentToken: body.studentToken,
          initialPublicState: body.publicState,
          submittedQuestionKeys: body.submittedQuestionKeys || [],
        },
      });
    } catch {
      setError('Network connection interrupted. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-400 mb-2">
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span>Classroom Participation</span>
            </div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Join a Classroom
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
              Enter the classroom code from your teacher&apos;s screen. No account or email address
              is required.
            </p>
          </div>

          <form onSubmit={handleJoin} className="space-y-5" noValidate>
            <div>
              <label
                htmlFor="session-code-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Classroom code
              </label>
              <input
                id="session-code-input"
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={12}
                placeholder="e.g. DEMO26"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  if (error) setError(null);
                }}
                className="w-full px-4 py-3 text-lg font-mono tracking-widest uppercase bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Want to test joining right away?</span>
                <button
                  type="button"
                  onClick={() => {
                    setCode('DEMO26');
                    setError(null);
                  }}
                  className="font-mono font-medium text-indigo-700 dark:text-indigo-400 hover:underline"
                >
                  Use DEMO26
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="student-name-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Display name <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="student-name-input"
                type="text"
                maxLength={40}
                placeholder="Your first name or leave blank for an alias"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-4 py-3 text-base bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 text-sm text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              {submitting ? 'Joining Classroom...' : 'Join Classroom'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Privacy notice: ConceptLens stores only your display name or alias, a temporary
              session identifier, and your responses for this session. Individual answers are never
              publicly ranked.
            </p>
          </div>

          <div className="mt-4 text-center">
            <Link
              to="/careers"
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              Looking for Career Orientation instead? Explore Your Future →
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};
