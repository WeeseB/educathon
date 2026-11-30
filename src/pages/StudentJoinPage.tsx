import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Compass, Loader2, QrCode, ShieldCheck } from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { useT } from '../i18n/t';
import { Badge } from '../design/ui/Badge';
import { FIELD } from '../design/ui/Input';
import { cn } from '../design/components';

export const StudentJoinPage: React.FC = () => {
  const { code: urlCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const t = useT();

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
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <TopNav />

      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:py-16">
        <div className="w-full max-w-md space-y-4">
          <div className="rounded-card border border-line bg-surface p-5 shadow-raise sm:p-8">
            <div className="mb-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="hidden size-11 items-center justify-center rounded-[12px] bg-accent-soft text-accent-text">
                  <QrCode className="size-5" aria-hidden="true" />
                </span>
                <Badge tone="formative">{t('Classroom Participation')}</Badge>
              </div>
              <h1 className="m-0 text-2xl font-semibold tracking-tight text-ink">{t('Join a Classroom')}</h1>
              <p className="m-0 text-sm leading-6 text-muted">
                {t("Enter the classroom code from your teacher's screen. No account or email address is required.")}
              </p>
            </div>

            <form onSubmit={handleJoin} className="space-y-5" noValidate>
              <div>
                <label htmlFor="session-code-input" className="mb-1.5 block text-sm font-medium text-ink">
                  {t('Classroom code')}
                </label>
                <input
                  id="session-code-input"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={12}
                  placeholder={t('e.g. DEMO26')}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                    if (error) setError(null);
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'join-error' : undefined}
                  className={cn(
                    FIELD,
                    'h-16 px-4 text-center font-mono text-2xl font-semibold tracking-[0.35em] uppercase placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:normal-case',
                    error && 'ring-2 ring-gap/40',
                  )}
                />
                <div className="mt-2 flex items-center justify-between gap-3 text-xs text-faint">
                  <span>{t('Want to test joining right away?')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCode('DEMO26');
                      setError(null);
                    }}
                    className="inline-flex min-h-9 items-center rounded-control px-2 font-mono font-semibold text-accent-text hover:bg-accent-soft"
                  >
                    {t('Use DEMO26')}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="student-name-input" className="mb-1.5 block text-sm font-medium text-ink">
                  {t('Display name')} <span className="font-normal text-faint">{t('(optional)')}</span>
                </label>
                <input
                  id="student-name-input"
                  type="text"
                  maxLength={40}
                  placeholder={t('Your first name or leave blank for an alias')}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={cn(FIELD, 'h-12 px-4 text-base')}
                />
              </div>

              {error && (
                <div
                  id="join-error"
                  role="alert"
                  className="flex items-start gap-2.5 rounded-control border border-gap/20 bg-gap-soft p-3.5 text-sm text-ink"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-gap" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-control bg-accent px-5 py-3 text-base font-semibold text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60"
              >
                {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {submitting ? t('Joining Classroom...') : t('Join Classroom')}
                {!submitting && <ArrowRight className="size-4" aria-hidden="true" />}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 border-t border-line pt-5 text-xs text-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-attained" aria-hidden="true" />
              <p className="m-0 leading-relaxed">
                {t('Privacy notice: ConceptLens stores only your display name or alias, a temporary session identifier, and your responses for this session. Individual answers are never publicly ranked.')}
              </p>
            </div>
          </div>

          <Link
            to="/careers"
            className="flex min-h-12 items-center justify-center gap-2 rounded-card border border-line bg-surface px-4 text-sm font-medium text-attained transition-colors hover:bg-hover"
          >
            <Compass className="size-4" aria-hidden="true" />
            {t('Looking for Career Orientation instead? Explore Your Future →')}
          </Link>
        </div>
      </main>
    </div>
  );
};
