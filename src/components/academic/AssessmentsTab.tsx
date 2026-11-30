import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Keyboard,
  ListChecks,
  Plus,
  Save,
  Search,
  Sparkles,
  Table2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { Callout, DataFrame, EmptyState, SectionCard, SelectField, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input } from '../../design/ui/Input';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';
import { PublishControl } from './PublishControl';
import { computeStudentAssessmentTotal, roundDisplay } from '../../lib/outcomeEngine';
import type {
  AlignmentAlert,
  AssessmentItem,
  AssessmentRubric,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  GradeImportAudit,
  GradeValueStatus,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentProfile,
} from '../../types/academic';

interface AssessmentsTabProps {
  course: CourseRecord;
  assessments: CourseAssessment[];
  enrolments: CourseEnrolment[];
  students: StudentProfile[];
  grades: StudentAssessmentGrade[];
  rubrics: AssessmentRubric[];
  rubricEvaluations: RubricEvaluationRecord[];
  gradeImports: GradeImportAudit[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

type SubView = 'alignment' | 'gradebook' | 'rubric';

interface GradePreviewRow {
  rowNumber: number;
  studentId: string;
  studentUserId: string | null;
  studentName: string;
  parsedMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }>;
  calculatedTotal: number | null;
  suppliedTotal: number | null;
  totalMismatch: boolean;
  wouldOverwriteExisting: boolean;
  status: string;
  issues: string[];
}

export const AssessmentsTab: React.FC<AssessmentsTabProps> = ({
  course,
  assessments,
  enrolments,
  students,
  grades,
  rubrics,
  rubricEvaluations,
  gradeImports,
  getAuthHeaders,
  onRefresh,
}) => {
  const t = useT();
  const [selectedAssId, setSelectedAssId] = useState<string>(assessments[0]?.id ?? '');
  const [subView, setSubView] = useState<SubView>('gradebook');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Create new paper assessment state
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWeek, setNewWeek] = useState(course.currentWeek);
  const [newType, setNewType] = useState<CourseAssessment['type']>('test');

  // Gradebook local editable draft cells: `${studentUserId}::${itemId}` -> string input ("8.5", "0", "ABS", "EX", "")
  const [cellValues, setCellValues] = useState<Record<string, string>>({});
  const [dirtyGradebook, setDirtyGradebook] = useState(false);
  // Last saved/loaded values, used to mark unsaved cells and to discard edits.
  const [savedCellValues, setSavedCellValues] = useState<Record<string, string>>({});
  const [gbSearch, setGbSearch] = useState('');

  // Excel grade import preview
  const [gradeImportPreview, setGradeImportPreview] = useState<{
    fileName: string;
    rows: GradePreviewRow[];
    hasOverwriteConflicts: boolean;
    missingEnrolledStudents: Array<{ studentId: string; fullName: string }>;
  } | null>(null);
  const [allowOverwrite, setAllowOverwrite] = useState(false);

  // Rubric grading selection
  const [selectedGroupName, setSelectedGroupName] = useState<string>('Team Cedar');

  const selectedAssessment = assessments.find((a) => a.id === selectedAssId) ?? assessments[0];
  const studentByUid = new Map(students.map((s) => [s.userId, s]));
  const activeEnrolments = enrolments.filter((e) => e.status === 'active');

  // Sync gradebook local cell values whenever selected assessment or grades change
  useEffect(() => {
    if (!selectedAssessment) return;
    const next: Record<string, string> = {};
    for (const enrol of enrolments) {
      const g = grades.find(
        (x) => x.assessmentId === selectedAssessment.id && x.studentUserId === enrol.studentUserId
      );
      for (const item of selectedAssessment.items) {
        const m = g?.itemMarks[item.id];
        const key = `${enrol.studentUserId}::${item.id}`;
        if (!m || m.status === 'not_graded') next[key] = '';
        else if (m.status === 'absent') next[key] = 'ABS';
        else if (m.status === 'exempt') next[key] = 'EX';
        else if (m.status === 'zero') next[key] = '0';
        else next[key] = m.earnedMarks !== null ? String(m.earnedMarks) : '';
      }
    }
    setCellValues(next);
    setSavedCellValues(next);
    setDirtyGradebook(false);
    if (selectedAssessment.type === 'project' && selectedAssessment.rubricId) {
      setSubView('rubric');
    }
  }, [selectedAssessment, grades, enrolments]);

  const parseCell = (
    raw: string,
    maxMarks: number | null
  ): { status: GradeValueStatus; earnedMarks: number | null; invalid: boolean } => {
    const t = raw.trim();
    const upper = t.toUpperCase();
    if (t === '') return { status: 'not_graded', earnedMarks: null, invalid: false };
    if (upper === 'ABS' || upper === 'ABSENT')
      return { status: 'absent', earnedMarks: null, invalid: false };
    if (upper === 'EX' || upper === 'EXEMPT')
      return { status: 'exempt', earnedMarks: null, invalid: false };
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0 || (maxMarks !== null && n > maxMarks)) {
      return { status: 'valid', earnedMarks: null, invalid: true };
    }
    if (n === 0) return { status: 'zero', earnedMarks: 0, invalid: false };
    return { status: 'valid', earnedMarks: n, invalid: false };
  };

  const handleSaveGrades = async () => {
    if (!selectedAssessment) return;
    setFeedback(null);
    const updates: Array<{
      studentUserId: string;
      itemMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }>;
    }> = [];

    for (const enrol of enrolments) {
      if (enrol.status === 'withdrawn') continue;
      const itemMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }> = {};
      for (const item of selectedAssessment.items) {
        const raw = cellValues[`${enrol.studentUserId}::${item.id}`] ?? '';
        const parsed = parseCell(raw, item.maxMarks);
        if (parsed.invalid) {
          setFeedback({
            tone: 'err',
            text: `Invalid mark "${raw}" for Student ${enrol.studentId} on ${item.numberLabel} (max ${item.maxMarks}).`,
          });
          return;
        }
        itemMarks[item.id] = { status: parsed.status, earnedMarks: parsed.earnedMarks };
      }
      updates.push({ studentUserId: enrol.studentUserId, itemMarks });
    }

    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${selectedAssessment.id}/grades`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates, reason: 'Manual spreadsheet gradebook update' }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save grades.');
      setDirtyGradebook(false);
      setFeedback({
        tone: 'ok',
        text: `Saved grades (${data.revisionsLogged} mark changes logged). Learning outcome analytics recalculated automatically.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRelease = async () => {
    if (!selectedAssessment) return;
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const nextStatus = selectedAssessment.releaseStatus === 'published' ? 'draft' : 'published';
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${selectedAssessment.id}/release`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ releaseStatus: nextStatus }),
        }
      );
      if (res.ok) {
        setFeedback({
          tone: 'ok',
          text:
            nextStatus === 'published'
              ? 'Grades published! Enrolled students can now see their own marks and learning progression.'
              : 'Returned to private Draft mode. Students can no longer view marks from this assessment.',
        });
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadGradeTemplate = async () => {
    if (!selectedAssessment) return;
    const headers = await getAuthHeaders();
    const res = await fetch(
      `/api/academic/courses/${course.id}/assessments/${selectedAssessment.id}/template.xlsx`,
      { headers }
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ConceptLens_${course.courseCode.replace(/\s+/g, '_')}_${selectedAssessment.id}_Template.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGradeImportUpload = async (file: File) => {
    if (!selectedAssessment) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${selectedAssessment.id}/grades/import/preview`,
        { method: 'POST', headers, body: fd }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not preview grade import.');
      setGradeImportPreview(data);
      setAllowOverwrite(false);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Preview failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCommitGradeImport = async () => {
    if (!selectedAssessment || !gradeImportPreview) return;
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${selectedAssessment.id}/grades/import/commit`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: gradeImportPreview.fileName,
            rows: gradeImportPreview.rows,
            allowOverwriteExisting: allowOverwrite,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Import commit failed.');
      setGradeImportPreview(null);
      setFeedback({ tone: 'ok', text: data.importAudit?.summary || 'Grades imported.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Commit failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/assessments`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          type: newType,
          academicWeek: newWeek,
          items: [
            {
              id: `ex-${Date.now()}-1`,
              numberLabel: 'Exercise 1',
              title: 'Question 1',
              description: '',
              maxMarks: 10,
              chapterIds: [],
              outcomeMappings: [],
            },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.assessment) {
        setShowNewForm(false);
        setNewName('');
        setSelectedAssId(data.assessment.id);
        setSubView('alignment');
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  // Upload Professor-Authored Paper Exam -> Gemini Examination Alignment Assistant
  const handleAnalyzeExamFile = async (file: File) => {
    if (!selectedAssessment) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('academicWeek', String(selectedAssessment.academicWeek));
      fd.append('intendedCloIds', selectedAssessment.intendedCloIds.join(','));
      const res = await fetch(`/api/academic/courses/${course.id}/assessments/analyze-document`, {
        method: 'POST',
        headers,
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Examination alignment analysis failed.');

      // Persist extracted exercises (with ai_suggested mappings awaiting professor approval)
      const saveRes = await fetch(`/api/academic/courses/${course.id}/assessments`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...selectedAssessment,
          items: data.items,
          alignmentAlerts: data.alignmentAlerts,
          sourceDocument: {
            id: `doc-${Date.now()}`,
            fileName: data.fileName,
            mimeType: data.mimeType,
            uploadedAt: new Date().toISOString(),
            isPrivate: true,
            isDemonstrationSample: false,
          },
        }),
      });
      if (!saveRes.ok) throw new Error('Could not save analyzed examination structure.');
      setSubView('alignment');
      setFeedback({
        tone: 'ok',
        text: `Analyzed "${data.fileName}" (${data.items.length} exercises extracted, ${data.alignmentAlerts.length} coverage alerts). Review and approve CLO mappings below.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Analysis failed.' });
    } finally {
      setBusy(false);
    }
  };

  const approveOrToggleItemClo = async (item: AssessmentItem, cloId: string) => {
    if (!selectedAssessment) return;
    const existing = item.outcomeMappings.find((m) => m.cloId === cloId);
    let nextMappings = [...item.outcomeMappings];

    if (existing && existing.approvalStatus === 'professor_approved') {
      nextMappings = nextMappings.filter((m) => m.cloId !== cloId);
    } else if (existing) {
      nextMappings = nextMappings.map((m) =>
        m.cloId === cloId
          ? {
              ...m,
              approvalStatus: 'professor_approved' as const,
              approvedAt: new Date().toISOString(),
            }
          : m
      );
    } else {
      const currentAllocated = nextMappings
        .filter((m) => m.approvalStatus === 'professor_approved')
        .reduce((s, m) => s + m.allocatedMaxMarks, 0);
      const remaining = Math.max(0, (item.maxMarks ?? 10) - currentAllocated);
      if (remaining <= 0) {
        setFeedback({
          tone: 'err',
          text: `All ${item.maxMarks} marks on ${item.numberLabel} are already allocated. Remove or adjust an existing CLO mapping first to avoid double counting.`,
        });
        return;
      }
      nextMappings.push({
        id: `map-prof-${Date.now()}`,
        cloId,
        allocatedMaxMarks: remaining,
        measurementType: nextMappings.length === 0 ? 'direct' : 'allocated_estimate',
        approvalStatus: 'professor_approved',
        rationale: 'Approved by professor in Exercise × CLO matrix.',
        approvedAt: new Date().toISOString(),
      });
    }

    const nextItems = selectedAssessment.items.map((it) =>
      it.id === item.id ? { ...it, outcomeMappings: nextMappings } : it
    );
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/academic/courses/${course.id}/assessments`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...selectedAssessment, items: nextItems }),
    });
    if (res.ok) {
      await onRefresh();
    }
  };

  const updateAlertStatus = async (alertId: string, status: AlignmentAlert['status']) => {
    if (!selectedAssessment) return;
    const nextAlerts = selectedAssessment.alignmentAlerts.map((a) =>
      a.id === alertId ? { ...a, status } : a
    );
    const headers = await getAuthHeaders();
    await fetch(`/api/academic/courses/${course.id}/assessments`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...selectedAssessment, alignmentAlerts: nextAlerts }),
    });
    await onRefresh();
  };

  // Rubric Grading Logic
  const activeRubric = selectedAssessment
    ? rubrics.find((r) => r.id === selectedAssessment.rubricId || r.assessmentId === selectedAssessment.id)
    : undefined;
  const distinctGroups = Array.from(
    new Set(activeEnrolments.map((e) => e.groupName).filter((g): g is string => Boolean(g)))
  );
  const currentGroupMembers = activeEnrolments.filter((e) => e.groupName === selectedGroupName);
  const activeEval = activeRubric
    ? rubricEvaluations.find(
        (ev) => ev.rubricId === activeRubric.id && ev.groupName === selectedGroupName
      )
    : undefined;

  const handleSaveRubricScore = async (criterionId: string, levelId: string, awardedMarks: number) => {
    if (!activeRubric || !selectedAssessment) return;
    const nextEval: RubricEvaluationRecord = activeEval
      ? {
          ...activeEval,
          criterionScores: {
            ...activeEval.criterionScores,
            [criterionId]: {
              ...(activeEval.criterionScores[criterionId] ?? { criterionId }),
              selectedLevelId: levelId,
              awardedMarks,
            },
          },
        }
      : {
          id: `rub-eval-${selectedGroupName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          rubricId: activeRubric.id,
          assessmentId: selectedAssessment.id,
          courseId: course.id,
          targetType: 'group',
          groupName: selectedGroupName,
          groupMemberUserIds: currentGroupMembers.map((m) => m.studentUserId),
          individualContributionMarks: Object.fromEntries(
            currentGroupMembers.map((m) => [m.studentUserId, 100])
          ),
          criterionScores: {
            [criterionId]: { criterionId, selectedLevelId: levelId, awardedMarks },
          },
          evaluatedBy: course.ownerName,
          updatedAt: new Date().toISOString(),
        };

    const headers = await getAuthHeaders();
    await fetch(`/api/academic/courses/${course.id}/rubrics/evaluations`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(nextEval),
    });
    await onRefresh();
  };

  const handleRubricFileImport = async (file: File) => {
    if (!selectedAssessment) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('assessmentId', selectedAssessment.id);
      const res = await fetch(`/api/academic/courses/${course.id}/rubrics/extract`, {
        method: 'POST',
        headers,
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Rubric extraction failed.');
      await fetch(`/api/academic/courses/${course.id}/rubrics`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data.rubric, approvalStatus: 'approved' }),
      });
      setSubView('rubric');
      setFeedback({ tone: 'ok', text: `Imported rubric "${data.rubric.name}" from ${file.name}.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Rubric import failed.' });
    } finally {
      setBusy(false);
    }
  };

  const cloCodeById = new Map(course.clos.map((c) => [c.id, c.code]));
  const typeLabel = (type: CourseAssessment['type']) =>
    ({
      test: t('Test'),
      midterm: t('Midterm'),
      final_exam: t('Final Exam'),
      project: t('Project'),
      assignment: t('Assignment'),
      case_study: t('Case Study'),
      lab: t('Lab'),
    })[type as string] ?? String(type);

  return (
    <div className="space-y-6">
      {/* Assessment selector */}
      <SectionCard
        title={t('Course assessments')}
        description={t('Select an assessment to align, grade or evaluate.')}
        actions={
          <Button variant={showNewForm ? 'secondary' : 'outline'} size="sm" onClick={() => setShowNewForm((v) => !v)} aria-expanded={showNewForm}>
            <Plus aria-hidden />
            {t('New Paper Assessment')}
          </Button>
        }
        padded={false}
      >
        {showNewForm && (
          <form onSubmit={handleCreateAssessment} className="grid gap-3 border-b border-line bg-subtle/50 px-5 py-4 sm:grid-cols-12 sm:items-end">
            <label className="space-y-1.5 sm:col-span-6">
              <span className="block text-xs font-medium text-muted">{t('Assessment name')}</span>
              <Input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('e.g., Midterm Examination or Case Study 1')} />
            </label>
            <label className="space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-muted">{t('Type')}</span>
              <SelectField value={newType} onChange={(e) => setNewType(e.target.value as CourseAssessment['type'])} className="w-full">
                {(['test', 'midterm', 'final_exam', 'project', 'assignment', 'case_study', 'lab'] as const).map((ty) => (
                  <option key={ty} value={ty}>
                    {typeLabel(ty)}
                  </option>
                ))}
              </SelectField>
            </label>
            <label className="space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-muted">{t('Week')}</span>
              <Input type="number" min={1} max={course.totalWeeks} value={newWeek} onChange={(e) => setNewWeek(Number(e.target.value) || 1)} />
            </label>
            <Button type="submit" variant="primary" disabled={busy} className="sm:col-span-2">
              {t('Create')}
            </Button>
          </form>
        )}
        {assessments.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<ClipboardList />} title={t('No assessments yet')} description={t('Create a paper assessment to start aligning exercises and entering marks.')} />
          </div>
        ) : (
          <div className="scroll-thin flex gap-3 overflow-x-auto p-4" role="listbox" aria-label={t('Course assessments')}>
            {assessments.map((a) => {
              const selected = selectedAssessment?.id === a.id;
              const graded = grades.filter((g) => g.assessmentId === a.id).length;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => setSelectedAssId(a.id)}
                  className={cn(
                    'flex w-56 shrink-0 flex-col gap-2 rounded-control border p-3.5 text-left transition-[border-color,box-shadow,background-color] duration-150',
                    selected ? 'border-accent bg-accent-soft shadow-raise ring-1 ring-accent/30' : 'border-line bg-surface hover:border-line-strong hover:bg-hover',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-wide text-faint uppercase">
                      {typeLabel(a.type)} · {t('W{n}', { n: a.academicWeek })}
                    </span>
                    <Badge size="sm" tone={a.releaseStatus === 'published' ? 'attained' : 'partial'}>
                      {a.releaseStatus === 'published' ? t('Published') : t('Draft')}
                    </Badge>
                  </div>
                  <span className="line-clamp-2 text-sm leading-5 font-semibold text-ink">{a.name.split('(')[0].trim()}</span>
                  <span className="text-xs text-muted tabular-nums">
                    {a.items.length > 0
                      ? t('{n} exercises · {k} graded', { n: a.items.length, k: graded })
                      : t('Rubric-based · {k} graded', { k: graded })}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </SectionCard>

      {feedback && (
        <div
          role={feedback.tone === 'err' ? 'alert' : 'status'}
          className={cn(
            'flex items-start gap-2.5 rounded-card border px-4 py-3 text-sm',
            feedback.tone === 'ok' ? 'border-attained/20 bg-attained-soft text-attained' : 'border-danger/20 bg-danger-soft text-danger',
          )}
        >
          {feedback.tone === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
          <span className="flex-1">{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label={t('Dismiss')} className="rounded-[6px] p-0.5 opacity-70 hover:opacity-100">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}

      {selectedAssessment && (
        <div className="space-y-5">
          {/* Assessment header & sub-view switcher */}
          <div className="space-y-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <h2 className="m-0 text-xl font-semibold tracking-tight text-ink">{selectedAssessment.name}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{t('Week {n}', { n: selectedAssessment.academicWeek })}</Badge>
                  <Badge tone="neutral">
                    {t('Max marks')}: {selectedAssessment.maxMarks ?? t('Pending professor entry')}
                  </Badge>
                  <Badge tone="neutral">
                    {t('Weight')}:{' '}
                    {selectedAssessment.courseWeightPercent !== null ? `${selectedAssessment.courseWeightPercent}%` : t('Combined / Unstated in syllabus')}
                  </Badge>
                  {selectedAssessment.demoLabel && <Badge tone="partial">{selectedAssessment.demoLabel}</Badge>}
                </div>
              </div>
              <PublishControl
                published={selectedAssessment.releaseStatus === 'published'}
                busy={busy}
                assessmentName={selectedAssessment.name}
                onToggle={() => void handleToggleRelease()}
              />
            </div>
            <Tabs
              label={t('Assessment workspace')}
              value={subView}
              onChange={setSubView}
              items={[
                { value: 'alignment', label: t('AI Alignment & Matrix'), icon: <Sparkles /> },
                { value: 'gradebook', label: t('Exercise Gradebook'), icon: <Table2 /> },
                { value: 'rubric', label: t('Project Rubric'), icon: <ListChecks /> },
              ]}
            />
          </div>


          {/* SUBVIEW 1: AI EXAMINATION ALIGNMENT ASSISTANT & EXERCISE × CLO MATRIX */}
          {subView === 'alignment' && (
            <div className="space-y-5">
              {/* Upload Paper Exam for AI Alignment */}
              <section
                aria-labelledby="alignment-upload-title"
                className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-raise sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 gap-3.5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text">
                    <Sparkles className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <h3 id="alignment-upload-title" className="m-0 text-[15px] leading-6 font-semibold text-ink">
                      {t('Examination Alignment Assistant (Professor-Authored Paper Exams)')}
                    </h3>
                    <p className="m-0 max-w-2xl text-[13px] leading-5 text-muted">
                      {t(
                        'Upload your authored PDF or DOCX exam. Gemini extracts exercises & suggests CLO mappings against your syllabus without inventing missing marks or modifying your questions. Documents remain private to you.'
                      )}
                    </p>
                  </div>
                </div>
                <label
                  className={cn(
                    'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control bg-accent px-3.5 text-sm font-medium whitespace-nowrap text-accent-fg transition-colors duration-120 select-none hover:bg-accent-hover',
                    'focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ui-accent)_30%,transparent)]',
                    busy && 'pointer-events-none opacity-45',
                  )}
                >
                  <Upload className="size-4" aria-hidden />
                  {busy ? t('Analyzing Exam...') : t('Upload Paper Exam (PDF/DOCX)')}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    disabled={busy}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAnalyzeExamFile(f);
                    }}
                  />
                </label>
              </section>

              {/* Coverage Alerts */}
              {selectedAssessment.alignmentAlerts.length > 0 && (
                <section aria-labelledby="alignment-alerts-title" className="space-y-3">
                  <h3 id="alignment-alerts-title" className="m-0 flex items-center gap-2 text-[15px] leading-6 font-semibold text-ink">
                    <AlertTriangle className="size-4 text-partial" aria-hidden />
                    {t('Assessment Coverage & Reassessment Alerts')}
                    <Badge size="sm" tone="partial" className="tabular-nums">
                      {selectedAssessment.alignmentAlerts.length}
                    </Badge>
                  </h3>
                  {selectedAssessment.alignmentAlerts.map((al) => (
                    <Callout
                      key={al.id}
                      tone={al.status === 'dismissed' ? 'neutral' : al.status === 'accepted' ? 'attained' : 'partial'}
                      icon={al.status === 'accepted' ? <CheckCircle2 /> : <AlertTriangle />}
                      title={al.title}
                      action={
                        <div role="group" aria-label={t('Alert decision')} className="flex flex-wrap items-center gap-1.5">
                          {(['accepted', 'deferred_later', 'dismissed'] as const).map((st) => (
                            <Button
                              key={st}
                              size="sm"
                              variant={al.status === st ? 'primary' : 'outline'}
                              aria-pressed={al.status === st}
                              onClick={() => void updateAlertStatus(al.id, st)}
                            >
                              {st === 'accepted' ? t('Accept') : st === 'deferred_later' ? t('Defer Later') : t('Dismiss')}
                            </Button>
                          ))}
                        </div>
                      }
                    >
                      <p className="m-0">{al.reasoning}</p>
                      <p className="m-0 mt-1 font-medium text-ink">
                        <span className="text-accent-text">{t('Recommendation:')}</span> {al.recommendation}
                      </p>
                    </Callout>
                  ))}
                </section>
              )}

              {/* Interactive Exercise × CLO Mapping Matrix */}
              <SectionCard
                title={t('Interactive Exercise × CLO Coverage Matrix')}
                description={t(
                  'Click cells to approve AI suggestions or toggle professor-approved mappings. Allocated marks are validated to prevent double counting.'
                )}
                actions={
                  <div className="flex flex-wrap items-center gap-1.5" aria-label={t('Matrix legend')}>
                    <Badge size="sm" tone="attained">
                      <Check aria-hidden />
                      {t('Approved')}
                    </Badge>
                    <Badge size="sm" tone="partial">
                      <Sparkles aria-hidden />
                      {t('AI suggested')}
                    </Badge>
                    <Badge size="sm" tone="neutral">
                      {t('Not mapped')}
                    </Badge>
                  </div>
                }
                padded={false}
              >
                {selectedAssessment.items.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon={<Table2 />}
                      title={t('No exercises configured yet')}
                      description={t('Project assessments use the Project Rubric tab.')}
                    />
                  </div>
                ) : (
                  <DataFrame className="rounded-none border-0 rounded-b-card" label={t('Exercise × CLO coverage matrix')}>
                    <table className="w-full border-separate border-spacing-0 text-[13px]">
                      <thead>
                        <tr>
                          <th
                            scope="col"
                            className="sticky left-0 z-10 min-w-44 border-b border-r border-line bg-subtle px-4 py-2.5 text-left text-xs font-semibold text-muted"
                          >
                            {t('Exercise / Subquestion')}
                          </th>
                          <th scope="col" className="border-b border-line bg-subtle px-3 py-2.5 text-center text-xs font-semibold text-muted">
                            {t('Max')}
                          </th>
                          {course.clos.map((c) => (
                            <th
                              key={c.id}
                              scope="col"
                              title={c.shortDescription}
                              className="border-b border-l border-line bg-subtle px-2 py-2.5 text-center text-xs font-semibold whitespace-nowrap text-ink tabular-nums"
                            >
                              {c.code}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {selectedAssessment.items.map((item) => (
                          <tr key={item.id} className="group">
                            <th
                              scope="row"
                              className="sticky left-0 z-10 border-b border-r border-line bg-surface px-4 py-2.5 text-left align-top font-normal group-hover:bg-hover"
                            >
                              <div className="font-semibold text-ink">{item.numberLabel}</div>
                              <div className="line-clamp-2 text-xs leading-5 text-muted">{item.title}</div>
                            </th>
                            <td className="border-b border-line px-3 py-2.5 text-center align-middle font-semibold text-ink tabular-nums group-hover:bg-hover/60">
                              {item.maxMarks !== null ? (
                                item.maxMarks
                              ) : (
                                <Badge size="sm" tone="gap">
                                  {t('Missing')}
                                </Badge>
                              )}
                            </td>
                            {course.clos.map((clo) => {
                              const m = item.outcomeMappings.find((x) => x.cloId === clo.id);
                              const approved = m?.approvalStatus === 'professor_approved';
                              const suggested = m?.approvalStatus === 'ai_suggested';
                              const stateLabel = approved ? t('approved') : suggested ? t('AI suggested') : t('not mapped');
                              return (
                                <td key={clo.id} className="border-b border-l border-line p-1.5 text-center group-hover:bg-hover/60">
                                  <button
                                    type="button"
                                    onClick={() => void approveOrToggleItemClo(item, clo.id)}
                                    title={m?.rationale || t('Toggle {code} mapping', { code: clo.code })}
                                    aria-label={t('{clo} mapping for {item}: {state}', {
                                      clo: clo.code,
                                      item: item.numberLabel,
                                      state: stateLabel,
                                    })}
                                    aria-pressed={approved}
                                    className={cn(
                                      'inline-flex h-7 min-w-14 items-center justify-center gap-1 rounded-[8px] px-2 text-xs font-semibold tabular-nums transition-colors duration-120',
                                      approved
                                        ? 'bg-attained-soft text-attained ring-1 ring-attained/30 ring-inset'
                                        : suggested
                                          ? 'border border-dashed border-partial/60 bg-partial-soft text-partial'
                                          : 'border border-line text-faint hover:border-accent hover:text-accent-text',
                                    )}
                                  >
                                    {approved ? (
                                      <>
                                        <Check className="size-3" aria-hidden />
                                        {`${m.allocatedMaxMarks}m`}
                                      </>
                                    ) : suggested ? (
                                      `AI ${m.allocatedMaxMarks}m`
                                    ) : (
                                      '—'
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </DataFrame>
                )}
              </SectionCard>
            </div>
          )}

          {/* SUBVIEW 2: SPREADSHEET EXERCISE-LEVEL GRADEBOOK & EXCEL IMPORT */}
          {subView === 'gradebook' && (
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-3 shadow-raise lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-60">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <Input
                      type="search"
                      value={gbSearch}
                      onChange={(e) => setGbSearch(e.target.value)}
                      placeholder={t('Filter students...')}
                      aria-label={t('Filter students...')}
                      className="pl-9"
                    />
                  </div>
                  <span className="hidden items-center gap-1.5 text-xs text-muted xl:flex">
                    <Keyboard className="size-3.5" aria-hidden />
                    {t('Arrow keys / Enter to move')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => void handleDownloadGradeTemplate()}>
                    <Download aria-hidden />
                    {t('Excel Template')}
                  </Button>
                  <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:bg-hover focus-within:outline-2 focus-within:outline-focus">
                    <FileSpreadsheet className="size-4 text-attained" aria-hidden />
                    {t('Import XLSX / CSV')}
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleGradeImportUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {dirtyGradebook && (
                    <Button variant="ghost" size="sm" onClick={() => setCellValues(savedCellValues)} disabled={busy}>
                      <Undo2 aria-hidden />
                      {t('Discard')}
                    </Button>
                  )}
                  <Button variant="primary" size="sm" onClick={() => void handleSaveGrades()} disabled={busy || !dirtyGradebook}>
                    <Save aria-hidden />
                    {dirtyGradebook ? t('Save Grade Changes*') : t('Grades Saved')}
                  </Button>
                </div>
              </div>

              {/* Entry legend */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
                <span>{t('Enter a mark, or:')}</span>
                <span className="flex items-center gap-1.5">
                  <kbd className="rounded-[5px] border border-line bg-subtle px-1.5 font-mono text-[11px] text-ink">0</kbd>
                  {t('explicit zero')}
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="rounded-[5px] border border-line bg-subtle px-1.5 font-mono text-[11px] text-ink">ABS</kbd>
                  {t('absent')}
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="rounded-[5px] border border-line bg-subtle px-1.5 font-mono text-[11px] text-ink">EX</kbd>
                  {t('exempt')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-4 w-6 rounded-[5px] border border-dashed border-line-strong" />
                  {t('blank = not graded')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block size-2 rounded-full bg-partial" />
                  {t('unsaved')}
                </span>
              </div>

              {/* Excel grade import preview gate */}
              {gradeImportPreview && (
                <SectionCard
                  className="border-accent/40 ring-1 ring-accent/20"
                  title={t('Grade Import Validation Preview — {file}', { file: gradeImportPreview.fileName })}
                  description={t('Parsed {n} rows · Missing active students: {m}', {
                    n: gradeImportPreview.rows.length,
                    m: gradeImportPreview.missingEnrolledStudents.length,
                  })}
                  actions={
                    <>
                      <Button variant="ghost" size="sm" onClick={() => setGradeImportPreview(null)}>
                        {t('Cancel')}
                      </Button>
                      <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleCommitGradeImport()}>
                        <CheckCircle2 aria-hidden />
                        {t('Commit Validated Grades')}
                      </Button>
                    </>
                  }
                  padded={false}
                >
                  <div className="flex flex-wrap gap-2 px-5 pt-4">
                    <Badge tone="attained">{t('{n} valid', { n: gradeImportPreview.rows.filter((r) => r.status === 'valid').length })}</Badge>
                    <Badge tone="partial">
                      {t('{n} overwrite', { n: gradeImportPreview.rows.filter((r) => r.status === 'warning_overwrite').length })}
                    </Badge>
                    <Badge tone="gap">
                      {t('{n} with issues', { n: gradeImportPreview.rows.filter((r) => r.status !== 'valid' && r.status !== 'warning_overwrite').length })}
                    </Badge>
                  </div>
                  {gradeImportPreview.hasOverwriteConflicts && (
                    <label className="mx-5 mt-4 flex cursor-pointer items-start gap-3 rounded-control border border-partial/25 bg-partial-soft px-3.5 py-3 text-[13px] text-ink">
                      <input type="checkbox" checked={allowOverwrite} onChange={(e) => setAllowOverwrite(e.target.checked)} className="mt-0.5 size-4 accent-[var(--ui-accent)]" />
                      <span>
                        <strong>{t('Explicit Overwrite Confirmation')}:</strong>{' '}
                        {t('Some rows modify existing recorded marks. Check to confirm replacing existing grades (the full revision audit trail is preserved).')}
                      </span>
                    </label>
                  )}
                  <DataFrame className="m-5 max-h-64">
                    <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                      <thead>
                        <tr>
                          {[t('Row'), t('Student ID'), t('Name'), t('Calc Total'), t('Validation')].map((h) => (
                            <th key={h} className="sticky top-0 border-b border-line bg-subtle px-3 py-2 text-xs font-semibold text-muted">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {gradeImportPreview.rows.map((r) => (
                          <tr key={r.rowNumber} className={cn(r.status !== 'valid' && r.status !== 'warning_overwrite' && 'bg-gap-soft/60')}>
                            <td className="border-b border-line px-3 py-2 font-mono text-xs text-faint">{r.rowNumber}</td>
                            <td className="border-b border-line px-3 py-2 font-mono text-xs">{r.studentId}</td>
                            <td className="border-b border-line px-3 py-2">{r.studentName}</td>
                            <td className="border-b border-line px-3 py-2 font-mono text-xs tabular-nums">{r.calculatedTotal ?? '—'}</td>
                            <td className="border-b border-line px-3 py-2">
                              {r.status === 'valid' ? (
                                <Badge size="sm" tone="attained">
                                  {t('Valid')}
                                </Badge>
                              ) : r.status === 'warning_overwrite' ? (
                                <Badge size="sm" tone="partial">
                                  {t('Overwrites existing mark')}
                                </Badge>
                              ) : (
                                <span className="text-xs text-gap">{r.issues.join('; ')}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </DataFrame>
                </SectionCard>
              )}

              {/* Spreadsheet */}
              {selectedAssessment.items.length === 0 ? (
                <EmptyState
                  icon={<ListChecks />}
                  title={t('This assessment is evaluated with a Project Rubric.')}
                  description={t('It has no paper-exam exercises. Evaluate teams and individual contributions in the rubric view.')}
                  action={
                    <Button variant="outline" onClick={() => setSubView('rubric')}>
                      {t('Project Rubric')} <ArrowRight aria-hidden />
                    </Button>
                  }
                />
              ) : (
                (() => {
                  const q = gbSearch.trim().toLowerCase();
                  const rows = enrolments.filter((e) => {
                    if (!q) return true;
                    const s = studentByUid.get(e.studentUserId);
                    return e.studentId.toLowerCase().includes(q) || `${s?.firstName || ''} ${s?.lastName || ''}`.toLowerCase().includes(q);
                  });
                  const items = selectedAssessment.items;
                  const focusCell = (r: number, c: number) => {
                    const el = document.querySelector<HTMLInputElement>(`[data-gb-cell="${r}:${c}"]`);
                    if (el) {
                      el.focus();
                      el.select();
                    }
                  };
                  const onCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
                    const input = e.currentTarget;
                    // A fully selected cell (as after focusing) moves immediately, like a spreadsheet.
                    const allSelected = input.selectionStart === 0 && input.selectionEnd === input.value.length;
                    const atStart = allSelected || (input.selectionStart === 0 && input.selectionEnd === 0);
                    const atEnd = allSelected || input.selectionStart === input.value.length;
                    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) {
                      e.preventDefault();
                      focusCell(r + 1, c);
                    } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
                      e.preventDefault();
                      focusCell(r - 1, c);
                    } else if (e.key === 'ArrowRight' && atEnd) {
                      e.preventDefault();
                      focusCell(r, c + 1);
                    } else if (e.key === 'ArrowLeft' && atStart) {
                      e.preventDefault();
                      focusCell(r, c - 1);
                    } else if (e.key === 'Escape') {
                      const key = input.dataset.gbKey;
                      if (key) setCellValues((prev) => ({ ...prev, [key]: savedCellValues[key] ?? '' }));
                    }
                  };

                  // Column statistics from current cell inputs (display only).
                  const colStats = items.map((it) => {
                    let sum = 0;
                    let n = 0;
                    for (const e of rows) {
                      if (e.status === 'withdrawn') continue;
                      const p = parseCell(cellValues[`${e.studentUserId}::${it.id}`] ?? '', it.maxMarks);
                      if (p.earnedMarks !== null && !p.invalid) {
                        sum += p.earnedMarks;
                        n += 1;
                      }
                    }
                    return { avg: n ? sum / n : null, n };
                  });

                  return (
                    <DataFrame label={t('Exercise Gradebook')} className="max-h-[70vh]">
                      <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                        <thead>
                          <tr>
                            <th className="sticky top-0 left-0 z-30 min-w-[112px] border-b border-line bg-subtle px-3 py-2.5 text-xs font-semibold text-muted">
                              {t('Student ID')}
                            </th>
                            <th className="sticky top-0 left-[112px] z-30 min-w-[180px] border-r border-b border-line bg-subtle px-3 py-2.5 text-xs font-semibold text-muted">
                              {t('Name')}
                            </th>
                            {items.map((it) => {
                              const clos = it.outcomeMappings
                                .filter((m) => m.approvalStatus === 'professor_approved')
                                .map((m) => cloCodeById.get(m.cloId) ?? m.cloId);
                              return (
                                <th key={it.id} className="sticky top-0 z-20 min-w-[92px] border-b border-line bg-subtle px-2 py-2 text-center align-top">
                                  <div className="text-xs font-semibold text-ink">{it.numberLabel}</div>
                                  <div className="text-[11px] font-normal text-faint tabular-nums">
                                    {t('Max {n}', { n: it.maxMarks ?? '?' })}
                                  </div>
                                  {clos.length > 0 && (
                                    <div className="mt-1 flex flex-wrap justify-center gap-0.5">
                                      {clos.map((c) => (
                                        <span key={c} className="rounded-[4px] bg-accent-soft px-1 text-[10px] font-semibold text-accent-text">
                                          {c}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </th>
                              );
                            })}
                            <th className="sticky top-0 z-20 min-w-[96px] border-b border-l border-line bg-subtle px-3 py-2.5 text-right text-xs font-semibold text-muted">
                              {t('Total')}
                            </th>
                            <th className="sticky top-0 z-20 min-w-[72px] border-b border-line bg-subtle px-3 py-2.5 text-right text-xs font-semibold text-muted">%</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((enrol, rowIndex) => {
                            const stu = studentByUid.get(enrol.studentUserId);
                            const isWithdrawn = enrol.status === 'withdrawn';
                            // Live preview total from current cell inputs (same engine as before).
                            const syntheticGrade: StudentAssessmentGrade = {
                              id: 'preview',
                              courseId: course.id,
                              assessmentId: selectedAssessment.id,
                              assessmentVersion: selectedAssessment.version,
                              studentUserId: enrol.studentUserId,
                              studentId: enrol.studentId,
                              itemMarks: Object.fromEntries(
                                items.map((it) => {
                                  const parsed = parseCell(cellValues[`${enrol.studentUserId}::${it.id}`] ?? '', it.maxMarks);
                                  return [it.id, { itemId: it.id, status: parsed.status, earnedMarks: parsed.earnedMarks }];
                                }),
                              ),
                              updatedAt: '',
                              updatedBy: '',
                            };
                            const liveTotal = computeStudentAssessmentTotal(selectedAssessment, syntheticGrade, enrol.status);
                            const rowBg = isWithdrawn ? 'bg-subtle' : 'bg-surface group-hover:bg-hover';

                            return (
                              <tr key={enrol.id} className={cn('group', isWithdrawn && 'text-faint')}>
                                <td className={cn('sticky left-0 z-10 border-b border-line px-3 py-1 font-mono text-xs', rowBg)}>{enrol.studentId}</td>
                                <td className={cn('sticky left-[112px] z-10 border-r border-b border-line px-3 py-1 font-medium whitespace-nowrap', rowBg)}>
                                  {stu ? `${stu.firstName} ${stu.lastName}` : enrol.studentId}
                                  {isWithdrawn && (
                                    <Badge size="sm" tone="gap" className="ml-2">
                                      {t('Withdrawn')}
                                    </Badge>
                                  )}
                                </td>
                                {items.map((it, colIndex) => {
                                  const key = `${enrol.studentUserId}::${it.id}`;
                                  const val = cellValues[key] ?? '';
                                  const parsed = parseCell(val, it.maxMarks);
                                  const dirty = (savedCellValues[key] ?? '') !== val;
                                  return (
                                    <td key={it.id} className={cn('border-b border-line p-1 text-center', isWithdrawn ? 'bg-subtle' : 'group-hover:bg-hover/60')}>
                                      <div className="relative">
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          autoComplete="off"
                                          spellCheck={false}
                                          disabled={isWithdrawn}
                                          value={val}
                                          data-gb-cell={`${rowIndex}:${colIndex}`}
                                          data-gb-key={key}
                                          onFocus={(e) => e.currentTarget.select()}
                                          onKeyDown={(e) => onCellKeyDown(e, rowIndex, colIndex)}
                                          onChange={(e) => {
                                            setCellValues((prev) => ({ ...prev, [key]: e.target.value }));
                                            setDirtyGradebook(true);
                                          }}
                                          aria-label={`${enrol.studentId} ${it.numberLabel}`}
                                          aria-invalid={parsed.invalid || undefined}
                                          className={cn(
                                            'h-8 w-full min-w-[72px] rounded-[7px] border px-2 text-center font-mono text-[13px] tabular-nums transition-[border-color,box-shadow,background-color] duration-120 outline-none',
                                            'focus:border-accent focus:bg-surface focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ui-accent)_22%,transparent)]',
                                            parsed.invalid
                                              ? 'border-danger bg-danger-soft text-danger'
                                              : parsed.status === 'absent'
                                                ? 'border-transparent bg-partial-soft font-semibold text-partial'
                                                : parsed.status === 'exempt'
                                                  ? 'border-transparent bg-descriptive-soft font-semibold text-descriptive'
                                                  : parsed.status === 'zero'
                                                    ? 'border-transparent bg-gap-soft text-gap'
                                                    : val === ''
                                                      ? 'border-dashed border-line-strong bg-transparent'
                                                      : 'border-transparent bg-transparent text-ink hover:border-line',
                                            isWithdrawn && 'cursor-not-allowed opacity-50',
                                          )}
                                        />
                                        {dirty && <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-partial" />}
                                      </div>
                                    </td>
                                  );
                                })}
                                <td className={cn('border-b border-l border-line px-3 py-1 text-right font-mono text-[13px] font-semibold tabular-nums', isWithdrawn ? 'bg-subtle' : 'text-ink')}>
                                  {liveTotal.earnedMarks !== null ? `${roundDisplay(liveTotal.earnedMarks, 1)}/${liveTotal.maxMarks}` : liveTotal.status}
                                </td>
                                <td className={cn('border-b border-line px-3 py-1 text-right font-mono text-[13px] font-semibold tabular-nums', isWithdrawn ? 'bg-subtle' : 'text-accent-text')}>
                                  {liveTotal.percent !== null ? `${roundDisplay(liveTotal.percent, 1)}%` : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan={2} className="sticky bottom-0 left-0 z-20 border-t border-r border-line bg-subtle px-3 py-2 text-xs font-semibold text-muted">
                              {t('Class average')}
                            </td>
                            {colStats.map((s, i) => (
                              <td key={items[i].id} className="sticky bottom-0 z-10 border-t border-line bg-subtle px-2 py-2 text-center text-xs font-semibold text-ink tabular-nums">
                                {s.avg !== null ? roundDisplay(s.avg, 1) : '—'}
                                <span className="block text-[10px] font-normal text-faint">{t('n = {n}', { n: s.n })}</span>
                              </td>
                            ))}
                            <td colSpan={2} className="sticky bottom-0 border-t border-l border-line bg-subtle" />
                          </tr>
                        </tfoot>
                      </table>
                    </DataFrame>
                  );
                })()
              )}

              {/* Grade import audit trail */}
              {gradeImports.filter((gi) => gi.assessmentId === selectedAssessment.id).length > 0 && (
                <SectionCard title={t('Grade Import Audit Log')}>
                  <ol className="relative m-0 list-none space-y-3 p-0 before:absolute before:top-1 before:bottom-1 before:left-[5px] before:w-px before:bg-line">
                    {gradeImports
                      .filter((gi) => gi.assessmentId === selectedAssessment.id)
                      .map((gi) => (
                        <li key={gi.id} className="relative pl-6 text-[13px]">
                          <span aria-hidden className="absolute top-1.5 left-0 size-[11px] rounded-full border-2 border-surface bg-attained" />
                          <p className="m-0 text-ink">
                            <strong className="font-medium">{gi.fileName}</strong> · {gi.summary}
                          </p>
                          <p className="m-0 text-xs text-faint">
                            {gi.importedBy} · {new Date(gi.importedAt).toLocaleString()}
                          </p>
                        </li>
                      ))}
                  </ol>
                </SectionCard>
              )}
            </div>
          )}


          {/* SUBVIEW 3: CONFIGURABLE PROJECT RUBRIC GRID */}
          {subView === 'rubric' && (
            <div className="space-y-5">
              <section
                aria-labelledby="rubric-title"
                className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-raise sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 gap-3.5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text">
                    <ClipboardList className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <h3 id="rubric-title" className="m-0 text-[15px] leading-6 font-semibold text-ink">
                      {activeRubric ? activeRubric.name : t('Project & Practical Assessment Rubric')}
                    </h3>
                    <p className="m-0 max-w-2xl text-[13px] leading-5 text-muted">
                      {activeRubric
                        ? activeRubric.frameworkLabel || activeRubric.calculationMethodology
                        : t('Upload your institutional rubric (PDF/DOCX/XLSX) or attach a rubric to this assessment.')}
                    </p>
                  </div>
                </div>
                <label
                  className={cn(
                    'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control border border-line bg-surface px-3.5 text-sm font-medium whitespace-nowrap text-ink transition-colors duration-120 select-none hover:bg-hover',
                    'focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ui-accent)_30%,transparent)]',
                  )}
                >
                  <Upload className="size-4" aria-hidden />
                  {t('Import Institutional Rubric (AI)')}
                  <input
                    type="file"
                    accept=".pdf,.docx,.xlsx,.csv,.txt"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleRubricFileImport(f);
                    }}
                  />
                </label>
              </section>

              {activeRubric ? (
                <div className="space-y-5">
                  {activeRubric.isIllustrativeDemo && (
                    <Callout tone="partial" icon={<AlertTriangle />} title={t('Illustrative Demonstration Grid')}>
                      {t(
                        'This business plan rubric is a clearly labelled demonstration example—not an official FIBAA or ABET accreditation grid. Group scores remain distinct from individual contribution scores.'
                      )}
                    </Callout>
                  )}

                  <SectionCard
                    title={t('Rubric scoring grid')}
                    description={t('Select a performance level for each criterion. Scores save immediately.')}
                    actions={
                      activeRubric.isGroupProject && distinctGroups.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex items-center gap-2 text-xs font-medium text-muted">
                            {t('Select Project Group:')}
                            <SelectField
                              value={selectedGroupName}
                              onChange={(e) => setSelectedGroupName(e.target.value)}
                              className="h-8 text-[13px] font-medium"
                            >
                              {distinctGroups.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </SelectField>
                          </label>
                          <div className="rounded-control border border-line bg-subtle px-3 py-1.5 text-xs text-muted">
                            {t('Group Rubric Total:')}{' '}
                            <strong className="font-semibold text-ink tabular-nums">
                              {activeRubric.criteria.reduce(
                                (s, c) => s + (activeEval?.criterionScores[c.id]?.awardedMarks ?? 0),
                                0
                              )}{' '}
                              / {activeRubric.criteria.reduce((s, c) => s + c.maxMarks, 0)}
                            </strong>
                          </div>
                        </div>
                      ) : undefined
                    }
                    padded={false}
                  >
                    <RubricGrid
                      criteria={activeRubric.criteria}
                      criterionScores={activeEval?.criterionScores}
                      cloCodeById={cloCodeById}
                      onSelect={(criterionId, levelId, midMark) => void handleSaveRubricScore(criterionId, levelId, midMark)}
                    />
                  </SectionCard>

                  {/* Separate Individual Contribution Tracking for Group Projects */}
                  {activeRubric.isGroupProject && currentGroupMembers.length > 0 && (
                    <SectionCard
                      title={
                        <span className="inline-flex items-center gap-2">
                          <CheckCircle2 className="size-4 text-attained" aria-hidden />
                          {t('Distinct Individual Contribution Scores — {group}', { group: selectedGroupName })}
                        </span>
                      }
                      description={t(
                        'Group rubric marks are never assumed to demonstrate equal individual attainment. Individual contributions are tracked separately:'
                      )}
                    >
                      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:grid-cols-4">
                        {currentGroupMembers.map((m) => {
                          const stu = studentByUid.get(m.studentUserId);
                          const indiv = activeEval?.individualContributionMarks?.[m.studentUserId];
                          const hasIndiv = indiv !== undefined && indiv !== null;
                          return (
                            <li
                              key={m.id}
                              className="flex items-center justify-between gap-2 rounded-control border border-line bg-surface px-3 py-2.5"
                            >
                              <span className="min-w-0 truncate text-[13px] font-medium text-ink">
                                {stu ? `${stu.firstName} ${stu.lastName}` : m.studentId}
                              </span>
                              <Badge size="sm" tone={hasIndiv ? 'accent' : 'not-graded'} className="tabular-nums">
                                {hasIndiv ? `${indiv}%` : t('Pending')}
                              </Badge>
                            </li>
                          );
                        })}
                      </ul>
                    </SectionCard>
                  )}
                </div>
              ) : (
                <EmptyState
                  icon={<ClipboardList />}
                  title={t('No rubric attached to this assessment yet')}
                  description={t(
                    'Select “Final Entrepreneurship Project” to inspect the illustrative MGT 440 rubric, or upload your own institutional rubric above.'
                  )}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ───────────────────────── Presentational helpers (alignment & rubric sub-views) ───────────────────────── */

/** Criteria × performance-level grid. Each level cell saves the level's mid-mark, as before. */
function RubricGrid({
  criteria,
  criterionScores,
  cloCodeById,
  onSelect,
}: {
  criteria: AssessmentRubric['criteria'];
  criterionScores: RubricEvaluationRecord['criterionScores'] | undefined;
  cloCodeById: Map<string, string>;
  onSelect: (criterionId: string, levelId: string, midMark: number) => void;
}) {
  const t = useT();
  const levelCount = Math.max(0, ...criteria.map((c) => c.levels.length));
  const headers = Array.from({ length: levelCount }, (_, i) => {
    const labels = criteria.map((c) => c.levels[i]?.label);
    const first = labels[0];
    return first && labels.every((l) => l === first) ? first : t('Level {n}', { n: i + 1 });
  });

  return (
    <DataFrame className="rounded-none rounded-b-card border-0" label={t('Rubric criteria by performance level')}>
      <table className="w-full border-separate border-spacing-0 text-[13px]">
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-52 border-b border-r border-line bg-subtle px-4 py-2.5 text-left text-xs font-semibold text-muted"
            >
              {t('Criterion')}
            </th>
            {headers.map((h, i) => (
              <th key={i} scope="col" className="border-b border-l border-line bg-subtle px-3 py-2.5 text-left text-xs font-semibold text-ink">
                {h}
              </th>
            ))}
            <th scope="col" className="border-b border-l border-line bg-subtle px-3 py-2.5 text-right text-xs font-semibold text-muted">
              {t('Score')}
            </th>
          </tr>
        </thead>
        <tbody>
          {criteria.map((crit) => {
            const currentScore = criterionScores?.[crit.id];
            return (
              <tr key={crit.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 w-64 max-w-72 border-b border-r border-line bg-surface px-4 py-3 text-left align-top font-normal"
                >
                  <div className="font-semibold text-ink">{crit.name}</div>
                  {crit.description && <p className="m-0 mt-0.5 line-clamp-3 text-xs leading-5 text-muted">{crit.description}</p>}
                  {crit.cloIds.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {crit.cloIds.map((id) => (
                        <Badge key={id} size="sm" tone="accent">
                          {cloCodeById.get(id) ?? id}
                        </Badge>
                      ))}
                    </div>
                  )}
                </th>
                {Array.from({ length: levelCount }, (_, i) => {
                  const lvl = crit.levels[i];
                  if (!lvl) return <td key={i} className="border-b border-l border-line bg-subtle/40" />;
                  const selected = currentScore?.selectedLevelId === lvl.id;
                  const midMark = Math.round((lvl.minMarks + lvl.maxMarks) / 2);
                  return (
                    <td key={lvl.id} className="border-b border-l border-line p-1.5 align-top">
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onSelect(crit.id, lvl.id, midMark)}
                        className={cn(
                          'flex h-full min-h-24 w-full min-w-44 flex-col gap-1 rounded-[10px] border p-2.5 text-left transition-[border-color,background-color] duration-120',
                          selected
                            ? 'border-attained/40 bg-attained-soft ring-1 ring-attained/30 ring-inset'
                            : 'border-transparent hover:border-line-strong hover:bg-hover',
                        )}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">{lvl.label}</span>
                          <span className="text-[11px] font-medium text-muted tabular-nums">
                            {lvl.minMarks}–{lvl.maxMarks}
                          </span>
                        </span>
                        <span className="text-[11.5px] leading-5 text-muted">{lvl.descriptor}</span>
                        {selected && (
                          <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-attained tabular-nums">
                            <Check className="size-3" aria-hidden /> {t('Selected ({n}m)', { n: currentScore?.awardedMarks ?? '—' })}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
                <td className="border-b border-l border-line px-3 py-3 text-right align-top font-semibold whitespace-nowrap text-ink tabular-nums">
                  {currentScore?.awardedMarks ?? '—'} / {crit.maxMarks}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DataFrame>
  );
}
