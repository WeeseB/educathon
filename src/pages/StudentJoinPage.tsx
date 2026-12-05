import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, QrCode, ShieldCheck } from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { useApp } from '../context/AppContext';
import type { PublicSessionState } from '../types/domain';

interface StoredSessionCache {
  participantId?: string;
  rejoinToken?: string;
}

export const StudentJoinPage: React.FC = () => {
  const { code: urlCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { isStudentAuthenticated, studentIdentity, getStudentAuthHeaders } = useApp();

  const verifiedStudentName = studentIdentity
    ? `${studentIdentity.firstName} ${studentIdentity.lastName}`.trim()
    : '';

  const [code, setCode] = useState((urlCode || '').toUpperCase());
  const [displayName, setDisplayName] = useState(verifiedStudentName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requiresPortalLogin, setRequiresPortalLogin] = useState(false);

  useEffect(() => {
    if (urlCode) {
      setCode(urlCode.toUpperCase());
    }
  }, [urlCode]);

  // Pre-fill verified student name when authenticated in Student Portal
  useEffect(() => {
    if (isStudentAuthenticated && verifiedStudentName) {
      setDisplayName((prev) => prev.trim() || verifiedStudentName);
      setRequiresPortalLogin(false);
    }
  }, [isStudentAuthenticated, verifiedStudentName]);

  const handleJoin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setError('Enter the 6-character classroom code shown by your educator.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setRequiresPortalLogin(false);
    try {
      // Check if student already joined this session in this browser tab so rejoin sends rejoinToken cleanly
      let existingParticipantId: string | undefined;
      let savedRejoinToken: string | undefined;
      try {
        const lookupRes = await fetch(
          `/api/public/sessions/code/${encodeURIComponent(cleanCode)}`
        );
        if (lookupRes.ok) {
          const lookupData = (await lookupRes.json()) as {
            sessionId: string;
            publicState?: PublicSessionState;
          };
          if (lookupData.publicState?.requireAuthenticatedJoin && !isStudentAuthenticated) {
            setRequiresPortalLogin(true);
            setError(
              'This classroom requires verified Student Portal sign-in before joining.'
            );
            setSubmitting(false);
            return;
          }
          const storageKey = `conceptlens_student_${lookupData.sessionId}`;
          const savedRaw =
            sessionStorage.getItem(storageKey) || localStorage.getItem(storageKey);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as StoredSessionCache;
            existingParticipantId = saved.participantId;
            savedRejoinToken = saved.rejoinToken;
            localStorage.removeItem(storageKey);
          }
        }
      } catch {
        // ignore lookup cache failure; join endpoint will validate code cleanly
      }

      const effectiveName = isStudentAuthenticated && verifiedStudentName
        ? displayName.trim() || verifiedStudentName
        : displayName.trim();

      const res = await fetch('/api/sessions/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getStudentAuthHeaders(),
        },
        body: JSON.stringify({
          code: cleanCode,
          displayName: effectiveName || undefined,
          existingParticipantId,
          ...(savedRejoinToken ? { rejoinToken: savedRejoinToken } : {}),
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        if ((res.status === 401 || res.status === 403) && !isStudentAuthenticated) {
          setRequiresPortalLogin(true);
        }
        setError(body.error || 'Could not join that classroom.');
        return;
      }

      const resolvedRejoinToken =
        (typeof body.rejoinToken === 'string' && body.rejoinToken) || savedRejoinToken;

      try {
        sessionStorage.setItem(
          `conceptlens_student_${body.sessionId}`,
          JSON.stringify({
            sessionId: body.sessionId,
            code: cleanCode,
            participantId: body.participant.id,
            displayName: body.participant.displayName,
            studentToken: body.studentToken,
            rejoinToken: resolvedRejoinToken,
            submittedQuestionKeys: body.submittedQuestionKeys || [],
          })
        );
        localStorage.removeItem(`conceptlens_student_${body.sessionId}`);
      } catch {
        // ignore storage quota errors
      }

      navigate(`/classroom/${encodeURIComponent(body.sessionId)}`, {
        state: {
          participant: body.participant,
          studentToken: body.studentToken,
          rejoinToken: resolvedRejoinToken,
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
              Enter the 6-character classroom code from your educator&apos;s screen.
            </p>
          </div>

          {isStudentAuthenticated && studentIdentity && (
            <div className="mb-5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-3.5 text-xs text-teal-900 dark:text-teal-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Verified Student Identity Active: {verifiedStudentName} ({studentIdentity.studentId})
                </div>
                <p className="text-teal-800/90 dark:text-teal-300 mt-0.5">
                  Your verified name is pre-filled for 1-click classroom entry.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={(e) => void handleJoin(e)} className="space-y-5" noValidate>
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
                placeholder="e.g. A7K4M2"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  if (error) setError(null);
                }}
                className="w-full px-4 py-3 text-lg font-mono tracking-widest uppercase bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label
                htmlFor="student-name-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Display name{' '}
                <span className="text-slate-400 font-normal">
                  {isStudentAuthenticated ? '(verified)' : '(optional)'}
                </span>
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
                className="p-3.5 text-sm text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg space-y-2"
              >
                <p>{error}</p>
                {requiresPortalLogin && (
                  <Link
                    to="/student"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300 underline"
                  >
                    Sign in via Student Portal →
                  </Link>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer"
            >
              {submitting
                ? 'Joining Classroom...'
                : isStudentAuthenticated && verifiedStudentName
                  ? `Join as ${verifiedStudentName}`
                  : 'Join Classroom'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck
              className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              Privacy notice: ConceptLens stores your session membership in tab-scoped session
              storage only. Individual answers are never publicly ranked on the classroom screen.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
