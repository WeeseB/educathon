import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  Save,
} from 'lucide-react';
import type { CloPloAlignment, CourseRecord } from '../../types/academic';

interface SyllabusTabProps {
  course: CourseRecord;
  onUpdateCourse: (
    patch: Partial<CourseRecord>,
    auditCategory: 'syllabus' | 'policy',
    auditSummary: string
  ) => Promise<void>;
}

export const SyllabusTab: React.FC<SyllabusTabProps> = ({ course, onUpdateCourse }) => {
  const [alignments, setAlignments] = useState<CloPloAlignment[]>(course.cloPloAlignments);
  const [dirtyMatrix, setDirtyMatrix] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeVer = course.syllabusVersions.find((v) => v.version === course.activeSyllabusVersion);
  const docRef = activeVer?.documentRef;

  const toggleMatrixCell = (cloId: string, poId: string) => {
    setDirtyMatrix(true);
    setAlignments((prev) => {
      const exists = prev.find((a) => a.cloId === cloId && a.programmeOutcomeId === poId && a.approved);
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
    try {
      await onUpdateCourse(
        { cloPloAlignments: alignments },
        'syllabus',
        'Updated CLO–PLO alignment matrix.'
      );
      setDirtyMatrix(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleResolveInconsistency = async (incId: string) => {
    if (!activeVer) return;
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
      `Toggled professor confirmation status on syllabus inconsistency (${incId}).`
    );
  };

  return (
    <div className="space-y-6">
      {/* Source Syllabus Document & Provenance */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
            <h3 className="font-display font-bold text-base">
              Approved Syllabus v{course.activeSyllabusVersion}
            </h3>
            <span className="text-xs px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-medium">
              {activeVer?.status === 'approved' ? 'Professor Approved' : 'Draft'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {docRef ? `Source Document: ${docRef.fileName}` : 'Created via manual syllabus editor'} •{' '}
            Prerequisites: {course.prerequisites || 'None'} • Passing Grade:{' '}
            {course.passingGrade || 'Not specified'}
          </p>
          {course.textbook && (
            <p className="text-xs text-slate-500">Textbook: {course.textbook}</p>
          )}
        </div>

        {docRef?.publicDemoAssetUrl && (
          <a
            href={docRef.publicDemoAssetUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 text-white text-xs font-semibold shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Original Syllabus PDF
          </a>
        )}
      </div>

      {/* Flagged Source Inconsistencies */}
      {activeVer && activeVer.inconsistencies.length > 0 && (
        <div className="bg-amber-50/60 dark:bg-amber-950/20 rounded-xl border border-amber-300 dark:border-amber-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="font-display font-bold text-sm text-amber-950 dark:text-amber-200">
              Flagged Syllabus Source Inconsistencies ({activeVer.inconsistencies.filter((i) => !i.resolved).length} awaiting confirmation)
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

      {/* Official Course Learning Outcomes (Verbatim) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div>
          <h3 className="font-display font-bold text-base">
            Course Learning Outcomes ({course.clos.length})
          </h3>
          <p className="text-xs text-slate-500">
            Exact verbatim wording preserved from the syllabus document.
          </p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {course.clos.map((clo) => (
            <div key={clo.id} className="py-3 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 self-start">
                {clo.code}
              </span>
              <div className="flex-1">
                <p className="text-sm text-slate-900 dark:text-white">{clo.officialWording}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dashboard label: {clo.shortDescription}
                  {clo.provenance.pageNumber ? ` • Syllabus p. ${clo.provenance.pageNumber}` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Grouped Programme / Student Outcomes (Keeping duplicate display IDs strictly separate) */}
      {course.outcomeGroups.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h3 className="font-display font-bold text-base">
              Programme / Student Outcomes ({course.programmeOutcomes.length} across{' '}
              {course.outcomeGroups.length} distinct groups)
            </h3>
            <p className="text-xs text-slate-500">
              Outcomes sharing display labels (such as Common PLO1 and Management Concentration
              PLO1) are stored as strictly distinct internal entities.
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
                Editable CLO–PLO Alignment Matrix
              </h3>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                An alignment checkmark indicates curriculum relationship only—not an assessment
                weight or proof of attainment.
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
                    CLO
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

      {/* Grading Structure & Scale */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-display font-bold text-base">Course Grading Structure</h3>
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
