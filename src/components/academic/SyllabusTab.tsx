import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  FileText,
  Info,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import type {
  ChapterItem,
  CloPloAlignment,
  CourseLearningOutcome,
  CourseRecord,
  GradingWeightItem,
} from '../../types/academic';

interface SyllabusTabProps {
  course: CourseRecord;
  onUpdateCourse: (
    patch: Partial<CourseRecord>,
    auditCategory: 'syllabus' | 'policy',
    auditSummary: string
  ) => Promise<void>;
}

export const SyllabusTab: React.FC<SyllabusTabProps> = ({ course, onUpdateCourse }) => {
  const terms = getInstitutionTerminology(course.institutionType);

  const [alignments, setAlignments] = useState<CloPloAlignment[]>(course.cloPloAlignments);
  const [dirtyMatrix, setDirtyMatrix] = useState(false);

  const [editingClos, setEditingClos] = useState(false);
  const [closDraft, setClosDraft] = useState<CourseLearningOutcome[]>(course.clos);

  const [editingChapters, setEditingChapters] = useState(false);
  const [chaptersDraft, setChaptersDraft] = useState<ChapterItem[]>(course.chapters);

  const [editingWeights, setEditingWeights] = useState(false);
  const [weightsDraft, setWeightsDraft] = useState<GradingWeightItem[]>(course.gradingWeights);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Reset all local drafts cleanly when switching courses
  useEffect(() => {
    setAlignments(course.cloPloAlignments);
    setDirtyMatrix(false);
    setClosDraft(course.clos);
    setEditingClos(false);
    setChaptersDraft(course.chapters);
    setEditingChapters(false);
    setWeightsDraft(course.gradingWeights);
    setEditingWeights(false);
    setFeedback(null);
  }, [course.id]);

  // Keep non-editing local copies synced when course bundle refreshes
  useEffect(() => {
    if (!dirtyMatrix) setAlignments(course.cloPloAlignments);
  }, [course.cloPloAlignments, dirtyMatrix]);

  useEffect(() => {
    if (!editingClos) setClosDraft(course.clos);
  }, [course.clos, editingClos]);

  useEffect(() => {
    if (!editingChapters) setChaptersDraft(course.chapters);
  }, [course.chapters, editingChapters]);

  useEffect(() => {
    if (!editingWeights) setWeightsDraft(course.gradingWeights);
  }, [course.gradingWeights, editingWeights]);

  const activeVer = course.syllabusVersions.find((v) => v.version === course.activeSyllabusVersion);
  const docRef = activeVer?.documentRef;

  const toggleMatrixCell = (cloId: string, poId: string) => {
    setDirtyMatrix(true);
    setAlignments((prev) => {
      const exists = prev.find(
        (a) => a.cloId === cloId && a.programmeOutcomeId === poId && a.approved
      );
      if (exists) {
        return prev.filter((a) => !(a.cloId === cloId && a.programmeOutcomeId === poId));
      }
      return [
        ...prev,
        { cloId, programmeOutcomeId: poId, approved: true, source: 'professor_manual' },
      ];
    });
  };

  const saveMatrix = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateCourse(
        { cloPloAlignments: alignments },
        'syllabus',
        `Updated ${terms.outcomeCodePrefix}–${terms.programmeOutcomeShort} alignment matrix.`
      );
      setDirtyMatrix(false);
      setFeedback({ tone: 'ok', text: 'Outcome alignment matrix saved.' });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not save outcome alignment matrix.',
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleResolveInconsistency = async (incId: string) => {
    if (!activeVer) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextVersions = course.syllabusVersions.map((v) =>
        v.version !== activeVer.version
          ? v
          : {
              ...v,
              inconsistencies: v.inconsistencies.map((inc) =>
                inc.id === incId ? { ...inc, resolved: !inc.resolved } : inc
              ),
            }
      );
      await onUpdateCourse(
        { syllabusVersions: nextVersions },
        'syllabus',
        `Toggled confirmation status on ${terms.syllabusLabel.toLowerCase()} inconsistency (${incId}).`
      );
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update inconsistency status.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClos = async () => {
    const cleaned = closDraft
      .filter((c) => c.code.trim() && c.officialWording.trim())
      .map((c) => ({
        ...c,
        code: c.code.trim(),
        id: c.id || c.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_'),
        officialWording: c.officialWording.trim(),
        shortDescription: c.shortDescription.trim() || c.officialWording.trim().slice(0, 90),
      }));

    if (cleaned.length === 0) {
      setFeedback({
        tone: 'err',
        text: `Provide at least one ${terms.outcomeSingular} with code and wording.`,
      });
      return;
    }

    const validIds = new Set(cleaned.map((c) => c.id));
    const nextAlignments = course.cloPloAlignments.filter((a) => validIds.has(a.cloId));
    const nextChapters = course.chapters.map((ch) => ({
      ...ch,
      cloIds: ch.cloIds.filter((id) => validIds.has(id)),
    }));

    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateCourse(
        { clos: cleaned, cloPloAlignments: nextAlignments, chapters: nextChapters },
        'syllabus',
        `Updated ${cleaned.length} ${terms.outcomePlural}.`
      );
      setEditingClos(false);
      setFeedback({ tone: 'ok', text: `Saved ${cleaned.length} ${terms.outcomePlural}.` });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : `Could not save ${terms.outcomePlural}.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChapters = async () => {
    const cleaned = chaptersDraft
      .filter((ch) => ch.chapterNumber.trim() || ch.title.trim())
      .map((ch, idx) => {
        const sw = Math.max(1, Number(ch.startWeek) || 1);
        const ew = Math.max(sw, Number(ch.endWeek) || sw);
        return {
          ...ch,
          chapterNumber: ch.chapterNumber.trim() || `Unit ${idx + 1}`,
          title: ch.title.trim() || `Teaching Block ${idx + 1}`,
          startWeek: sw,
          endWeek: ew,
        };
      });

    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateCourse(
        { chapters: cleaned },
        'syllabus',
        `Updated ${cleaned.length} chapters / weekly teaching units.`
      );
      setEditingChapters(false);
      setFeedback({ tone: 'ok', text: 'Chapters and weekly schedule saved.' });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not save chapters.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWeights = async () => {
    const cleaned = weightsDraft
      .filter((gw) => gw.label.trim())
      .map((gw) => ({
        ...gw,
        label: gw.label.trim(),
        notes: gw.notes?.trim() || undefined,
      }));

    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateCourse(
        { gradingWeights: cleaned },
        'syllabus',
        `Updated ${cleaned.length} grading structure components.`
      );
      setEditingWeights(false);
      setFeedback({ tone: 'ok', text: 'Grading weight structure saved.' });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not save grading weights.',
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleChapterClo = (chapterIdx: number, cloId: string) => {
    setChaptersDraft((prev) =>
      prev.map((ch, idx) => {
        if (idx !== chapterIdx) return ch;
        const has = ch.cloIds.includes(cloId);
        return {
          ...ch,
          cloIds: has ? ch.cloIds.filter((id) => id !== cloId) : [...ch.cloIds, cloId],
        };
      })
    );
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.tone === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs ${
            feedback.tone === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Source Syllabus Document & Provenance */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <FileText className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
            <h3 className="font-display font-bold text-base">
              Approved {terms.syllabusLabel} v{course.activeSyllabusVersion}
            </h3>
            <span className="text-xs px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-medium">
              {activeVer?.status === 'approved' ? `${terms.educatorSingular} Approved` : 'Draft'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {docRef ? `Source Document: ${docRef.fileName}` : `Created via manual ${terms.syllabusLabel.toLowerCase()} editor`} •{' '}
            Prerequisites: {course.prerequisites || 'None'} • Passing Grade:{' '}
            {course.passingGrade || 'Not specified'}
          </p>
          {course.textbook && (
            <p className="text-xs text-slate-500">Textbook: {course.textbook}</p>
          )}
        </div>
      </div>

      {/* Flagged Source Inconsistencies */}
      {activeVer && activeVer.inconsistencies.length > 0 && (
        <div className="bg-amber-50/60 dark:bg-amber-950/20 rounded-xl border border-amber-300 dark:border-amber-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="font-display font-bold text-sm text-amber-950 dark:text-amber-200">
              Flagged {terms.syllabusLabel} Source Inconsistencies (
              {activeVer.inconsistencies.filter((i) => !i.resolved).length} awaiting confirmation)
            </h3>
          </div>
          <div className="space-y-2.5">
            {activeVer.inconsistencies.map((inc) => (
              <div
                key={inc.id}
                className="bg-white dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-900 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="uppercase font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                      {inc.severity}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {inc.summary}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{inc.details}</p>
                  {inc.sourceRef && <p className="text-slate-400">Reference: {inc.sourceRef}</p>}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void toggleResolveInconsistency(inc.id)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                    inc.resolved
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200'
                      : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {inc.resolved ? 'Confirmed' : 'Mark Confirmed'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Official Course Learning Outcomes (Verbatim + Post-Creation Editor) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base">
              {terms.outcomePlural} ({course.clos.length})
            </h3>
            <p className="text-xs text-slate-500">
              Exact verbatim wording preserved from your {terms.syllabusLabel.toLowerCase()}.
            </p>
          </div>
          {!editingClos ? (
            <button
              type="button"
              onClick={() => {
                setClosDraft(course.clos);
                setEditingClos(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" /> Edit / Add {terms.outcomeCodePrefix}s
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setClosDraft((prev) => {
                    let nextNum = prev.length + 1;
                    let nextCode = `${terms.outcomeCodePrefix}${nextNum}`;
                    while (prev.some((x) => x.id === nextCode || x.code === nextCode)) {
                      nextNum += 1;
                      nextCode = `${terms.outcomeCodePrefix}${nextNum}`;
                    }
                    return [
                      ...prev,
                      {
                        id: nextCode,
                        code: nextCode,
                        officialWording: '',
                        shortDescription: '',
                        provenance: { sourceType: 'professor_manual' },
                      },
                    ];
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add {terms.outcomeCodePrefix}
              </button>
              <button
                type="button"
                onClick={() => {
                  setClosDraft(course.clos);
                  setEditingClos(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveClos()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          )}
        </div>

        {editingClos ? (
          <div className="space-y-2.5 pt-2">
            {closDraft.map((clo, idx) => (
              <div
                key={clo.id || idx}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs items-start"
              >
                <input
                  value={clo.code}
                  onChange={(e) =>
                    setClosDraft((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, code: e.target.value } : x))
                    )
                  }
                  placeholder={`${terms.outcomeCodePrefix}1`}
                  className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <input
                  value={clo.officialWording}
                  onChange={(e) =>
                    setClosDraft((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, officialWording: e.target.value } : x
                      )
                    )
                  }
                  placeholder={`Exact official ${terms.outcomeCodePrefix} wording`}
                  className="sm:col-span-6 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  value={clo.shortDescription}
                  onChange={(e) =>
                    setClosDraft((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, shortDescription: e.target.value } : x
                      )
                    )
                  }
                  placeholder="Concise dashboard label"
                  className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="sm:col-span-1 flex justify-end pt-1">
                  <button
                    type="button"
                    aria-label={`Remove ${clo.code}`}
                    onClick={() => setClosDraft((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {course.clos.map((clo) => (
              <div
                key={clo.id}
                className="py-3 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4"
              >
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 self-start">
                  {clo.code}
                </span>
                <div className="flex-1">
                  <p className="text-sm text-slate-900 dark:text-white">{clo.officialWording}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Dashboard label: {clo.shortDescription}
                    {clo.provenance.pageNumber ? ` • p. ${clo.provenance.pageNumber}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Chapters & Weekly Schedule (Editable Post-Creation) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Chapters &amp; Weekly Teaching Units ({course.chapters.length})
            </h3>
            <p className="text-xs text-slate-500">
              Schedule teaching blocks across weeks and link the {terms.outcomePlural.toLowerCase()} taught in each unit.
            </p>
          </div>
          {!editingChapters ? (
            <button
              type="button"
              onClick={() => {
                setChaptersDraft(course.chapters);
                setEditingChapters(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" /> Edit / Add Chapters
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setChaptersDraft((prev) => {
                    const lastEnd = prev[prev.length - 1]?.endWeek ?? 0;
                    const sw = Math.min(course.totalWeeks, lastEnd + 1);
                    return [
                      ...prev,
                      {
                        id: `ch-${Date.now().toString(36)}-${prev.length + 1}`,
                        chapterNumber: `Chapter ${prev.length + 1}`,
                        title: '',
                        topics: [],
                        startWeek: sw,
                        endWeek: Math.min(course.totalWeeks, sw + 1),
                        teachingMethods: [],
                        cloIds: [],
                        status: 'not_started',
                      },
                    ];
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Chapter
              </button>
              <button
                type="button"
                onClick={() => {
                  setChaptersDraft(course.chapters);
                  setEditingChapters(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveChapters()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          )}
        </div>

        {editingChapters ? (
          <div className="space-y-3 pt-2">
            {chaptersDraft.map((ch, idx) => (
              <div
                key={ch.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    value={ch.chapterNumber}
                    onChange={(e) =>
                      setChaptersDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, chapterNumber: e.target.value } : x))
                      )
                    }
                    placeholder="Chapter 1"
                    className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    value={ch.title}
                    onChange={(e) =>
                      setChaptersDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                      )
                    }
                    placeholder="Chapter / Unit title"
                    className="sm:col-span-5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min={1}
                    max={course.totalWeeks}
                    value={ch.startWeek}
                    onChange={(e) =>
                      setChaptersDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, startWeek: Number(e.target.value) || 1 } : x
                        )
                      )
                    }
                    aria-label="Start week"
                    className="sm:col-span-1 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-center"
                  />
                  <input
                    type="number"
                    min={1}
                    max={course.totalWeeks}
                    value={ch.endWeek}
                    onChange={(e) =>
                      setChaptersDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, endWeek: Number(e.target.value) || 1 } : x
                        )
                      )
                    }
                    aria-label="End week"
                    className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-center"
                  />
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      aria-label={`Remove ${ch.chapterNumber}`}
                      onClick={() => setChaptersDraft((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {course.clos.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 font-medium mr-1">
                      Linked {terms.outcomeCodePrefix}s:
                    </span>
                    {course.clos.map((c) => {
                      const linked = ch.cloIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleChapterClo(idx, c.id)}
                          className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border cursor-pointer ${
                            linked
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {c.code}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : course.chapters.length === 0 ? (
          <p className="text-xs text-slate-500">
            No weekly chapters configured yet. Click &ldquo;Edit / Add Chapters&rdquo; above to define your schedule.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {course.chapters.map((ch) => (
              <div
                key={ch.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Wk {ch.startWeek}–{ch.endWeek}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {ch.chapterNumber}: {ch.title}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {ch.cloIds.length === 0 ? (
                    <span className="text-slate-400">No {terms.outcomeCodePrefix}s linked</span>
                  ) : (
                    ch.cloIds.map((cid) => (
                      <span
                        key={cid}
                        className="rounded bg-indigo-50 dark:bg-indigo-950/50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-800 dark:text-indigo-300"
                      >
                        {course.clos.find((c) => c.id === cid)?.code ?? cid}
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Grouped Programme / Student Outcomes */}
      {course.outcomeGroups.length > 0 && course.programmeOutcomes.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h3 className="font-display font-bold text-base">
              {terms.programmeOutcomeLabel} ({course.programmeOutcomes.length} across{' '}
              {course.outcomeGroups.length} distinct groups)
            </h3>
            <p className="text-xs text-slate-500">
              Outcomes sharing display labels (such as Common PLO1 and Concentration PLO1) are stored as strictly distinct internal entities.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {course.outcomeGroups.map((grp) => (
              <div
                key={grp.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
              >
                <h4 className="font-semibold text-sm text-[#1E1B4B] dark:text-indigo-300">
                  {grp.name}
                </h4>
                <div className="space-y-2">
                  {course.programmeOutcomes
                    .filter((po) => po.groupId === grp.id)
                    .map((po) => (
                      <div key={po.id} className="text-xs space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                            {po.displayCode}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">({po.id})</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{po.officialWording}</p>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable CLO-PLO Alignment Matrix */}
      {course.programmeOutcomes.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base">
                Editable {terms.outcomeCodePrefix}–{terms.programmeOutcomeShort} Alignment Matrix
              </h3>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                An alignment checkmark indicates curriculum relationship only—not an assessment weight or proof of attainment.
              </p>
            </div>
            {dirtyMatrix && (
              <button
                type="button"
                onClick={() => void saveMatrix()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving Matrix...' : 'Save Matrix Changes'}
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border border-slate-200 dark:border-slate-800">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70">
                  <th className="p-2.5 text-left border-r border-slate-200 dark:border-slate-700">
                    {terms.outcomeCodePrefix}
                  </th>
                  {course.outcomeGroups.map((grp) => {
                    const count = course.programmeOutcomes.filter((p) => p.groupId === grp.id).length;
                    return (
                      <th
                        key={grp.id}
                        colSpan={count}
                        className="p-2 text-center border-r border-slate-200 dark:border-slate-700 text-[#1E1B4B] dark:text-indigo-300 font-semibold"
                      >
                        {grp.name}
                      </th>
                    );
                  })}
                </tr>
                <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700">
                  <th className="p-2 text-left text-[11px] text-slate-500 border-r border-slate-200 dark:border-slate-700">
                    Click cells to edit
                  </th>
                  {course.programmeOutcomes.map((po) => (
                    <th
                      key={po.id}
                      title={`${po.id}: ${po.officialWording}`}
                      className="p-2 text-center font-mono text-[11px]"
                    >
                      {po.displayCode}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {course.clos.map((clo) => (
                  <tr key={clo.id}>
                    <td className="p-2.5 font-mono font-semibold border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                      {clo.code}
                    </td>
                    {course.programmeOutcomes.map((po) => {
                      const active = alignments.some(
                        (a) => a.cloId === clo.id && a.programmeOutcomeId === po.id && a.approved
                      );
                      return (
                        <td key={po.id} className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => toggleMatrixCell(clo.id, po.id)}
                            aria-label={`${clo.code} aligned to ${po.id}`}
                            className={`w-6 h-6 rounded inline-flex items-center justify-center cursor-pointer transition-colors ${
                              active
                                ? 'bg-indigo-700 text-white'
                                : 'border border-slate-300 dark:border-slate-700 hover:border-indigo-400'
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Grading Structure (Editable Post-Creation) & Scale */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base">
              {terms.courseSingular} Grading Structure
            </h3>
            {!editingWeights ? (
              <button
                type="button"
                onClick={() => {
                  setWeightsDraft(course.gradingWeights);
                  setEditingWeights(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Pencil className="w-3 h-3" /> Edit Weights
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setWeightsDraft((prev) => [
                      ...prev,
                      {
                        id: `gw-${Date.now().toString(36)}-${prev.length + 1}`,
                        label: '',
                        weightPercent: null,
                        linkedAssessmentIds: [],
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWeightsDraft(course.gradingWeights);
                    setEditingWeights(false);
                  }}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveWeights()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3 h-3" /> Save
                </button>
              </div>
            )}
          </div>

          {editingWeights ? (
            <div className="space-y-2 text-xs">
              {weightsDraft.map((gw, idx) => (
                <div
                  key={gw.id || idx}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-12 gap-2 items-center"
                >
                  <input
                    value={gw.label}
                    onChange={(e) =>
                      setWeightsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                      )
                    }
                    placeholder="Component (e.g. Midterm Exam)"
                    className="col-span-5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={gw.weightPercent ?? ''}
                    onChange={(e) =>
                      setWeightsDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                weightPercent:
                                  e.target.value === '' ? null : Number(e.target.value),
                              }
                            : x
                        )
                      )
                    }
                    placeholder="Weight %"
                    className="col-span-3 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    value={gw.notes ?? ''}
                    onChange={(e) =>
                      setWeightsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, notes: e.target.value } : x))
                      )
                    }
                    placeholder="Notes (opt)"
                    className="col-span-3 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      aria-label={`Delete ${gw.label || 'weight'}`}
                      onClick={() => setWeightsDraft((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : course.gradingWeights.length === 0 ? (
            <p className="text-xs text-slate-500">
              No grading weight components recorded yet. Click &ldquo;Edit Weights&rdquo; to add components.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {course.gradingWeights.map((gw) => (
                <div
                  key={gw.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{gw.label}</p>
                    {gw.notes && <p className="text-slate-500 mt-0.5">{gw.notes}</p>}
                  </div>
                  <span className="font-mono font-bold text-sm shrink-0">
                    {gw.weightPercent !== null ? `${gw.weightPercent}%` : 'Unstated'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {course.gradingScale.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-display font-bold text-base">Official Grading Scale</h3>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-xs">
              {course.gradingScale.map((b) => (
                <div
                  key={b.letter}
                  className="p-2 rounded border border-slate-200 dark:border-slate-800 text-center"
                >
                  <div className="font-mono font-bold text-slate-900 dark:text-white">
                    {b.letter}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    {b.minPercent}–{b.maxPercent}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
