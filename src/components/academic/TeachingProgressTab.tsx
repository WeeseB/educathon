import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, Clock, Info } from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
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
  const terms = getInstitutionTerminology(course.institutionType);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds([]);
    setErrorMsg(null);
  }, [course.id]);

  const setChapterStatus = async (chapterId: string, status: ChapterStatus) => {
    setSaving(true);
    setErrorMsg(null);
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
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update chapter status.');
    } finally {
      setSaving(false);
    }
  };

  const bulkMarkCompleted = async () => {
    if (selectedIds.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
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
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not mark selected chapters complete.');
    } finally {
      setSaving(false);
    }
  };

  const updateCurrentWeek = async (week: number) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await onUpdateCourse(
        { currentWeek: week },
        'syllabus',
        `Updated current academic week to Week ${week}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update current academic week.');
    } finally {
      setSaving(false);
    }
  };

  const weeks = Array.from({ length: course.totalWeeks }, (_, i) => i + 1);

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Unobtrusive Progression Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            <Calendar className="w-4 h-4" />
            {terms.institutionType === 'school' ? 'Academic Year' : 'Semester'} Teaching Timeline ({course.totalWeeks} Weeks)
          </div>
          <p className="text-sm text-slate-800 dark:text-slate-200">
            By the end of <strong>Week {course.currentWeek}</strong>,{' '}
            <strong>{analytics.scheduledChaptersByCurrentWeek}</strong> chapter blocks are scheduled
            for completion. <strong>{analytics.completedChaptersByCurrentWeek}</strong> have been
            marked complete.
          </p>
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0" />
            Unmarked chapters show &ldquo;Completion not recorded&rdquo;—never assumed untaught or
            auto-completed by elapsed time. Teaching a chapter does not prove {terms.outcomeCodePrefix} attainment.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label
            htmlFor="current-academic-week-select"
            className="text-xs font-semibold text-slate-600 dark:text-slate-400"
          >
            Current Academic Week:
          </label>
          <select
            id="current-academic-week-select"
            disabled={saving}
            value={course.currentWeek}
            onChange={(e) => void updateCurrentWeek(Number(e.target.value))}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm"
          >
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week {w}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Responsive Multi-Week Grid (supports both 15-week university semesters & 36-week K-12 school years) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="grid grid-cols-5 sm:grid-cols-9 lg:grid-cols-12 xl:grid-cols-15 gap-1.5">
          {weeks.map((w) => {
            const isCurrent = w === course.currentWeek;
            const weekAss = assessments.filter((a) => a.academicWeek === w);
            const hasAssessment = weekAss.length > 0;
            const isPast = w < course.currentWeek;
            return (
              <button
                key={w}
                type="button"
                disabled={saving}
                title={
                  hasAssessment
                    ? `Week ${w}: ${weekAss.map((a) => a.name).join(', ')}`
                    : `Set current week to Week ${w}`
                }
                onClick={() => void updateCurrentWeek(w)}
                className={`p-2 rounded-lg text-center border text-xs cursor-pointer transition-colors ${
                  isCurrent
                    ? 'bg-[#1E1B4B] text-white border-[#1E1B4B] dark:bg-indigo-600 dark:border-indigo-500'
                    : isPast
                      ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-900 text-teal-900 dark:text-teal-200'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-indigo-300'
                }`}
              >
                <div className="font-mono font-bold">W{w}</div>
                {hasAssessment && (
                  <div
                    className={`mt-1 text-[10px] font-semibold truncate ${
                      isCurrent ? 'text-amber-300' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {weekAss.length > 1 ? `${weekAss.length} Assmt` : 'Assmt'}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chapter Completion List with Bulk Action */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display font-bold text-sm">
            Chapters &amp; Weekly Teaching Units ({analytics.completedChaptersTotal}/
            {analytics.totalChapters} marked complete)
          </h3>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => void bulkMarkCompleted()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Mark {selectedIds.length} Selected Complete
            </button>
          )}
        </div>

        {course.chapters.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No weekly chapters or teaching units configured yet. Add chapters in the{' '}
            <strong>{terms.syllabusLabel}</strong> tab to track teaching progress.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {course.chapters.map((ch) => {
              const isPastNotRecorded = ch.endWeek < course.currentWeek && ch.status === 'not_started';
              const checked = selectedIds.includes(ch.id);
              const weekAssessments = assessments.filter(
                (a) => a.academicWeek >= ch.startWeek && a.academicWeek <= ch.endWeek
              );
              return (
                <div
                  key={ch.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, ch.id] : prev.filter((id) => id !== ch.id)
                        )
                      }
                      className="mt-1 cursor-pointer"
                      aria-label={`Select ${ch.chapterNumber}`}
                    />
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300">
                          Weeks {ch.startWeek}–{ch.endWeek}
                        </span>
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {ch.chapterNumber}: {ch.title}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>
                          {terms.outcomeCodePrefix}s: {ch.cloIds.join(', ') || 'None'}
                        </span>
                        {ch.teachingMethods.length > 0 && (
                          <span>• Methods: {ch.teachingMethods.join(', ')}</span>
                        )}
                        {isPastNotRecorded && (
                          <span className="text-amber-700 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Completion not recorded
                          </span>
                        )}
                      </div>
                      {weekAssessments.length > 0 && (
                        <div className="text-xs text-indigo-700 dark:text-indigo-400 font-medium">
                          Scheduled assessment in block: {weekAssessments.map((a) => a.name).join('; ')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {(['not_started', 'in_progress', 'completed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={saving}
                        onClick={() => void setChapterStatus(ch.id, st)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                          ch.status === st
                            ? st === 'completed'
                              ? 'bg-teal-600 text-white'
                              : st === 'in_progress'
                                ? 'bg-indigo-700 text-white'
                                : 'bg-slate-700 text-white'
                            : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {st === 'not_started'
                          ? 'Not Recorded'
                          : st === 'in_progress'
                            ? 'In Progress'
                            : 'Completed'}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
