import React, { useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  Save,
  Undo2,
} from 'lucide-react';
import { DataFrame, Overline, SectionCard, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { useT } from '../../i18n/t';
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
  const t = useT();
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

  const discardMatrix = () => {
    setAlignments(course.cloPloAlignments);
    setDirtyMatrix(false);
  };

  const isAligned = (cloId: string, poId: string) =>
    alignments.some((a) => a.cloId === cloId && a.programmeOutcomeId === poId && a.approved);
  const openFlags = activeVer?.inconsistencies.filter((i) => !i.resolved).length ?? 0;

  return (
    <div className="space-y-6">
      {/* Source syllabus & provenance */}
      <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-raise sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <span className="hidden size-11 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-accent-text">
            <FileText className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-base font-semibold text-ink">
                {t('Approved Syllabus v{n}', { n: course.activeSyllabusVersion })}
              </h2>
              <Badge tone={activeVer?.status === 'approved' ? 'attained' : 'partial'}>
                {activeVer?.status === 'approved' ? <BadgeCheck aria-hidden /> : null}
                {activeVer?.status === 'approved' ? t('Professor Approved') : t('Draft')}
              </Badge>
            </div>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
              <div className="flex gap-1.5">
                <dt className="text-faint">{t('Source')}</dt>
                <dd className="m-0">{docRef ? docRef.fileName : t('Manual syllabus editor')}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="text-faint">{t('Prerequisites')}</dt>
                <dd className="m-0">{course.prerequisites || t('None')}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="text-faint">{t('Passing grade')}</dt>
                <dd className="m-0">{course.passingGrade || t('Not specified')}</dd>
              </div>
              {course.textbook && (
                <div className="flex gap-1.5">
                  <dt className="text-faint">{t('Textbook')}</dt>
                  <dd className="m-0">{course.textbook}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
        {docRef?.publicDemoAssetUrl && (
          <a
            href={docRef.publicDemoAssetUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-control border border-line bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:bg-hover"
          >
            <ExternalLink className="size-4" aria-hidden />
            {t('Open Original Syllabus PDF')}
          </a>
        )}
      </div>

      {/* Flagged source inconsistencies */}
      {activeVer && activeVer.inconsistencies.length > 0 && (
        <SectionCard
          title={
            <span className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-partial" aria-hidden />
              {t('Flagged Syllabus Source Inconsistencies')}
            </span>
          }
          description={t('{n} awaiting confirmation. ConceptLens never silently guesses ambiguous weights or dates.', { n: openFlags })}
          padded={false}
        >
          <ul className="m-0 list-none divide-y divide-line p-0">
            {activeVer.inconsistencies.map((inc) => (
              <li key={inc.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge size="sm" tone={String(inc.severity) === 'high' ? 'gap' : 'partial'} className="uppercase">
                      {inc.severity}
                    </Badge>
                    <span className="text-sm font-semibold text-ink">{inc.summary}</span>
                  </div>
                  <p className="m-0 text-[13px] leading-6 text-muted">{inc.details}</p>
                  {inc.sourceRef && (
                    <p className="m-0 text-xs text-faint">
                      {t('Reference')}: {inc.sourceRef}
                    </p>
                  )}
                </div>
                <Button
                  variant={inc.resolved ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => void toggleResolveInconsistency(inc.id)}
                  aria-pressed={inc.resolved}
                  className={inc.resolved ? 'text-attained' : undefined}
                >
                  <CheckCircle2 aria-hidden />
                  {inc.resolved ? t('Confirmed') : t('Mark Confirmed')}
                </Button>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Course learning outcomes (verbatim) */}
        <SectionCard
          title={t('Course Learning Outcomes ({n})', { n: course.clos.length })}
          description={t('Exact verbatim wording preserved from the syllabus document.')}
          padded={false}
        >
          <ol className="m-0 list-none divide-y divide-line p-0">
            {course.clos.map((clo) => (
              <li key={clo.id} className="flex gap-4 px-5 py-3.5">
                <span className="mt-0.5 h-6 shrink-0 rounded-[7px] bg-accent-soft px-2 font-mono text-xs leading-6 font-semibold text-accent-text">
                  {clo.code}
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-sm leading-6 text-ink">{clo.officialWording}</p>
                  <p className="m-0 mt-0.5 text-xs text-faint">
                    {t('Dashboard label')}: {clo.shortDescription}
                    {clo.provenance.pageNumber ? ` · ${t('Syllabus p. {n}', { n: clo.provenance.pageNumber })}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </SectionCard>

        {/* Programme / student outcomes, groups kept distinct */}
        {course.outcomeGroups.length > 0 && (
          <SectionCard
            title={t('Programme / Student Outcomes ({n} across {g} groups)', {
              n: course.programmeOutcomes.length,
              g: course.outcomeGroups.length,
            })}
            description={t('Outcomes that share a display label (such as Common PLO1 and Management PLO1) remain distinct entities.')}
          >
            <div className="space-y-5">
              {course.outcomeGroups.map((grp) => (
                <div key={grp.id}>
                  <Overline className="mb-2">{grp.name}</Overline>
                  <ul className="m-0 list-none space-y-2.5 p-0">
                    {course.programmeOutcomes
                      .filter((po) => po.groupId === grp.id)
                      .map((po) => (
                        <li key={po.id} className="flex gap-3 text-[13px]">
                          <span className="w-14 shrink-0 font-mono text-xs font-semibold text-attained" title={po.id}>
                            {po.displayCode}
                          </span>
                          <span className="leading-6 text-muted">{po.officialWording}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </SectionCard>
        )}
      </div>

      {/* Editable CLO–PLO alignment matrix */}
      {course.programmeOutcomes.length > 0 && (
        <SectionCard
          title={t('CLO–PLO Alignment Matrix')}
          description={t('A mark indicates a curriculum relationship only — not an assessment weight or proof of attainment.')}
          actions={
            dirtyMatrix ? (
              <Badge tone="partial">
                <Info aria-hidden />
                {t('Unsaved changes')}
              </Badge>
            ) : (
              <span className="text-xs text-faint">{t('Click a cell to toggle alignment')}</span>
            )
          }
          padded={false}
        >
          <DataFrame className="rounded-none border-0" label={t('CLO–PLO Alignment Matrix')}>
            <table className="w-full border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr>
                  <th rowSpan={2} className="sticky left-0 z-10 border-b border-line bg-subtle px-4 py-2.5 text-left text-xs font-semibold text-muted">
                    {t('CLO')}
                  </th>
                  {course.outcomeGroups.map((grp) => {
                    const count = course.programmeOutcomes.filter((p) => p.groupId === grp.id).length;
                    return (
                      <th key={grp.id} colSpan={count} className="border-b border-l border-line bg-subtle px-2 py-2 text-center text-xs font-semibold text-ink">
                        {grp.name}
                      </th>
                    );
                  })}
                  <th rowSpan={2} className="border-b border-l border-line bg-subtle px-3 py-2.5 text-center text-xs font-semibold text-muted">
                    {t('Links')}
                  </th>
                </tr>
                <tr>
                  {course.outcomeGroups.flatMap((grp) =>
                    course.programmeOutcomes
                      .filter((p) => p.groupId === grp.id)
                      .map((po, i) => (
                        <th
                          key={po.id}
                          title={`${po.id}: ${po.officialWording}`}
                          className={cn(
                            'min-w-[56px] border-b border-line bg-subtle/60 px-1.5 py-2 text-center font-mono text-[11px] font-semibold text-muted',
                            i === 0 && 'border-l',
                          )}
                        >
                          {po.displayCode}
                        </th>
                      )),
                  )}
                </tr>
              </thead>
              <tbody>
                {course.clos.map((clo) => {
                  const rowCount = course.programmeOutcomes.filter((po) => isAligned(clo.id, po.id)).length;
                  return (
                    <tr key={clo.id} className="group">
                      <th
                        scope="row"
                        title={clo.officialWording}
                        className="sticky left-0 z-10 border-b border-line bg-surface px-4 py-1.5 text-left font-mono text-xs font-semibold whitespace-nowrap text-accent-text group-hover:bg-hover"
                      >
                        {clo.code}
                      </th>
                      {course.outcomeGroups.flatMap((grp) =>
                        course.programmeOutcomes
                          .filter((p) => p.groupId === grp.id)
                          .map((po, i) => {
                            const active = isAligned(clo.id, po.id);
                            return (
                              <td key={po.id} className={cn('border-b border-line p-1 text-center group-hover:bg-hover/60', i === 0 && 'border-l')}>
                                <button
                                  type="button"
                                  onClick={() => toggleMatrixCell(clo.id, po.id)}
                                  aria-pressed={active}
                                  aria-label={`${clo.code} aligned to ${po.id}`}
                                  className={cn(
                                    'inline-flex size-8 items-center justify-center rounded-[8px] transition-[background-color,border-color,transform] duration-120 active:scale-95',
                                    active
                                      ? 'bg-accent text-accent-fg shadow-raise hover:bg-accent-hover'
                                      : 'border border-dashed border-line-strong text-transparent hover:border-accent hover:bg-accent-soft hover:text-accent-text',
                                  )}
                                >
                                  <Check className="size-4" aria-hidden />
                                </button>
                              </td>
                            );
                          }),
                      )}
                      <td className="border-b border-l border-line px-3 text-center text-xs font-semibold text-muted tabular-nums">{rowCount}</td>
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-subtle px-4 py-2 text-left text-xs font-semibold text-muted">
                    {t('CLOs per outcome')}
                  </th>
                  {course.outcomeGroups.flatMap((grp) =>
                    course.programmeOutcomes
                      .filter((p) => p.groupId === grp.id)
                      .map((po, i) => {
                        const n = course.clos.filter((c) => isAligned(c.id, po.id)).length;
                        return (
                          <td
                            key={po.id}
                            className={cn('bg-subtle py-2 text-center text-xs font-semibold tabular-nums', n === 0 ? 'text-gap' : 'text-muted', i === 0 && 'border-l border-line')}
                          >
                            {n}
                          </td>
                        );
                      }),
                  )}
                  <td className="border-l border-line bg-subtle" />
                </tr>
              </tbody>
            </table>
          </DataFrame>
          {dirtyMatrix && (
            <div className="sticky bottom-0 flex flex-col gap-3 rounded-b-card border-t border-line bg-surface/95 px-5 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
              <p className="m-0 text-[13px] text-muted">{t('You have unsaved alignment changes. Saving records an audit entry.')}</p>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={discardMatrix} disabled={saving}>
                  <Undo2 aria-hidden />
                  {t('Discard')}
                </Button>
                <Button variant="primary" onClick={() => void saveMatrix()} disabled={saving}>
                  <Save aria-hidden />
                  {saving ? t('Saving Matrix...') : t('Save Matrix Changes')}
                </Button>
              </div>
            </div>
          )}
        </SectionCard>
      )}

      {/* Grading structure & scale */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title={t('Course Grading Structure')} padded={false}>
          <ul className="m-0 list-none divide-y divide-line p-0">
            {course.gradingWeights.map((gw) => (
              <li key={gw.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="m-0 text-sm font-medium text-ink">{gw.label}</p>
                  {gw.notes && <p className="m-0 mt-0.5 text-xs text-muted">{gw.notes}</p>}
                </div>
                {gw.weightPercent !== null ? (
                  <span className="shrink-0 text-base font-semibold text-ink tabular-nums">{gw.weightPercent}%</span>
                ) : (
                  <Badge tone="partial">{t('Unstated')}</Badge>
                )}
              </li>
            ))}
          </ul>
        </SectionCard>

        {course.gradingScale.length > 0 && (
          <SectionCard title={t('Official Grading Scale')}>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {course.gradingScale.map((b) => (
                <div key={b.letter} className="rounded-control border border-line bg-subtle/50 px-2 py-2.5 text-center">
                  <div className="text-base font-semibold text-ink">{b.letter}</div>
                  <div className="text-xs text-faint tabular-nums">
                    {b.minPercent}–{b.maxPercent}%
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        )}
      </div>
    </div>
  );
};
