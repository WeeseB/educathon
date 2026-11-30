/**
 * Student learning-gap dashboard. Uses only the data the student API already returns
 * (learningGaps, myOutcomes); ordering and the distance-to-threshold figure are presentation only.
 */
import { BookOpenCheck, CheckCircle2, CircleDashed, Info, Sparkles, Target, TrendingUp } from 'lucide-react';
import { roundDisplay } from '../../lib/outcomeEngine';
import type { StudentCloSummary } from '../../types/academic';
import { Callout, EmptyState, ProgressBar, SectionCard, StatCard, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { useT } from '../../i18n/t';

export interface StudentLearningGap {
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
}

export function StudentGapsDashboard({
  gaps,
  outcomes,
  threshold,
  currentWeek,
}: {
  gaps: StudentLearningGap[];
  outcomes: StudentCloSummary[];
  threshold: number | null;
  currentWeek: number;
}) {
  const t = useT();
  const below = gaps
    .filter((g) => g.type === 'below_threshold')
    .sort((a, b) => (a.latestPercent ?? 0) - (b.latestPercent ?? 0));
  const noEvidence = gaps.filter((g) => g.type === 'insufficient_evidence');
  const met = outcomes.filter((o) => o.meetsThresholdOnLatest === true);
  const closed = outcomes.filter((o) => o.meetsThresholdOnLatest === true && (o.improvementDeltaPoints ?? 0) > 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('Outcomes to revisit')} value={below.length} icon={<Target />} tone={below.length ? 'partial' : 'attained'} />
        <StatCard label={t('Outcomes met (latest)')} value={`${met.length} / ${outcomes.length}`} icon={<CheckCircle2 />} tone="attained" />
        <StatCard label={t('Gaps closed by reassessment')} value={closed.length} icon={<TrendingUp />} tone="attained" />
        <StatCard label={t('Awaiting released evidence')} value={noEvidence.length} icon={<CircleDashed />} />
      </div>

      <Callout tone="neutral" icon={<Info />}>
        {t('These are outcomes where your released marks are below the course threshold, so you can decide what to revisit. Outcomes without released evidence are listed separately — missing evidence is not poor performance.')}
      </Callout>

      {below.length === 0 ? (
        <EmptyState
          icon={<Sparkles />}
          title={t('All currently assessed learning outcomes meet the configured threshold.')}
          description={t('Keep an eye on upcoming assessments in the course schedule.')}
        />
      ) : (
        <section className="space-y-3" aria-label={t('Outcomes to revisit')}>
          {below.map((g, i) => {
            const pct = g.latestPercent ?? 0;
            const distance = threshold !== null ? Math.max(0, threshold - pct) : null;
            return (
              <article key={g.cloId} className="overflow-hidden rounded-card border border-line bg-surface shadow-raise">
                <div className="grid gap-5 p-5 lg:grid-cols-[1fr_260px]">
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-full bg-partial-soft text-xs font-semibold text-partial tabular-nums">{i + 1}</span>
                      <span className="rounded-[7px] bg-brand-ink px-2 py-0.5 text-xs font-bold tracking-wide text-white">{g.cloCode}</span>
                      <h3 className="m-0 text-[15px] font-semibold text-ink">{g.shortDescription}</h3>
                    </div>
                    <p className="m-0 text-sm leading-6 text-muted">{g.constructiveMessage}</p>
                    {g.chapters.length > 0 && (
                      <div>
                        <p className="m-0 mb-1.5 text-xs font-medium text-faint">{t('Suggested chapters to revisit')}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {g.chapters.map((ch) => (
                            <span key={ch.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-subtle/60 px-2.5 py-1 text-xs text-ink">
                              <BookOpenCheck className="size-3.5 text-accent-text" aria-hidden />
                              {ch.chapterNumber}: {ch.title}
                              <span className="text-faint">· {ch.weeks}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 rounded-control border border-line bg-subtle/40 p-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-medium text-muted">{t('Latest')}</span>
                      <span className="text-2xl font-semibold text-partial tabular-nums">{roundDisplay(pct)}%</span>
                    </div>
                    <ProgressBar value={pct} threshold={threshold ?? undefined} tone="partial" label={`${g.cloCode} ${t('Latest')}`} />
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-faint tabular-nums">
                      {threshold !== null && <span>{t('Threshold {n}%', { n: threshold })}</span>}
                      {distance !== null && distance > 0 && <span className="font-medium text-partial">{t('{n} pp to go', { n: roundDisplay(distance) })}</span>}
                    </div>
                    {g.assessmentHistory.length > 1 && <Sparkline points={g.assessmentHistory.map((h) => h.percent)} threshold={threshold} />}
                    {g.improvementDeltaPoints !== null && g.improvementDeltaPoints !== 0 && (
                      <Badge tone={g.improvementDeltaPoints > 0 ? 'attained' : 'gap'}>
                        {g.improvementDeltaPoints > 0 ? '+' : ''}
                        {roundDisplay(g.improvementDeltaPoints)} pp {t('since previous')}
                      </Badge>
                    )}
                  </div>
                </div>
                {g.assessmentHistory.length > 0 && (
                  <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line bg-subtle/40 px-5 py-2.5 text-xs text-muted">
                    {g.assessmentHistory.map((h) => (
                      <span key={h.assessmentId} className="tabular-nums">
                        <span className="text-faint">{h.assessmentName}</span> · {h.earnedMarks}/{h.maxMarks} ({roundDisplay(h.percent)}%)
                      </span>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {closed.length > 0 && (
          <SectionCard title={t('Gaps closed by reassessment')} padded={false}>
            <ul className="m-0 list-none divide-y divide-line p-0">
              {closed.map((o) => (
                <li key={o.cloId} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="text-[13px] font-semibold text-accent-text">{o.cloCode}</span>
                    <span className="ml-2 truncate text-sm text-ink">{o.shortDescription}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                    <span className="text-faint">{o.previousPercent !== null ? `${roundDisplay(o.previousPercent)}%` : '—'}</span>
                    <span className="text-faint">→</span>
                    <span className="font-semibold text-attained">{o.latestPercent !== null ? `${roundDisplay(o.latestPercent)}%` : '—'}</span>
                  </span>
                </li>
              ))}
            </ul>
          </SectionCard>
        )}

        {noEvidence.length > 0 && (
          <SectionCard
            title={t('Awaiting released evidence')}
            description={t('Not yet assessed or not yet published as of week {n}.', { n: currentWeek })}
            padded={false}
          >
            <ul className="m-0 list-none divide-y divide-line p-0">
              {noEvidence.map((g) => (
                <li key={g.cloId} className="flex items-center gap-3 px-5 py-3">
                  <CircleDashed className="size-4 shrink-0 text-faint" aria-hidden />
                  <span className="text-[13px] font-semibold text-muted">{g.cloCode}</span>
                  <span className="truncate text-sm text-ink">{g.shortDescription}</span>
                </li>
              ))}
            </ul>
          </SectionCard>
        )}
      </div>
    </div>
  );
}

function Sparkline({ points, threshold }: { points: number[]; threshold: number | null }) {
  const w = 220;
  const h = 40;
  const x = (i: number) => (points.length === 1 ? w / 2 : (i / (points.length - 1)) * (w - 8) + 4);
  const y = (v: number) => h - 4 - (Math.max(0, Math.min(100, v)) / 100) * (h - 8);
  const d = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-full" role="img" aria-label={points.map((p) => `${roundDisplay(p)}%`).join(' → ')}>
      {threshold !== null && <line x1={0} x2={w} y1={y(threshold)} y2={y(threshold)} stroke="var(--ui-border-strong)" strokeDasharray="3 3" />}
      <path d={d} fill="none" stroke="var(--ui-accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {points.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={3} className={cn(threshold !== null && v >= threshold ? 'fill-attained' : 'fill-partial')} />
      ))}
    </svg>
  );
}
