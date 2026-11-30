import React, { useState } from 'react';
import { CalendarRange, CheckCircle2, Clock, FileCheck2, Info } from 'lucide-react';
import { Callout, DataFrame, Overline, ProgressBar, SectionCard, SelectField, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';
import type {
  ChapterStatus,
  CourseAnalyticsSnapshot,
  CourseAssessment,
  CourseRecord,
} from '../../types/academic';

interface TeachingProgressTabProps {
  course: CourseRecord;
  assessments: CourseAssessment[];
  analytics: CourseAnalyticsSnapshot;
  onUpdateCourse: (
    patch: Partial<CourseRecord>,
    auditCategory: 'syllabus' | 'policy',
    auditSummary: string
  ) => Promise<void>;
}

export const TeachingProgressTab: React.FC<TeachingProgressTabProps> = ({
  course,
  assessments,
  analytics,
  onUpdateCourse,
}) => {
  const t = useT();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setChapterStatus = async (chapterId: string, status: ChapterStatus) => {
    setSaving(true);
    try {
      const nextChapters = course.chapters.map((ch) =>
        ch.id === chapterId
          ? {
              ...ch,
              status,
              completedAt: status === 'completed' ? new Date().toISOString() : null,
            }
          : ch
      );
      await onUpdateCourse(
        { chapters: nextChapters },
        'syllabus',
        `Marked chapter status as ${status}.`
      );
    } finally {
      setSaving(false);
    }
  };

  const bulkMarkCompleted = async () => {
    if (selectedIds.length === 0) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const nextChapters = course.chapters.map((ch) =>
        selectedIds.includes(ch.id) ? { ...ch, status: 'completed' as const, completedAt: now } : ch
      );
      await onUpdateCourse(
        { chapters: nextChapters },
        'syllabus',
        `Marked ${selectedIds.length} chapters as completed.`
      );
      setSelectedIds([]);
    } finally {
      setSaving(false);
    }
  };

  const updateCurrentWeek = async (week: number) => {
    await onUpdateCourse(
      { currentWeek: week },
      'syllabus',
      `Updated current academic week to Week ${week}.`
    );
  };

  const weeks = Array.from({ length: course.totalWeeks }, (_, i) => i + 1);
  const cloCode = (id: string) => course.clos.find((c) => c.id === id)?.code ?? id;
  const coveragePct = (analytics.completedChaptersTotal / Math.max(1, analytics.totalChapters)) * 100;
  const gridCols = { gridTemplateColumns: `repeat(${course.totalWeeks}, minmax(44px, 1fr))` };

  const statusLabel = (st: ChapterStatus) =>
    st === 'not_started' ? t('Not Recorded') : st === 'in_progress' ? t('In Progress') : t('Completed');

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="rounded-card border border-line bg-surface p-5 shadow-raise">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <Overline className="flex items-center gap-1.5">
                <CalendarRange className="size-3.5" aria-hidden />
                {t('Semester Teaching Timeline ({n} Weeks)', { n: course.totalWeeks })}
              </Overline>
              <p className="m-0 text-sm leading-6 text-ink">
                {t('By the end of Week {w}, {s} chapter blocks are scheduled; {c} have been marked complete.', {
                  w: course.currentWeek,
                  s: analytics.scheduledChaptersByCurrentWeek,
                  c: analytics.completedChaptersByCurrentWeek,
                })}
              </p>
            </div>
            <label className="flex shrink-0 items-center gap-2">
              <span className="text-[13px] font-medium text-muted">{t('Current Academic Week')}</span>
              <SelectField value={course.currentWeek} onChange={(e) => void updateCurrentWeek(Number(e.target.value))}>
                {weeks.map((w) => (
                  <option key={w} value={w}>
                    {t('Week {n}', { n: w })}
                  </option>
                ))}
              </SelectField>
            </label>
          </div>
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-muted">{t('Chapters marked complete')}</span>
              <span className="text-faint tabular-nums">
                {analytics.completedChaptersTotal}/{analytics.totalChapters}
              </span>
            </div>
            <ProgressBar value={coveragePct} tone="attained" label={t('Chapters marked complete')} />
          </div>
        </div>
        <Callout tone="neutral" icon={<Info />} className="lg:max-w-sm">
          {t('Unmarked chapters show “Completion not recorded” — never assumed untaught or auto-completed by elapsed time. Teaching a chapter does not prove CLO attainment.')}
        </Callout>
      </div>

      {/* Semester timeline (Kanban timeline-view pattern) */}
      <SectionCard
        title={t('Semester timeline')}
        description={t('Select a week to set the current teaching week.')}
        actions={
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <LegendDot className="bg-attained" label={t('Completed')} />
            <LegendDot className="bg-accent" label={t('In Progress')} />
            <LegendDot className="bg-line-strong" label={t('Not Recorded')} />
            <LegendDot className="bg-partial" label={t('Assessment')} />
          </div>
        }
        padded={false}
      >
        <DataFrame className="rounded-none border-0" label={t('Semester timeline')}>
          <div className="min-w-[760px] p-4">
            {/* Week header */}
            <div className="grid gap-1" style={gridCols}>
              {weeks.map((w) => {
                const isCurrent = w === course.currentWeek;
                const isPast = w < course.currentWeek;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => void updateCurrentWeek(w)}
                    aria-pressed={isCurrent}
                    aria-label={t('Set current week to {n}', { n: w })}
                    className={cn(
                      'h-9 rounded-[8px] text-xs font-semibold tabular-nums transition-colors',
                      isCurrent ? 'bg-accent text-accent-fg shadow-raise' : isPast ? 'bg-subtle text-muted hover:bg-active' : 'text-faint hover:bg-hover',
                    )}
                  >
                    {t('W{n}', { n: w })}
                  </button>
                );
              })}
            </div>

            {/* Assessment markers */}
            <div className="mt-1 grid gap-1" style={gridCols}>
              {weeks.map((w) => {
                const due = assessments.filter((a) => a.academicWeek === w);
                return (
                  <div key={w} className="flex h-6 items-center justify-center">
                    {due.length > 0 && (
                      <span
                        title={due.map((a) => a.name).join(', ')}
                        className="inline-flex h-5 max-w-full items-center gap-1 truncate rounded-full bg-partial-soft px-1.5 text-[10px] font-semibold text-partial"
                      >
                        <FileCheck2 className="size-3 shrink-0" aria-hidden />
                        {t('Exam')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Chapter bars */}
            <div className="relative mt-2 space-y-1.5">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 w-px bg-accent/40"
                style={{ left: `calc(${((course.currentWeek - 0.5) / course.totalWeeks) * 100}%)` }}
              />
              {course.chapters.map((ch) => (
                <div key={ch.id} className="grid gap-1" style={gridCols}>
                  <div
                    title={`${ch.chapterNumber} — ${ch.title}`}
                    style={{ gridColumn: `${Math.max(1, ch.startWeek)} / ${Math.min(course.totalWeeks, ch.endWeek) + 1}` }}
                    className={cn(
                      'flex h-8 min-w-0 items-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium',
                      ch.status === 'completed'
                        ? 'bg-attained-soft text-attained ring-1 ring-attained/20 ring-inset'
                        : ch.status === 'in_progress'
                          ? 'bg-accent-soft text-accent-text ring-1 ring-accent/20 ring-inset'
                          : ch.endWeek < course.currentWeek
                            ? 'bg-[repeating-linear-gradient(135deg,var(--ui-partial-soft)_0_6px,transparent_6px_12px)] text-partial ring-1 ring-partial/25 ring-inset'
                            : 'bg-subtle text-muted ring-1 ring-line ring-inset',
                    )}
                  >
                    {ch.status === 'completed' && <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />}
                    <span className="truncate">
                      {ch.chapterNumber} · {ch.title}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </DataFrame>
      </SectionCard>

      {/* Chapter checklist */}
      <SectionCard
        title={t('Chapters & Weekly Teaching Units')}
        description={t('{c}/{n} marked complete', { c: analytics.completedChaptersTotal, n: analytics.totalChapters })}
        actions={
          selectedIds.length > 0 && (
            <Button variant="primary" size="sm" onClick={() => void bulkMarkCompleted()} disabled={saving}>
              <CheckCircle2 aria-hidden />
              {t('Mark {n} Selected Complete', { n: selectedIds.length })}
            </Button>
          )
        }
        padded={false}
      >
        <ul className="m-0 list-none divide-y divide-line p-0">
          {course.chapters.map((ch) => {
            const isPastNotRecorded = ch.endWeek < course.currentWeek && ch.status === 'not_started';
            const checked = selectedIds.includes(ch.id);
            const weekAssessments = assessments.filter((a) => a.academicWeek >= ch.startWeek && a.academicWeek <= ch.endWeek);
            return (
              <li key={ch.id} className={cn('flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between', checked && 'bg-accent-soft/60')}>
                <div className="flex min-w-0 items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setSelectedIds((prev) => (e.target.checked ? [...prev, ch.id] : prev.filter((id) => id !== ch.id)))}
                    className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--ui-accent)]"
                    aria-label={`Select ${ch.chapterNumber}`}
                  />
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral" className="tabular-nums">
                        {t('Weeks {a}–{b}', { a: ch.startWeek, b: ch.endWeek })}
                      </Badge>
                      <span className="text-sm font-semibold text-ink">
                        {ch.chapterNumber}: {ch.title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      {ch.cloIds.length === 0 ? (
                        <span className="text-faint">{t('No CLOs linked')}</span>
                      ) : (
                        ch.cloIds.map((id) => (
                          <Badge key={id} size="sm" tone="accent">
                            {cloCode(id)}
                          </Badge>
                        ))
                      )}
                      {ch.teachingMethods.length > 0 && <span className="ml-1 text-faint">· {ch.teachingMethods.join(', ')}</span>}
                    </div>
                    {(isPastNotRecorded || weekAssessments.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {isPastNotRecorded && (
                          <Badge tone="partial">
                            <Clock aria-hidden /> {t('Completion not recorded')}
                          </Badge>
                        )}
                        {weekAssessments.length > 0 && (
                          <Badge tone="info">
                            <FileCheck2 aria-hidden />
                            {t('Assessment in block')}: {weekAssessments.map((a) => a.name).join('; ')}
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0">
                  <Tabs
                    variant="segmented"
                    size="sm"
                    label={t('Status for {ch}', { ch: ch.chapterNumber })}
                    value={ch.status}
                    onChange={(st) => {
                      if (!saving && st !== ch.status) void setChapterStatus(ch.id, st);
                    }}
                    items={(['not_started', 'in_progress', 'completed'] as const).map((st) => ({ value: st, label: statusLabel(st) }))}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </SectionCard>
    </div>
  );
};

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('size-2.5 rounded-full', className)} />
      {label}
    </span>
  );
}
