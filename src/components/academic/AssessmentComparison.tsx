/**
 * Assessment comparison (HorizonX charts/period-compare pattern): pick two assessments and compare
 * CLO-level cohort results and individual movement across the threshold. Read-only; every number
 * comes from the deterministic outcomeEngine snapshot (cloSummaries[].assessmentTrend and
 * studentSummaries[].cloMap[].assessmentHistory). Nothing is recomputed differently here.
 */
import { useMemo, useState } from 'react';
import { ArrowRight, GitCompareArrows, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { roundDisplay } from '../../lib/outcomeEngine';
import type { CourseAnalyticsSnapshot, CourseRecord } from '../../types/academic';
import { EmptyState, SectionCard, SelectField, StatCard, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';

type Metric = 'average' | 'attainment';

export function AssessmentComparison({
  course,
  analytics,
  threshold,
}: {
  course: CourseRecord;
  analytics: CourseAnalyticsSnapshot;
  threshold: number;
}) {
  const t = useT();

  // Assessments that carry CLO evidence, in teaching order.
  const options = useMemo(() => {
    const ids = new Set<string>();
    analytics.cloSummaries.forEach((c) => c.assessmentTrend.forEach((p) => ids.add(p.assessmentId)));
    return analytics.assessmentSummaries
      .filter((a) => ids.has(a.assessmentId))
      .sort((a, b) => a.academicWeek - b.academicWeek);
  }, [analytics]);

  const [aId, setAId] = useState<string>(() => options[0]?.assessmentId ?? '');
  const [bId, setBId] = useState<string>(() => options[options.length - 1]?.assessmentId ?? '');
  const [metric, setMetric] = useState<Metric>('average');

  const rows = useMemo(
    () =>
      analytics.cloSummaries.map((clo) => {
        const pa = clo.assessmentTrend.find((p) => p.assessmentId === aId) ?? null;
        const pb = clo.assessmentTrend.find((p) => p.assessmentId === bId) ?? null;
        const va = pa ? (metric === 'average' ? pa.averagePercent : pa.attainmentPercent) : null;
        const vb = pb ? (metric === 'average' ? pb.averagePercent : pb.attainmentPercent) : null;

        let improved = 0;
        let regressed = 0;
        const movedUp: string[] = [];
        Object.values(analytics.studentSummaries).forEach((s) => {
          if (s.enrolmentStatus !== 'active') return;
          const hist = s.cloMap[clo.cloId]?.assessmentHistory ?? [];
          const ha = hist.find((h) => h.assessmentId === aId);
          const hb = hist.find((h) => h.assessmentId === bId);
          if (!ha || !hb) return;
          if (ha.percent < threshold && hb.percent >= threshold) {
            improved += 1;
            movedUp.push(s.fullName);
          } else if (ha.percent >= threshold && hb.percent < threshold) {
            regressed += 1;
          }
        });

        return {
          clo,
          va,
          vb,
          delta: va !== null && vb !== null ? vb - va : null,
          improved,
          regressed,
          movedUp,
        };
      }),
    [analytics, aId, bId, metric, threshold],
  );

  if (options.length < 2) {
    return (
      <EmptyState
        icon={<GitCompareArrows />}
        title={t('Two assessed assessments are needed to compare.')}
        description={t('Once a second assessment has approved, CLO-mapped marks, its results appear here side by side.')}
      />
    );
  }

  const comparable = rows.filter((r) => r.delta !== null);
  const avgDelta = comparable.length ? comparable.reduce((s, r) => s + (r.delta ?? 0), 0) / comparable.length : null;
  const totalImproved = rows.reduce((s, r) => s + r.improved, 0);
  const totalRegressed = rows.reduce((s, r) => s + r.regressed, 0);
  const shortName = (name: string) => name.split('(')[0].trim() || name;
  const nameA = shortName(options.find((o) => o.assessmentId === aId)?.name ?? '—');
  const nameB = shortName(options.find((o) => o.assessmentId === bId)?.name ?? '—');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-raise lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="space-y-1.5">
            <span className="block text-xs font-medium text-muted">{t('Baseline assessment')}</span>
            <SelectField value={aId} onChange={(e) => setAId(e.target.value)} className="w-full sm:w-56">
              {options.map((o) => (
                <option key={o.assessmentId} value={o.assessmentId}>
                  {o.name.split('(')[0].trim() || o.name} · {t('W{n}', { n: o.academicWeek })}
                </option>
              ))}
            </SelectField>
          </label>
          <ArrowRight className="mb-2.5 hidden size-4 text-faint sm:block" aria-hidden />
          <label className="space-y-1.5">
            <span className="block text-xs font-medium text-muted">{t('Compared assessment')}</span>
            <SelectField value={bId} onChange={(e) => setBId(e.target.value)} className="w-full sm:w-56">
              {options.map((o) => (
                <option key={o.assessmentId} value={o.assessmentId}>
                  {o.name.split('(')[0].trim() || o.name} · {t('W{n}', { n: o.academicWeek })}
                </option>
              ))}
            </SelectField>
          </label>
        </div>
        <Tabs
          variant="segmented"
          size="sm"
          label={t('Comparison metric')}
          value={metric}
          onChange={setMetric}
          items={[
            { value: 'average', label: t('Cohort average') },
            { value: 'attainment', label: t('% meeting threshold') },
          ]}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('CLOs compared')} value={`${comparable.length} / ${rows.length}`} icon={<GitCompareArrows />} tone="accent" />
        <StatCard
          label={t('Average change')}
          value={avgDelta === null ? '—' : `${avgDelta > 0 ? '+' : ''}${roundDisplay(avgDelta)}`}
          unit="pp"
          icon={avgDelta !== null && avgDelta < 0 ? <TrendingDown /> : <TrendingUp />}
          tone={avgDelta === null ? 'neutral' : avgDelta >= 0 ? 'attained' : 'gap'}
        />
        <StatCard
          label={t('Moved from gap to met')}
          value={totalImproved}
          icon={<Users />}
          tone="attained"
          hint={t('Student × CLO pairs crossing {n}%', { n: threshold })}
        />
        <StatCard label={t('Fell below threshold')} value={totalRegressed} icon={<Users />} tone="gap" />
      </div>

      <SectionCard
        title={t('{a} vs {b}', { a: nameA, b: nameB })}
        description={metric === 'average' ? t('Cohort average score per CLO.') : t('Share of assessed students at or above the individual threshold.')}
        actions={
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-4 rounded-full bg-line-strong" />
              {nameA}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-4 rounded-full bg-accent" />
              {nameB}
            </span>
          </div>
        }
        padded={false}
      >
        <ul className="m-0 list-none divide-y divide-line p-0">
          {rows.map((r) => (
            <li key={r.clo.cloId} className="grid gap-3 px-5 py-4 md:grid-cols-[72px_1fr_96px_minmax(0,220px)] md:items-center">
              <div>
                <span className="text-[13px] font-semibold text-accent-text">{r.clo.cloCode}</span>
                <p className="m-0 truncate text-xs text-faint md:hidden">{r.clo.shortDescription}</p>
              </div>
              <div className="space-y-1.5">
                <p className="m-0 hidden truncate text-xs text-muted md:block" title={r.clo.officialWording}>
                  {r.clo.shortDescription}
                </p>
                <Bar value={r.va} className="bg-line-strong" label={nameA} />
                <Bar value={r.vb} className="bg-accent" label={nameB} threshold={metric === 'average' ? threshold : undefined} />
              </div>
              <div className="flex md:justify-end">
                {r.delta === null ? (
                  <Badge tone="not-graded">{t('Not in both')}</Badge>
                ) : (
                  <Badge tone={r.delta > 0 ? 'attained' : r.delta < 0 ? 'gap' : 'neutral'} className="tabular-nums">
                    {r.delta > 0 ? <TrendingUp aria-hidden /> : r.delta < 0 ? <TrendingDown aria-hidden /> : null}
                    {`${r.delta > 0 ? '+' : ''}${roundDisplay(r.delta)} pp`}
                  </Badge>
                )}
              </div>
              <div className="text-xs text-muted">
                {r.improved + r.regressed === 0 ? (
                  <span className="text-faint">{t('No threshold crossings')}</span>
                ) : (
                  <span>
                    {r.improved > 0 && <span className="font-medium text-attained">{t('{n} gap → met', { n: r.improved })}</span>}
                    {r.improved > 0 && r.regressed > 0 && ' · '}
                    {r.regressed > 0 && <span className="font-medium text-gap">{t('{n} met → gap', { n: r.regressed })}</span>}
                    {r.movedUp.length > 0 && (
                      <span className="mt-0.5 block truncate text-faint" title={r.movedUp.join(', ')}>
                        {r.movedUp.slice(0, 3).join(', ')}
                        {r.movedUp.length > 3 ? ` +${r.movedUp.length - 3}` : ''}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </SectionCard>

      <p className="m-0 text-xs text-faint">
        {t('Course {code}: values come from approved, CLO-mapped exercise marks. Withdrawn students are excluded.', { code: course.courseCode })}
      </p>
    </div>
  );
}

function Bar({ value, className, label, threshold }: { value: number | null; className: string; label: string; threshold?: number }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-2 flex-1 rounded-full bg-subtle" role="img" aria-label={`${label}: ${value === null ? '—' : `${roundDisplay(value)}%`}`}>
        <div className={cn('h-full rounded-full transition-[width] duration-300 ease-ui-out', className)} style={{ width: `${pct}%` }} />
        {threshold !== undefined && <span aria-hidden className="absolute -top-1 h-4 w-px bg-ink/50" style={{ left: `${threshold}%` }} />}
      </div>
      <span className="w-11 shrink-0 text-right text-xs font-medium text-ink tabular-nums">{value === null ? '—' : `${roundDisplay(value)}%`}</span>
    </div>
  );
}
