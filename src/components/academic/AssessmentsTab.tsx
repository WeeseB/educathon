import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Plus,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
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

  return (
    <div className="space-y-5">
      {/* Assessment Selector Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {assessments.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedAssId(a.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors border ${
                  selectedAssessment?.id === a.id
                    ? 'bg-[#1E1B4B] text-white border-[#1E1B4B] dark:bg-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span>{a.name.split('(')[0].trim()}</span>
                <span className="ml-2 font-mono text-[10px] opacity-80">
                  W{a.academicWeek} • {a.releaseStatus === 'published' ? 'Published' : 'Draft'}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Paper Assessment
          </button>
        </div>

        {showNewForm && (
          <form
            onSubmit={handleCreateAssessment}
            className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
          >
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Midterm Examination or Case Study 1"
              className="sm:col-span-6 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as CourseAssessment['type'])}
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="test">Test</option>
              <option value="midterm">Midterm</option>
              <option value="final_exam">Final Exam</option>
              <option value="project">Project</option>
              <option value="assignment">Assignment</option>
              <option value="case_study">Case Study</option>
              <option value="lab">Lab</option>
            </select>
            <input
              type="number"
              min={1}
              max={course.totalWeeks}
              value={newWeek}
              onChange={(e) => setNewWeek(Number(e.target.value) || 1)}
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              placeholder="Week"
            />
            <button
              type="submit"
              disabled={busy}
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-teal-600 text-white font-semibold cursor-pointer"
            >
              Create
            </button>
          </form>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-lg p-3 text-xs border ${
            feedback.tone === 'ok'
              ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {selectedAssessment && (
        <div className="space-y-4">
          {/* Sub-header & Sub-view switcher */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                {selectedAssessment.name}
              </h3>
              <p className="text-xs text-slate-500">
                Week {selectedAssessment.academicWeek} • Max Marks:{' '}
                {selectedAssessment.maxMarks ?? 'Pending professor entry'} • Weight:{' '}
                {selectedAssessment.courseWeightPercent !== null
                  ? `${selectedAssessment.courseWeightPercent}%`
                  : 'Combined / Unstated in syllabus'}
                {selectedAssessment.demoLabel ? ` • ${selectedAssessment.demoLabel}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
                {(
                  [
                    { id: 'alignment', label: 'AI Alignment & Matrix' },
                    { id: 'gradebook', label: 'Exercise Gradebook' },
                    { id: 'rubric', label: 'Project Rubric' },
                  ] as const
                ).map((sv) => (
                  <button
                    key={sv.id}
                    type="button"
                    onClick={() => setSubView(sv.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      subView === sv.id
                        ? 'bg-white dark:bg-slate-900 text-[#1E1B4B] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {sv.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void handleToggleRelease()}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  selectedAssessment.releaseStatus === 'published'
                    ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-800'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                }`}
              >
                {selectedAssessment.releaseStatus === 'published' ? (
                  <>
                    <Eye className="w-3.5 h-3.5" /> Published to Students
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" /> Private Draft — Click to Publish
                  </>
                )}
              </button>
            </div>
          </div>

          {/* SUBVIEW 1: AI EXAMINATION ALIGNMENT ASSISTANT & EXERCISE × CLO MATRIX */}
          {subView === 'alignment' && (
            <div className="space-y-5">
              {/* Upload Paper Exam for AI Alignment */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#1E1B4B] dark:text-white">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Examination Alignment Assistant (Professor-Authored Paper Exams)
                  </div>
                  <p className="text-xs text-slate-500">
                    Upload your authored PDF or DOCX exam. Gemini extracts exercises & suggests CLO
                    mappings against your syllabus without inventing missing marks or modifying your
                    questions. Documents remain private to you.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold shrink-0 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {busy ? 'Analyzing Exam...' : 'Upload Paper Exam (PDF/DOCX)'}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    disabled={busy}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAnalyzeExamFile(f);
                    }}
                  />
                </label>
              </div>

              {/* Coverage Alerts */}
              {selectedAssessment.alignmentAlerts.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="font-display font-bold text-sm flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Assessment Coverage & Reassessment Alerts
                  </h4>
                  {selectedAssessment.alignmentAlerts.map((al) => (
                    <div
                      key={al.id}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-amber-300 dark:border-amber-800 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-900 dark:text-white">{al.title}</p>
                        <p className="text-slate-600 dark:text-slate-300">{al.reasoning}</p>
                        <p className="text-teal-700 dark:text-teal-400 font-medium">
                          Recommendation: {al.recommendation}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(['accepted', 'deferred_later', 'dismissed'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void updateAlertStatus(al.id, st)}
                            className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                              al.status === st
                                ? 'bg-indigo-700 text-white border-indigo-700'
                                : 'border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {st === 'accepted'
                              ? 'Accept'
                              : st === 'deferred_later'
                                ? 'Defer Later'
                                : 'Dismiss'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Interactive Exercise × CLO Mapping Matrix */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div>
                  <h4 className="font-display font-bold text-sm">
                    Interactive Exercise × CLO Coverage Matrix
                  </h4>
                  <p className="text-xs text-slate-500">
                    Click cells to approve AI suggestions or toggle professor-approved mappings.
                    Allocated marks are validated to prevent double counting.
                  </p>
                </div>
                {selectedAssessment.items.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No exercises configured yet (project assessments use the Project Rubric tab).
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-slate-200 dark:border-slate-800">
                      <thead className="bg-slate-50 dark:bg-slate-800/60">
                        <tr>
                          <th className="p-2.5 text-left">Exercise / Subquestion</th>
                          <th className="p-2.5 text-center font-mono">Max</th>
                          {course.clos.map((c) => (
                            <th key={c.id} className="p-2 text-center font-mono">
                              {c.code}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {selectedAssessment.items.map((item) => (
                          <tr key={item.id}>
                            <td className="p-2.5">
                              <div className="font-semibold">{item.numberLabel}</div>
                              <div className="text-slate-500">{item.title}</div>
                            </td>
                            <td className="p-2.5 text-center font-mono font-bold">
                              {item.maxMarks !== null ? item.maxMarks : 'Missing'}
                            </td>
                            {course.clos.map((clo) => {
                              const m = item.outcomeMappings.find((x) => x.cloId === clo.id);
                              const approved = m?.approvalStatus === 'professor_approved';
                              const suggested = m?.approvalStatus === 'ai_suggested';
                              return (
                                <td key={clo.id} className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => void approveOrToggleItemClo(item, clo.id)}
                                    title={m?.rationale || `Toggle ${clo.code} mapping`}
                                    className={`px-2 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                                      approved
                                        ? 'bg-teal-600 text-white'
                                        : suggested
                                          ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-400'
                                          : 'border border-slate-200 dark:border-slate-700 text-slate-400 hover:border-indigo-400'
                                    }`}
                                  >
                                    {approved
                                      ? `${m.allocatedMaxMarks}m`
                                      : suggested
                                        ? `AI ${m.allocatedMaxMarks}m`
                                        : '—'}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBVIEW 2: SPREADSHEET EXERCISE-LEVEL GRADEBOOK & EXCEL IMPORT */}
          {subView === 'gradebook' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={gbSearch}
                    onChange={(e) => setGbSearch(e.target.value)}
                    placeholder="Filter students..."
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-48"
                  />
                  <span className="text-[11px] text-slate-500">
                    Enter numeric mark, <code className="font-mono">0</code> (explicit zero),{' '}
                    <code className="font-mono">ABS</code> (absent), <code className="font-mono">EX</code>{' '}
                    (exempt), or leave blank (not graded).
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadGradeTemplate()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Excel Template
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                    Import XLSX / CSV
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleGradeImportUpload(f);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSaveGrades()}
                    disabled={busy || !dirtyGradebook}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {dirtyGradebook ? 'Save Grade Changes*' : 'Grades Saved'}
                  </button>
                </div>
              </div>

              {/* Excel Grade Import Preview Gate */}
              {gradeImportPreview && (
                <div className="bg-white dark:bg-slate-900 rounded-xl border-2 border-teal-400 dark:border-teal-700 p-4 space-y-3 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display font-bold text-sm">
                        Grade Import Validation Preview — {gradeImportPreview.fileName}
                      </h4>
                      <p className="text-slate-500">
                        Parsed {gradeImportPreview.rows.length} rows • Missing active students:{' '}
                        {gradeImportPreview.missingEnrolledStudents.length}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setGradeImportPreview(null)}
                        className="px-3 py-1.5 rounded border border-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCommitGradeImport()}
                        className="px-3.5 py-1.5 rounded bg-teal-600 text-white font-semibold cursor-pointer"
                      >
                        Commit Validated Grades
                      </button>
                    </div>
                  </div>
                  {gradeImportPreview.hasOverwriteConflicts && (
                    <label className="flex items-center gap-2 p-2.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowOverwrite}
                        onChange={(e) => setAllowOverwrite(e.target.checked)}
                      />
                      <span>
                        <strong>Explicit Overwrite Confirmation:</strong> Some rows modify existing
                        recorded marks. Check to confirm replacing existing grades (full revision
                        audit trail will be preserved).
                      </span>
                    </label>
                  )}
                  <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <th className="p-2">Row</th>
                          <th className="p-2">Student ID</th>
                          <th className="p-2">Name</th>
                          <th className="p-2">Calc Total</th>
                          <th className="p-2">Validation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {gradeImportPreview.rows.map((r) => (
                          <tr key={r.rowNumber}>
                            <td className="p-2 font-mono">{r.rowNumber}</td>
                            <td className="p-2 font-mono">{r.studentId}</td>
                            <td className="p-2">{r.studentName}</td>
                            <td className="p-2 font-mono">{r.calculatedTotal ?? '—'}</td>
                            <td className="p-2">
                              {r.status === 'valid' ? (
                                <span className="text-teal-700 font-semibold">Valid</span>
                              ) : r.status === 'warning_overwrite' ? (
                                <span className="text-amber-700 font-semibold">
                                  Overwrites existing mark
                                </span>
                              ) : (
                                <span className="text-rose-600">{r.issues.join('; ')}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Spreadsheet Table */}
              {selectedAssessment.items.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                  This assessment uses a Project Rubric rather than paper exam exercises. Open the{' '}
                  <button
                    type="button"
                    onClick={() => setSubView('rubric')}
                    className="text-indigo-700 font-semibold underline cursor-pointer"
                  >
                    Project Rubric
                  </button>{' '}
                  tab to evaluate teams and students.
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold sticky left-0 bg-slate-50 dark:bg-slate-800/70">
                          Student ID
                        </th>
                        <th className="px-3 py-2.5 font-semibold">Name</th>
                        {selectedAssessment.items.map((it) => (
                          <th key={it.id} className="px-3 py-2.5 text-center font-mono">
                            <div>{it.numberLabel}</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              Max {it.maxMarks ?? '?'} •{' '}
                              {it.outcomeMappings
                                .filter((m) => m.approvalStatus === 'professor_approved')
                                .map((m) => m.cloId)
                                .join(', ')}
                            </div>
                          </th>
                        ))}
                        <th className="px-3 py-2.5 text-right font-mono">Total</th>
                        <th className="px-3 py-2.5 text-right font-mono">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {enrolments
                        .filter((e) => {
                          const s = studentByUid.get(e.studentUserId);
                          const q = gbSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            e.studentId.toLowerCase().includes(q) ||
                            `${s?.firstName || ''} ${s?.lastName || ''}`.toLowerCase().includes(q)
                          );
                        })
                        .map((enrol) => {
                          const stu = studentByUid.get(enrol.studentUserId);
                          const isWithdrawn = enrol.status === 'withdrawn';
                          // Live preview total from current cell inputs
                          const syntheticGrade: StudentAssessmentGrade = {
                            id: 'preview',
                            courseId: course.id,
                            assessmentId: selectedAssessment.id,
                            assessmentVersion: selectedAssessment.version,
                            studentUserId: enrol.studentUserId,
                            studentId: enrol.studentId,
                            itemMarks: Object.fromEntries(
                              selectedAssessment.items.map((it) => {
                                const parsed = parseCell(
                                  cellValues[`${enrol.studentUserId}::${it.id}`] ?? '',
                                  it.maxMarks
                                );
                                return [
                                  it.id,
                                  {
                                    itemId: it.id,
                                    status: parsed.status,
                                    earnedMarks: parsed.earnedMarks,
                                  },
                                ];
                              })
                            ),
                            updatedAt: '',
                            updatedBy: '',
                          };
                          const liveTotal = computeStudentAssessmentTotal(
                            selectedAssessment,
                            syntheticGrade,
                            enrol.status
                          );

                          return (
                            <tr
                              key={enrol.id}
                              className={isWithdrawn ? 'opacity-50 bg-slate-50 dark:bg-slate-800/30' : ''}
                            >
                              <td className="px-3 py-2 font-mono">{enrol.studentId}</td>
                              <td className="px-3 py-2 font-medium whitespace-nowrap">
                                {stu ? `${stu.firstName} ${stu.lastName}` : enrol.studentId}
                                {isWithdrawn && (
                                  <span className="ml-1.5 text-[10px] text-rose-600">(Withdrawn)</span>
                                )}
                              </td>
                              {selectedAssessment.items.map((it) => {
                                const key = `${enrol.studentUserId}::${it.id}`;
                                const val = cellValues[key] ?? '';
                                const parsed = parseCell(val, it.maxMarks);
                                return (
                                  <td key={it.id} className="px-2 py-1.5 text-center">
                                    <input
                                      type="text"
                                      disabled={isWithdrawn}
                                      value={val}
                                      onChange={(e) => {
                                        setCellValues((prev) => ({
                                          ...prev,
                                          [key]: e.target.value,
                                        }));
                                        setDirtyGradebook(true);
                                      }}
                                      aria-label={`${enrol.studentId} ${it.numberLabel}`}
                                      className={`w-16 text-center font-mono px-1.5 py-1 rounded border text-xs ${
                                        parsed.invalid
                                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700'
                                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950'
                                      }`}
                                    />
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                                {liveTotal.earnedMarks !== null
                                  ? `${roundDisplay(liveTotal.earnedMarks, 1)}/${liveTotal.maxMarks}`
                                  : liveTotal.status}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-400">
                                {liveTotal.percent !== null
                                  ? `${roundDisplay(liveTotal.percent, 1)}%`
                                  : '—'}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Audit Trail of Grade Imports */}
              {gradeImports.filter((gi) => gi.assessmentId === selectedAssessment.id).length > 0 && (
                <div className="bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1.5">
                  <h4 className="font-semibold text-slate-700 dark:text-slate-300">
                    Grade Import Audit Log
                  </h4>
                  {gradeImports
                    .filter((gi) => gi.assessmentId === selectedAssessment.id)
                    .map((gi) => (
                      <p key={gi.id} className="text-slate-500">
                        • {new Date(gi.importedAt).toLocaleString()} — <strong>{gi.fileName}</strong>{' '}
                        by {gi.importedBy}: {gi.summary}
                      </p>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* SUBVIEW 3: CONFIGURABLE PROJECT RUBRIC GRID */}
          {subView === 'rubric' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-display font-bold text-sm flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-indigo-700" />
                    {activeRubric ? activeRubric.name : 'Project & Practical Assessment Rubric'}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeRubric
                      ? activeRubric.frameworkLabel || activeRubric.calculationMethodology
                      : 'Upload your institutional rubric (PDF/DOCX/XLSX) or attach a rubric to this assessment.'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  Import Institutional Rubric (AI)
                  <input
                    type="file"
                    accept=".pdf,.docx,.xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleRubricFileImport(f);
                    }}
                  />
                </label>
              </div>

              {activeRubric ? (
                <div className="space-y-4">
                  {activeRubric.isIllustrativeDemo && (
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200">
                      <strong>Illustrative Demonstration Grid:</strong> This business plan rubric is
                      a clearly labelled demonstration example—not an official FIBAA or ABET
                      accreditation grid. Group scores remain distinct from individual contribution
                      scores.
                    </div>
                  )}

                  {activeRubric.isGroupProject && distinctGroups.length > 0 && (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold">Select Project Group:</span>
                        <select
                          value={selectedGroupName}
                          onChange={(e) => setSelectedGroupName(e.target.value)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                        >
                          {distinctGroups.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="text-xs font-mono">
                        Group Rubric Total:{' '}
                        <strong>
                          {activeRubric.criteria.reduce(
                            (s, c) => s + (activeEval?.criterionScores[c.id]?.awardedMarks ?? 0),
                            0
                          )}{' '}
                          / {activeRubric.criteria.reduce((s, c) => s + c.maxMarks, 0)}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {activeRubric.criteria.map((crit) => {
                      const currentScore = activeEval?.criterionScores[crit.id];
                      return (
                        <div
                          key={crit.id}
                          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <h5 className="font-semibold text-sm text-slate-900 dark:text-white">
                                {crit.name}
                              </h5>
                              <p className="text-xs text-slate-500">{crit.description}</p>
                            </div>
                            <div className="text-right text-xs font-mono">
                              <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-bold">
                                {crit.cloIds.join(', ')}
                              </span>
                              <span className="ml-2 font-bold">
                                {currentScore?.awardedMarks ?? '—'} / {crit.maxMarks}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                            {crit.levels.map((lvl) => {
                              const selected = currentScore?.selectedLevelId === lvl.id;
                              const midMark = Math.round((lvl.minMarks + lvl.maxMarks) / 2);
                              return (
                                <button
                                  key={lvl.id}
                                  type="button"
                                  onClick={() => void handleSaveRubricScore(crit.id, lvl.id, midMark)}
                                  className={`p-3 rounded-lg border text-left text-xs cursor-pointer transition-colors ${
                                    selected
                                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                                  }`}
                                >
                                  <div className="flex items-center justify-between font-semibold">
                                    <span>{lvl.label}</span>
                                    <span className="font-mono text-[11px]">
                                      {lvl.minMarks}–{lvl.maxMarks}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                                    {lvl.descriptor}
                                  </p>
                                  {selected && (
                                    <div className="mt-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1">
                                      <Check className="w-3 h-3" /> Selected ({currentScore?.awardedMarks}m)
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Separate Individual Contribution Tracking for Group Projects */}
                  {activeRubric.isGroupProject && currentGroupMembers.length > 0 && (
                    <div className="bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                      <h5 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-teal-600" />
                        Distinct Individual Contribution Scores — {selectedGroupName}
                      </h5>
                      <p className="text-slate-500">
                        Group rubric marks are never assumed to demonstrate equal individual
                        attainment. Individual contributions are tracked separately:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                        {currentGroupMembers.map((m) => {
                          const stu = studentByUid.get(m.studentUserId);
                          const indiv = activeEval?.individualContributionMarks?.[m.studentUserId];
                          return (
                            <div
                              key={m.id}
                              className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                            >
                              <span>
                                {stu ? `${stu.firstName} ${stu.lastName}` : m.studentId}
                              </span>
                              <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                                {indiv !== undefined && indiv !== null ? `${indiv}%` : 'Pending'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                  No rubric attached to this assessment yet. Select &ldquo;Final Entrepreneurship
                  Project&rdquo; to inspect the illustrative MGT 440 rubric, or upload your own
                  institutional rubric above.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
