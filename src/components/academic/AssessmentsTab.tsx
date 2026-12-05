import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  ASSESSMENT_TYPE_OPTIONS,
  getInstitutionTerminology,
} from '../../lib/institutionProfile';
import { computeStudentAssessmentTotal, roundDisplay } from '../../lib/outcomeEngine';
import type {
  AlignmentAlert,
  AssessmentItem,
  AssessmentItemOutcomeMapping,
  AssessmentRubric,
  AssessmentType,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  GradeImportAudit,
  GradeRevisionRecord,
  GradeValueStatus,
  MappingMeasurementType,
  RubricCriterion,
  RubricEvaluationRecord,
  RubricPerformanceLevel,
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
  gradeRevisions?: GradeRevisionRecord[];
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

function buildDefaultLevels(maxMarks: number): RubricPerformanceLevel[] {
  const q1 = roundDisplay(maxMarks * 0.4, 1) ?? 4;
  const q2 = roundDisplay(maxMarks * 0.65, 1) ?? 6.5;
  const q3 = roundDisplay(maxMarks * 0.85, 1) ?? 8.5;
  return [
    {
      id: `lvl-1-${Date.now().toString(36)}-a`,
      label: 'Developing',
      minMarks: 0,
      maxMarks: q1,
      descriptor: 'Partial understanding; foundational elements incomplete.',
    },
    {
      id: `lvl-2-${Date.now().toString(36)}-b`,
      label: 'Satisfactory',
      minMarks: Number((q1 + 0.5).toFixed(1)),
      maxMarks: q2,
      descriptor: 'Meets core expectations with minor gaps.',
    },
    {
      id: `lvl-3-${Date.now().toString(36)}-c`,
      label: 'Proficient',
      minMarks: Number((q2 + 0.5).toFixed(1)),
      maxMarks: q3,
      descriptor: 'Strong command of concepts and clear execution.',
    },
    {
      id: `lvl-4-${Date.now().toString(36)}-d`,
      label: 'Excellent',
      minMarks: Number((q3 + 0.5).toFixed(1)),
      maxMarks,
      descriptor: 'Thorough, rigorous, and well-evidenced mastery.',
    },
  ];
}

function normalizeMappingsMeasurementType(
  mappings: AssessmentItemOutcomeMapping[]
): AssessmentItemOutcomeMapping[] {
  const activeCount = mappings.filter((m) => m.approvalStatus !== 'rejected').length;
  if (activeCount > 1) {
    return mappings.map((m) =>
      m.approvalStatus !== 'rejected' ? { ...m, measurementType: 'allocated_estimate' } : m
    );
  }
  if (activeCount === 1) {
    return mappings.map((m) =>
      m.approvalStatus !== 'rejected' ? { ...m, measurementType: 'direct' } : m
    );
  }
  return mappings;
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
  gradeRevisions = [],
  getAuthHeaders,
  onRefresh,
}) => {
  const terms = getInstitutionTerminology(course.institutionType);

  const [selectedAssId, setSelectedAssId] = useState<string>(assessments[0]?.id ?? '');
  const [subView, setSubView] = useState<SubView>('gradebook');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Guard for unsaved gradebook edits before switching assessments or toggling release
  const [pendingUnsavedAction, setPendingUnsavedAction] = useState<
    | { kind: 'switch_assessment'; targetId: string }
    | { kind: 'toggle_release' }
    | null
  >(null);

  // Create new assessment state
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWeek, setNewWeek] = useState(course.currentWeek);
  const [newType, setNewType] = useState<AssessmentType>('test');
  const [newWeight, setNewWeight] = useState<string>('');
  const [newVisibleUpcoming, setNewVisibleUpcoming] = useState(false);

  // Edit selected assessment metadata + delete draft confirmation
  const [showEditMeta, setShowEditMeta] = useState(false);
  const [editMetaName, setEditMetaName] = useState('');
  const [editMetaType, setEditMetaType] = useState<AssessmentType>('test');
  const [editMetaWeek, setEditMetaWeek] = useState<number>(1);
  const [editMetaWeight, setEditMetaWeight] = useState<string>('');
  const [editMetaVisible, setEditMetaVisible] = useState(false);
  const [confirmDeleteAssId, setConfirmDeleteAssId] = useState<string | null>(null);

  // Exercise CRUD editor state
  const [editingExercises, setEditingExercises] = useState(false);
  const [itemsDraft, setItemsDraft] = useState<AssessmentItem[]>([]);

  // Inline multi-CLO split editor for an exercise when remaining marks are 0 or custom split requested
  const [splitEditorItemId, setSplitEditorItemId] = useState<string | null>(null);
  const [splitAllocDraft, setSplitAllocDraft] = useState<Record<string, string>>({});

  // Gradebook local editable draft cells & overall comments
  const [cellValues, setCellValues] = useState<Record<string, string>>({});
  const [commentValues, setCommentValues] = useState<Record<string, string>>({});
  const [dirtyGradebook, setDirtyGradebook] = useState(false);
  const [gbSearch, setGbSearch] = useState('');
  const [showRevisionLog, setShowRevisionLog] = useState(false);

  // Excel grade import preview
  const [gradeImportPreview, setGradeImportPreview] = useState<{
    fileName: string;
    rows: GradePreviewRow[];
    hasOverwriteConflicts: boolean;
    missingEnrolledStudents: Array<{ studentId: string; fullName: string }>;
  } | null>(null);
  const [allowOverwrite, setAllowOverwrite] = useState(false);

  // Rubric grading selection (Group vs Individual) + Manual Rubric Builder
  const [selectedGroupName, setSelectedGroupName] = useState<string>('');
  const [customGroupInput, setCustomGroupInput] = useState<string>('');
  const [customGroups, setCustomGroups] = useState<string[]>([]);
  const [selectedStudentUserId, setSelectedStudentUserId] = useState<string>('');
  const [exactCriterionInputs, setExactCriterionInputs] = useState<Record<string, string>>({});
  const [contribDrafts, setContribDrafts] = useState<Record<string, string>>({});
  const [dirtyContrib, setDirtyContrib] = useState(false);

  // Manual Rubric Builder state
  const [showRubricBuilder, setShowRubricBuilder] = useState(false);
  const [rubricDraft, setRubricDraft] = useState<AssessmentRubric | null>(null);

  // Reset course-scoped UI state when course changes
  useEffect(() => {
    setSelectedAssId(assessments[0]?.id ?? '');
    setShowNewForm(false);
    setNewName('');
    setNewWeek(course.currentWeek);
    setNewWeight('');
    setNewVisibleUpcoming(false);
    setShowEditMeta(false);
    setConfirmDeleteAssId(null);
    setEditingExercises(false);
    setSplitEditorItemId(null);
    setFeedback(null);
    setGradeImportPreview(null);
    setDirtyGradebook(false);
    setPendingUnsavedAction(null);
    setCustomGroups([]);
    setCustomGroupInput('');
    setShowRubricBuilder(false);
    setRubricDraft(null);
  }, [course.id]);

  // Keep selectedAssId valid if assessments list changes (e.g., after deletion), NEVER resetting on normal grade save!
  useEffect(() => {
    if (assessments.length === 0) {
      if (selectedAssId !== '') setSelectedAssId('');
      return;
    }
    if (!selectedAssId || !assessments.some((a) => a.id === selectedAssId)) {
      setSelectedAssId(assessments[0].id);
    }
  }, [assessments, selectedAssId]);

  const selectedAssessment =
    assessments.find((a) => a.id === selectedAssId) ?? assessments[0] ?? null;
  const studentByUid = useMemo(() => new Map(students.map((s) => [s.userId, s])), [students]);
  const activeEnrolments = useMemo(
    () => enrolments.filter((e) => e.status === 'active'),
    [enrolments]
  );

  // Sync edit metadata form & exercise drafts when selectedAssessment changes
  useEffect(() => {
    if (!selectedAssessment) return;
    setEditMetaName(selectedAssessment.name);
    setEditMetaType(selectedAssessment.type);
    setEditMetaWeek(selectedAssessment.academicWeek);
    setEditMetaWeight(
      selectedAssessment.courseWeightPercent !== null
        ? String(selectedAssessment.courseWeightPercent)
        : ''
    );
    setEditMetaVisible(Boolean(selectedAssessment.isScheduledVisibleToStudents));
    setShowEditMeta(false);
    setConfirmDeleteAssId(null);
    setEditingExercises(false);
    setItemsDraft(selectedAssessment.items);
    setSplitEditorItemId(null);
    setShowRubricBuilder(false);
    if (selectedAssessment.type === 'project' && selectedAssessment.rubricId) {
      setSubView('rubric');
    }
  }, [selectedAssessment?.id]);

  // Keep itemsDraft synced on refresh when not actively editing exercises
  useEffect(() => {
    if (selectedAssessment && !editingExercises) {
      setItemsDraft(selectedAssessment.items);
    }
  }, [selectedAssessment, editingExercises]);

  // Sync gradebook local cell values & overall comments whenever selected assessment or grades change
  useEffect(() => {
    if (!selectedAssessment) return;
    const nextCells: Record<string, string> = {};
    const nextComments: Record<string, string> = {};
    for (const enrol of enrolments) {
      const g = grades.find(
        (x) => x.assessmentId === selectedAssessment.id && x.studentUserId === enrol.studentUserId
      );
      nextComments[enrol.studentUserId] = g?.overallComment ?? '';
      for (const item of selectedAssessment.items) {
        const m = g?.itemMarks[item.id];
        const key = `${enrol.studentUserId}::${item.id}`;
        if (!m || m.status === 'not_graded') nextCells[key] = '';
        else if (m.status === 'absent') nextCells[key] = 'ABS';
        else if (m.status === 'exempt') nextCells[key] = 'EX';
        else if (m.status === 'zero') nextCells[key] = '0';
        else nextCells[key] = m.earnedMarks !== null ? String(m.earnedMarks) : '';
      }
    }
    setCellValues(nextCells);
    setCommentValues(nextComments);
    setDirtyGradebook(false);
  }, [selectedAssessment?.id, selectedAssessment?.items, grades, enrolments]);

  // Rubric derived data (NO hardcoded 'Team Cedar')
  const activeRubric = selectedAssessment
    ? rubrics.find(
        (r) => r.id === selectedAssessment.rubricId || r.assessmentId === selectedAssessment.id
      )
    : undefined;

  const distinctGroups = useMemo(() => {
    const rosterGroups = activeEnrolments
      .map((e) => e.groupName?.trim())
      .filter((g): g is string => Boolean(g));
    const evalGroups = rubricEvaluations
      .filter((ev) => ev.courseId === course.id && ev.assessmentId === selectedAssessment?.id && ev.groupName)
      .map((ev) => String(ev.groupName).trim())
      .filter(Boolean);
    return Array.from(new Set([...rosterGroups, ...evalGroups, ...customGroups]));
  }, [activeEnrolments, rubricEvaluations, course.id, selectedAssessment?.id, customGroups]);

  useEffect(() => {
    if (distinctGroups.length > 0) {
      if (!selectedGroupName || !distinctGroups.includes(selectedGroupName)) {
        setSelectedGroupName(distinctGroups[0]);
      }
    } else if (selectedGroupName) {
      setSelectedGroupName('');
    }
  }, [distinctGroups, selectedGroupName]);

  useEffect(() => {
    if (activeEnrolments.length > 0) {
      if (
        !selectedStudentUserId ||
        !activeEnrolments.some((e) => e.studentUserId === selectedStudentUserId)
      ) {
        setSelectedStudentUserId(activeEnrolments[0].studentUserId);
      }
    } else if (selectedStudentUserId) {
      setSelectedStudentUserId('');
    }
  }, [activeEnrolments, selectedStudentUserId]);

  const currentGroupMembers = useMemo(
    () =>
      selectedGroupName
        ? activeEnrolments.filter((e) => (e.groupName || '').trim() === selectedGroupName)
        : [],
    [activeEnrolments, selectedGroupName]
  );

  const activeEval = useMemo(() => {
    if (!activeRubric) return undefined;
    if (activeRubric.isGroupProject) {
      if (!selectedGroupName) return undefined;
      return rubricEvaluations.find(
        (ev) =>
          ev.rubricId === activeRubric.id &&
          ev.targetType === 'group' &&
          ev.groupName === selectedGroupName
      );
    }
    if (!selectedStudentUserId) return undefined;
    return rubricEvaluations.find(
      (ev) =>
        ev.rubricId === activeRubric.id &&
        ev.targetType === 'individual' &&
        ev.studentUserId === selectedStudentUserId
    );
  }, [activeRubric, rubricEvaluations, selectedGroupName, selectedStudentUserId]);

  // Sync exact criterion numeric inputs & individual contribution drafts with activeEval
  useEffect(() => {
    if (!activeRubric) return;
    const nextCritInputs: Record<string, string> = {};
    for (const c of activeRubric.criteria) {
      const m = activeEval?.criterionScores[c.id]?.awardedMarks;
      nextCritInputs[c.id] = m !== null && m !== undefined ? String(m) : '';
    }
    setExactCriterionInputs(nextCritInputs);

    const nextContribs: Record<string, string> = {};
    for (const m of currentGroupMembers) {
      const val = activeEval?.individualContributionMarks?.[m.studentUserId];
      nextContribs[m.studentUserId] = val !== null && val !== undefined ? String(val) : '';
    }
    setContribDrafts(nextContribs);
    setDirtyContrib(false);
  }, [activeRubric, activeEval, currentGroupMembers]);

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

  const handleSaveGrades = async (): Promise<boolean> => {
    if (!selectedAssessment) return false;
    setFeedback(null);
    const updates: Array<{
      studentUserId: string;
      itemMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }>;
      overallComment?: string;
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
            text: `Invalid mark "${raw}" for Student ${enrol.studentId} on ${item.numberLabel} (max ${
              item.maxMarks ?? 'unset'
            }).`,
          });
          return false;
        }
        itemMarks[item.id] = { status: parsed.status, earnedMarks: parsed.earnedMarks };
      }
      updates.push({
        studentUserId: enrol.studentUserId,
        itemMarks,
        overallComment: (commentValues[enrol.studentUserId] ?? '').trim(),
      });
    }

    const preservedId = selectedAssessment.id;
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${preservedId}/grades`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates, reason: 'Manual spreadsheet gradebook update' }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save grades.');
      setDirtyGradebook(false);
      setSelectedAssId(preservedId);
      setFeedback({
        tone: 'ok',
        text: `Saved grades for "${selectedAssessment.name}" (${data.revisionsLogged ?? 0} mark changes logged). Outcome analytics recalculated automatically.`,
      });
      await onRefresh();
      setSelectedAssId(preservedId);
      return true;
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const executeToggleRelease = async () => {
    if (!selectedAssessment) return;
    setBusy(true);
    setFeedback(null);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update assessment release status.');
      setFeedback({
        tone: 'ok',
        text:
          nextStatus === 'published'
            ? 'Grades published! Enrolled students can now see their own marks and learning progression.'
            : 'Returned to private Draft mode. Students can no longer view marks from this assessment.',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Release status change failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSelectAssessment = (targetId: string) => {
    if (targetId === selectedAssessment?.id) return;
    if (dirtyGradebook) {
      setPendingUnsavedAction({ kind: 'switch_assessment', targetId });
      return;
    }
    setFeedback(null);
    setSelectedAssId(targetId);
  };

  const handleRequestToggleRelease = () => {
    if (!selectedAssessment) return;
    if (dirtyGradebook) {
      setPendingUnsavedAction({ kind: 'toggle_release' });
      return;
    }
    void executeToggleRelease();
  };

  const handleDownloadGradeTemplate = async () => {
    if (!selectedAssessment) return;
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${selectedAssessment.id}/template.xlsx`,
        { headers }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not download grade template.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ConceptLens_${course.courseCode.replace(/\s+/g, '_')}_${selectedAssessment.id}_Template.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to download Excel grade template.',
      });
    }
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
    setFeedback(null);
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
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const isRubricCentric = newType === 'project' || newType === 'presentation' || newType === 'oral';
      const res = await fetch(`/api/academic/courses/${course.id}/assessments`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          type: newType,
          academicWeek: newWeek,
          courseWeightPercent: newWeight.trim() !== '' ? Number(newWeight) : null,
          isScheduledVisibleToStudents: newVisibleUpcoming,
          items: isRubricCentric
            ? []
            : [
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
      if (!res.ok || !data.assessment) {
        throw new Error(data.error || 'Could not create assessment.');
      }
      setShowNewForm(false);
      setNewName('');
      setNewWeight('');
      setNewVisibleUpcoming(false);
      setSelectedAssId(data.assessment.id);
      setSubView(isRubricCentric ? 'rubric' : 'alignment');
      setFeedback({ tone: 'ok', text: `Created draft assessment "${data.assessment.name}".` });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not create assessment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAssessmentMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssessment || !editMetaName.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/assessments`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...selectedAssessment,
          name: editMetaName.trim(),
          type: editMetaType,
          academicWeek: Math.max(1, Number(editMetaWeek) || 1),
          courseWeightPercent: editMetaWeight.trim() !== '' ? Number(editMetaWeight) : null,
          isScheduledVisibleToStudents: editMetaVisible,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update assessment details.');
      setShowEditMeta(false);
      setFeedback({ tone: 'ok', text: 'Updated assessment settings.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to update assessment settings.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAssessment = async (assessmentId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/assessments/${encodeURIComponent(assessmentId)}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not delete draft assessment.');
      }
      const fallbackNext = assessments.find((a) => a.id !== assessmentId)?.id ?? '';
      setConfirmDeleteAssId(null);
      setSelectedAssId(fallbackNext);
      setFeedback({ tone: 'ok', text: 'Deleted draft assessment.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete draft assessment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const persistUpdatedItems = async (nextItems: AssessmentItem[], successMsg?: string) => {
    if (!selectedAssessment) return;
    const allHaveNumericMax =
      nextItems.length > 0 &&
      nextItems.every((it) => typeof it.maxMarks === 'number' && Number.isFinite(it.maxMarks));
    const computedMax = allHaveNumericMax
      ? nextItems.reduce((sum, it) => sum + (it.maxMarks ?? 0), 0)
      : nextItems.length === 0
        ? selectedAssessment.maxMarks
        : null;

    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/assessments`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...selectedAssessment,
          items: nextItems,
          maxMarks: computedMax,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save exercises.');
      if (successMsg) setFeedback({ tone: 'ok', text: successMsg });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update exercises.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExerciseEditor = async () => {
    for (const it of itemsDraft) {
      if (!it.numberLabel.trim()) {
        setFeedback({ tone: 'err', text: 'Every exercise must have a number label (e.g., Exercise 1).' });
        return;
      }
      if (it.maxMarks !== null && (!Number.isFinite(it.maxMarks) || it.maxMarks <= 0)) {
        setFeedback({
          tone: 'err',
          text: `Max marks on ${it.numberLabel} must be greater than 0.`,
        });
        return;
      }
      if (it.maxMarks !== null) {
        const allocated = it.outcomeMappings
          .filter((m) => m.approvalStatus === 'professor_approved')
          .reduce((s, m) => s + m.allocatedMaxMarks, 0);
        if (allocated > it.maxMarks + 0.001) {
          setFeedback({
            tone: 'err',
            text: `${it.numberLabel} has ${allocated}m allocated across ${terms.outcomeCodePrefix}s, which exceeds its new max marks (${it.maxMarks}). Adjust allocations or max marks.`,
          });
          return;
        }
      }
    }
    await persistUpdatedItems(
      itemsDraft.map((it) => ({
        ...it,
        numberLabel: it.numberLabel.trim(),
        title: it.title.trim() || it.numberLabel.trim(),
        description: it.description.trim(),
      })),
      'Saved exercise list and maximum marks.'
    );
    setEditingExercises(false);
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
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok) {
        throw new Error(saveData.error || 'Could not save analyzed examination structure.');
      }
      setSubView('alignment');
      setFeedback({
        tone: 'ok',
        text: `Analyzed "${data.fileName}" (${data.items.length} exercises extracted, ${data.alignmentAlerts.length} coverage alerts). Review max marks and approve ${terms.outcomeCodePrefix} mappings below.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Analysis failed.' });
    } finally {
      setBusy(false);
    }
  };

  const openSplitEditorForItem = (item: AssessmentItem, extraCloId?: string) => {
    if (item.maxMarks === null || item.maxMarks <= 0) {
      setFeedback({
        tone: 'err',
        text: `Set Max Marks for ${item.numberLabel} first (click "Edit Exercises" above) before allocating marks across outcomes.`,
      });
      return;
    }
    const activeMappings = item.outcomeMappings.filter((m) => m.approvalStatus !== 'rejected');
    const draft: Record<string, string> = {};
    if (extraCloId && !activeMappings.some((m) => m.cloId === extraCloId)) {
      const count = activeMappings.length + 1;
      const evenShare = Number((item.maxMarks / count).toFixed(2));
      let running = 0;
      activeMappings.forEach((m, idx) => {
        const v = idx === 0 ? evenShare : evenShare;
        running += v;
        draft[m.cloId] = String(v);
      });
      draft[extraCloId] = String(Math.max(0.25, Number((item.maxMarks - running).toFixed(2))));
    } else {
      for (const m of activeMappings) {
        draft[m.cloId] = String(m.allocatedMaxMarks);
      }
    }
    setSplitEditorItemId(item.id);
    setSplitAllocDraft(draft);
  };

  const handleSaveSplitEditor = async (item: AssessmentItem) => {
    if (item.maxMarks === null || item.maxMarks <= 0) return;
    const entries = Object.entries(splitAllocDraft).filter(([, raw]) => raw.trim() !== '' && Number(raw) > 0);
    let total = 0;
    for (const [cloId, raw] of entries) {
      const val = Number(raw);
      if (!Number.isFinite(val) || val <= 0) {
        setFeedback({ tone: 'err', text: `Enter a positive mark allocation for ${cloId}.` });
        return;
      }
      total += val;
    }
    if (total > item.maxMarks + 0.001) {
      setFeedback({
        tone: 'err',
        text: `Allocated marks (${roundDisplay(total, 2)}) cannot exceed ${item.numberLabel} max marks (${item.maxMarks}).`,
      });
      return;
    }

    const isMulti = entries.length > 1;
    const now = new Date().toISOString();
    const nextMappings: AssessmentItemOutcomeMapping[] = entries.map(([cloId, raw]) => {
      const prev = item.outcomeMappings.find((m) => m.cloId === cloId);
      return {
        id: prev?.id || `map-prof-${Date.now()}-${cloId}`,
        cloId,
        allocatedMaxMarks: Number(Number(raw).toFixed(2)),
        measurementType: isMulti ? 'allocated_estimate' : (prev?.measurementType ?? 'direct'),
        approvalStatus: 'professor_approved',
        rationale:
          prev?.rationale ||
          (isMulti
            ? `Multi-outcome mark split approved in Exercise × ${terms.outcomeCodePrefix} matrix.`
            : `Approved in Exercise × ${terms.outcomeCodePrefix} matrix.`),
        approvedAt: now,
      };
    });

    const nextItems = (selectedAssessment?.items ?? []).map((it) =>
      it.id === item.id ? { ...it, outcomeMappings: nextMappings } : it
    );
    setSplitEditorItemId(null);
    await persistUpdatedItems(
      nextItems,
      `Saved ${entries.length > 1 ? 'multi-outcome mark split' : 'outcome allocation'} on ${item.numberLabel}.`
    );
  };

  const approveOrToggleItemClo = async (item: AssessmentItem, cloId: string) => {
    if (!selectedAssessment) return;
    if (item.maxMarks === null || item.maxMarks <= 0) {
      setFeedback({
        tone: 'err',
        text: `${item.numberLabel} has missing Max Marks. Click "Edit Exercises" above to confirm Max Marks first.`,
      });
      return;
    }

    const existing = item.outcomeMappings.find((m) => m.cloId === cloId);
    let nextMappings = [...item.outcomeMappings];

    if (existing && existing.approvalStatus === 'professor_approved') {
      nextMappings = nextMappings.filter((m) => m.cloId !== cloId);
    } else if (existing) {
      // Check sum when approving an AI suggestion
      const otherApprovedSum = nextMappings
        .filter((m) => m.cloId !== cloId && m.approvalStatus === 'professor_approved')
        .reduce((s, m) => s + m.allocatedMaxMarks, 0);
      if (otherApprovedSum + existing.allocatedMaxMarks > item.maxMarks + 0.001) {
        openSplitEditorForItem(item, cloId);
        return;
      }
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
      const remaining = Number(Math.max(0, item.maxMarks - currentAllocated).toFixed(2));
      if (remaining <= 0) {
        // Open inline multi-CLO mark split editor so professor can split marks cleanly across multiple CLOs!
        openSplitEditorForItem(item, cloId);
        return;
      }
      nextMappings.push({
        id: `map-prof-${Date.now()}-${cloId}`,
        cloId,
        allocatedMaxMarks: remaining,
        measurementType: nextMappings.length === 0 ? 'direct' : 'allocated_estimate',
        approvalStatus: 'professor_approved',
        rationale: `Approved by ${terms.educatorSingular.toLowerCase()} in Exercise × ${terms.outcomeCodePrefix} matrix.`,
        approvedAt: new Date().toISOString(),
      });
    }

    nextMappings = normalizeMappingsMeasurementType(nextMappings);
    const nextItems = selectedAssessment.items.map((it) =>
      it.id === item.id ? { ...it, outcomeMappings: nextMappings } : it
    );
    await persistUpdatedItems(nextItems);
  };

  const handleUpdateInlineAllocatedMarks = async (
    item: AssessmentItem,
    cloId: string,
    newMarks: number
  ) => {
    if (!selectedAssessment || item.maxMarks === null) return;
    if (!Number.isFinite(newMarks) || newMarks <= 0) {
      setFeedback({ tone: 'err', text: 'Allocated marks must be greater than 0.' });
      return;
    }
    const othersSum = item.outcomeMappings
      .filter((m) => m.cloId !== cloId && m.approvalStatus !== 'rejected')
      .reduce((s, m) => s + m.allocatedMaxMarks, 0);
    if (othersSum + newMarks > item.maxMarks + 0.001) {
      setFeedback({
        tone: 'err',
        text: `Total allocated marks (${roundDisplay(othersSum + newMarks, 2)}) cannot exceed ${item.numberLabel} max marks (${item.maxMarks}).`,
      });
      return;
    }
    const nextMappings = normalizeMappingsMeasurementType(
      item.outcomeMappings.map((m) =>
        m.cloId === cloId
          ? {
              ...m,
              allocatedMaxMarks: Number(newMarks.toFixed(2)),
              approvalStatus: 'professor_approved' as const,
              approvedAt: new Date().toISOString(),
            }
          : m
      )
    );
    const nextItems = selectedAssessment.items.map((it) =>
      it.id === item.id ? { ...it, outcomeMappings: nextMappings } : it
    );
    await persistUpdatedItems(nextItems);
  };

  const handleToggleMeasurementType = async (item: AssessmentItem, cloId: string) => {
    if (!selectedAssessment) return;
    const activeCount = item.outcomeMappings.filter((m) => m.approvalStatus !== 'rejected').length;
    if (activeCount > 1) {
      setFeedback({
        tone: 'ok',
        text: `Multi-${terms.outcomeCodePrefix} exercises without separate sub-scores are always marked as Estimated Split to keep attainment transparent.`,
      });
      return;
    }
    const nextMappings = item.outcomeMappings.map((m) =>
      m.cloId === cloId
        ? {
            ...m,
            measurementType: (m.measurementType === 'direct'
              ? 'allocated_estimate'
              : 'direct') as MappingMeasurementType,
          }
        : m
    );
    const nextItems = selectedAssessment.items.map((it) =>
      it.id === item.id ? { ...it, outcomeMappings: nextMappings } : it
    );
    await persistUpdatedItems(nextItems);
  };

  const updateAlertStatus = async (alertId: string, status: AlignmentAlert['status']) => {
    if (!selectedAssessment) return;
    setBusy(true);
    setFeedback(null);
    try {
      const nextAlerts = selectedAssessment.alignmentAlerts.map((a) =>
        a.id === alertId ? { ...a, status } : a
      );
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/assessments`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...selectedAssessment, alignmentAlerts: nextAlerts }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update alert status.');
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to update alert status.',
      });
    } finally {
      setBusy(false);
    }
  };

  // --- Rubric Builder & Scoring Handlers ---
  const openManualRubricEditor = () => {
    if (!selectedAssessment) return;
    if (activeRubric) {
      setRubricDraft(JSON.parse(JSON.stringify(activeRubric)) as AssessmentRubric);
    } else {
      const firstCloId = course.clos[0]?.id ? [course.clos[0].id] : [];
      const now = new Date().toISOString();
      setRubricDraft({
        id: `rub-${course.id}-${selectedAssessment.id}-${Date.now().toString(36)}`,
        courseId: course.id,
        assessmentId: selectedAssessment.id,
        name: `${selectedAssessment.name} Rubric`,
        version: 1,
        scoringMode: 'numeric',
        isGroupProject: selectedAssessment.type === 'project',
        supportsIndividualContribution: selectedAssessment.type === 'project',
        isIllustrativeDemo: false,
        approvalStatus: 'approved',
        calculationMethodology: 'Sum of criterion awarded marks against criterion maximums.',
        criteria: [
          {
            id: `crit-${Date.now().toString(36)}-1`,
            name: 'Criterion 1',
            description: 'Core conceptual & analytical quality',
            maxMarks: 25,
            weightPercent: null,
            cloIds: firstCloId,
            programmeOutcomeIds: [],
            levels: buildDefaultLevels(25),
          },
        ],
        createdAt: now,
        updatedAt: now,
      });
    }
    setShowRubricBuilder(true);
  };

  const handleSaveManualRubric = async () => {
    if (!selectedAssessment || !rubricDraft) return;
    if (!rubricDraft.name.trim()) {
      setFeedback({ tone: 'err', text: 'Enter a rubric name.' });
      return;
    }
    if (rubricDraft.criteria.length === 0) {
      setFeedback({ tone: 'err', text: 'Add at least one rubric criterion.' });
      return;
    }
    for (const c of rubricDraft.criteria) {
      if (!c.name.trim() || !(c.maxMarks > 0)) {
        setFeedback({
          tone: 'err',
          text: 'Every criterion must have a name and max marks greater than 0.',
        });
        return;
      }
    }

    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/rubrics`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...rubricDraft,
          name: rubricDraft.name.trim(),
          updatedAt: new Date().toISOString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save rubric.');
      setShowRubricBuilder(false);
      setFeedback({
        tone: 'ok',
        text: `Saved rubric "${rubricDraft.name.trim()}" (${rubricDraft.approvalStatus}).`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to save rubric.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveRubricStatus = async (nextStatus: 'draft' | 'approved') => {
    if (!activeRubric) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/rubrics`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...activeRubric, approvalStatus: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update rubric approval status.');
      setFeedback({
        tone: 'ok',
        text:
          nextStatus === 'approved'
            ? `Rubric "${activeRubric.name}" approved for scoring.`
            : `Rubric "${activeRubric.name}" set to draft.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Rubric status update failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const buildBaseEvaluation = (): RubricEvaluationRecord | null => {
    if (!activeRubric || !selectedAssessment) return null;
    if (activeEval) return activeEval;
    if (activeRubric.isGroupProject) {
      if (!selectedGroupName.trim()) return null;
      const slug = selectedGroupName.trim().toLowerCase().replace(/[^a-z0-9]/g, '-');
      return {
        id: `rub-eval-${course.id}-${selectedAssessment.id}-grp-${slug}`,
        rubricId: activeRubric.id,
        assessmentId: selectedAssessment.id,
        courseId: course.id,
        targetType: 'group',
        groupName: selectedGroupName.trim(),
        studentUserId: null,
        groupMemberUserIds: currentGroupMembers.map((m) => m.studentUserId),
        individualContributionMarks: {},
        criterionScores: {},
        evaluatedBy: course.ownerName,
        updatedAt: new Date().toISOString(),
      };
    }
    if (!selectedStudentUserId) return null;
    return {
      id: `rub-eval-${course.id}-${selectedAssessment.id}-stu-${selectedStudentUserId}`,
      rubricId: activeRubric.id,
      assessmentId: selectedAssessment.id,
      courseId: course.id,
      targetType: 'individual',
      studentUserId: selectedStudentUserId,
      groupName: null,
      criterionScores: {},
      evaluatedBy: course.ownerName,
      updatedAt: new Date().toISOString(),
    };
  };

  const handleSaveRubricScore = async (
    criterion: RubricCriterion,
    levelId: string | null,
    awardedMarks: number
  ) => {
    if (!activeRubric || !selectedAssessment) return;
    if (!Number.isFinite(awardedMarks) || awardedMarks < 0 || awardedMarks > criterion.maxMarks) {
      setFeedback({
        tone: 'err',
        text: `Marks for "${criterion.name}" must be between 0 and ${criterion.maxMarks}.`,
      });
      return;
    }
    const base = buildBaseEvaluation();
    if (!base) {
      setFeedback({
        tone: 'err',
        text: activeRubric.isGroupProject
          ? 'Select or create a project group before entering rubric scores.'
          : 'Select an enrolled student before entering rubric scores.',
      });
      return;
    }

    const matchedLevel =
      levelId ??
      criterion.levels.find((l) => awardedMarks >= l.minMarks && awardedMarks <= l.maxMarks)?.id ??
      null;

    const nextEval: RubricEvaluationRecord = {
      ...base,
      groupMemberUserIds: activeRubric.isGroupProject
        ? currentGroupMembers.map((m) => m.studentUserId)
        : undefined,
      criterionScores: {
        ...base.criterionScores,
        [criterion.id]: {
          ...(base.criterionScores[criterion.id] ?? { criterionId: criterion.id }),
          selectedLevelId: matchedLevel,
          awardedMarks: Number(awardedMarks.toFixed(2)),
        },
      },
      updatedAt: new Date().toISOString(),
    };

    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/rubrics/evaluations`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(nextEval),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save rubric score.');
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to save rubric score.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveContributions = async () => {
    const base = buildBaseEvaluation();
    if (!base || !activeRubric?.isGroupProject) return;
    const nextContrib: Record<string, number | null> = {
      ...(base.individualContributionMarks ?? {}),
    };
    for (const m of currentGroupMembers) {
      const raw = (contribDrafts[m.studentUserId] ?? '').trim();
      if (raw === '') {
        nextContrib[m.studentUserId] = null;
      } else {
        const val = Number(raw);
        if (!Number.isFinite(val) || val < 0 || val > 200) {
          setFeedback({
            tone: 'err',
            text: 'Individual contribution % / adjustment must be between 0 and 200.',
          });
          return;
        }
        nextContrib[m.studentUserId] = Number(val.toFixed(1));
      }
    }

    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/rubrics/evaluations`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...base,
          groupMemberUserIds: currentGroupMembers.map((m) => m.studentUserId),
          individualContributionMarks: nextContrib,
          updatedAt: new Date().toISOString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save individual contributions.');
      setDirtyContrib(false);
      setFeedback({
        tone: 'ok',
        text: `Saved individual contribution scores for ${selectedGroupName}.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to save individual contributions.',
      });
    } finally {
      setBusy(false);
    }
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
      const saveRes = await fetch(`/api/academic/courses/${course.id}/rubrics`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data.rubric,
          approvalStatus: data.rubric.approvalStatus || 'draft',
        }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok) throw new Error(saveData.error || 'Could not persist extracted rubric.');
      setSubView('rubric');
      setFeedback({
        tone: 'ok',
        text: `Imported rubric "${data.rubric.name}" from ${file.name}. Review criteria and click "Approve Rubric" when ready.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Rubric import failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredAssessmentRevisions = useMemo(
    () =>
      selectedAssessment
        ? gradeRevisions.filter((r) => r.assessmentId === selectedAssessment.id)
        : [],
    [gradeRevisions, selectedAssessment]
  );

  const renderTotalCell = (liveTotal: ReturnType<typeof computeStudentAssessmentTotal>) => {
    if (liveTotal.earnedMarks !== null) {
      return (
        <span>
          {roundDisplay(liveTotal.earnedMarks, 1)}/{liveTotal.maxMarks}
        </span>
      );
    }
    switch (liveTotal.status) {
      case 'absent':
        return (
          <span className="inline-block rounded bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 font-sans text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            Absent
          </span>
        );
      case 'exempt':
        return (
          <span className="inline-block rounded bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 font-sans text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
            Exempt
          </span>
        );
      case 'withdrawn':
        return (
          <span className="inline-block rounded bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 font-sans text-[11px] font-semibold text-rose-700 dark:text-rose-300">
            Withdrawn
          </span>
        );
      case 'not_graded':
      default:
        return (
          <span
            title="Not graded yet"
            className="inline-block rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400"
          >
            — Not graded
          </span>
        );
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
                onClick={() => handleRequestSelectAssessment(a.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors border ${
                  selectedAssessment?.id === a.id
                    ? 'bg-[#1E1B4B] text-white border-[#1E1B4B] dark:bg-indigo-600 dark:border-indigo-500'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-300'
                }`}
              >
                <span>{a.name}</span>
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
            New Assessment
          </button>
        </div>

        {showNewForm && (
          <form
            onSubmit={handleCreateAssessment}
            className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Midterm Exam, Quiz 2, Homework 3, or Oral Assessment"
                className="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as AssessmentType)}
                className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {ASSESSMENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={course.totalWeeks}
                value={newWeek}
                onChange={(e) => setNewWeek(Number(e.target.value) || 1)}
                className="sm:col-span-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                placeholder="Wk"
                title="Academic Week"
              />
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
                className="sm:col-span-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                placeholder="Wt %"
                title="Course Weight % (optional)"
              />
              <button
                type="submit"
                disabled={busy}
                className="sm:col-span-2 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
              >
                Create
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newVisibleUpcoming}
                onChange={(e) => setNewVisibleUpcoming(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Show on student upcoming schedule before grades are published</span>
            </label>
          </form>
        )}
      </div>

      {/* Unsaved Gradebook Edits Guard */}
      {pendingUnsavedAction && (
        <div
          role="alert"
          className="rounded-xl border-2 border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-100"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Unsaved gradebook edits:</strong> Save your current mark changes first, or discard them to continue.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const action = pendingUnsavedAction;
                const savedOk = await handleSaveGrades();
                if (!savedOk) return;
                setPendingUnsavedAction(null);
                if (action.kind === 'switch_assessment') {
                  setSelectedAssId(action.targetId);
                } else {
                  await executeToggleRelease();
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
            >
              Save &amp; Continue
            </button>
            <button
              type="button"
              onClick={() => {
                const action = pendingUnsavedAction;
                setDirtyGradebook(false);
                setPendingUnsavedAction(null);
                if (action.kind === 'switch_assessment') {
                  setSelectedAssId(action.targetId);
                } else {
                  void executeToggleRelease();
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
            >
              Discard Unsaved Changes
            </button>
            <button
              type="button"
              onClick={() => setPendingUnsavedAction(null)}
              className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 font-medium cursor-pointer"
            >
              Stay Here
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === 'err' ? 'alert' : 'status'}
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
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    {selectedAssessment.name}
                  </h3>
                  <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {ASSESSMENT_TYPE_OPTIONS.find((o) => o.value === selectedAssessment.type)?.label ||
                      selectedAssessment.type}
                  </span>
                  {selectedAssessment.isScheduledVisibleToStudents && (
                    <span className="rounded bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                      Visible on Student Schedule
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Week {selectedAssessment.academicWeek} • Max Marks:{' '}
                  {selectedAssessment.maxMarks ??
                    (activeRubric && activeRubric.criteria.length > 0
                      ? `${activeRubric.criteria.reduce((s, c) => s + (c.maxMarks || 0), 0)} (Rubric)`
                      : 'Pending educator entry')}{' '}
                  • Weight:{' '}
                  {selectedAssessment.courseWeightPercent !== null
                    ? `${selectedAssessment.courseWeightPercent}%`
                    : 'Combined / Unstated'}
                  {selectedAssessment.demoLabel ? ` • ${selectedAssessment.demoLabel}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditMeta((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit Details
                </button>

                {selectedAssessment.releaseStatus === 'draft' &&
                  (confirmDeleteAssId === selectedAssessment.id ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 text-xs">
                      <span className="font-semibold text-rose-800 dark:text-rose-200">
                        Delete draft?
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteAssessment(selectedAssessment.id)}
                        className="rounded bg-rose-600 px-2 py-0.5 text-white font-semibold hover:bg-rose-700 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAssId(null)}
                        className="px-1.5 py-0.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteAssId(selectedAssessment.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Draft
                    </button>
                  ))}

                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
                  {(
                    [
                      { id: 'alignment', label: 'Exercises & Alignment' },
                      { id: 'gradebook', label: 'Exercise Gradebook' },
                      { id: 'rubric', label: 'Rubric' },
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
                  onClick={handleRequestToggleRelease}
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

            {showEditMeta && (
              <form
                onSubmit={handleSaveAssessmentMeta}
                className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    required
                    value={editMetaName}
                    onChange={(e) => setEditMetaName(e.target.value)}
                    placeholder="Assessment name"
                    className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <select
                    value={editMetaType}
                    onChange={(e) => setEditMetaType(e.target.value as AssessmentType)}
                    className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {ASSESSMENT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={course.totalWeeks}
                    value={editMetaWeek}
                    onChange={(e) => setEditMetaWeek(Number(e.target.value) || 1)}
                    className="sm:col-span-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    title="Academic Week"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={editMetaWeight}
                    onChange={(e) => setEditMetaWeight(e.target.value)}
                    placeholder="Weight %"
                    className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <div className="sm:col-span-2 flex items-center gap-1.5">
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEditMeta(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editMetaVisible}
                    onChange={(e) => setEditMetaVisible(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Show on student upcoming schedule before grades are published</span>
                </label>
              </form>
            )}
          </div>

          {/* SUBVIEW 1: AI EXAMINATION ALIGNMENT, MANUAL EXERCISE CRUD & EXERCISE × CLO MATRIX */}
          {subView === 'alignment' && (
            <div className="space-y-5">
              {/* Upload Paper Exam for AI Alignment */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#1E1B4B] dark:text-white">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Examination Alignment Assistant ({terms.educatorSingular}-Authored Assessments)
                  </div>
                  <p className="text-xs text-slate-500">
                    Upload your authored PDF, DOCX, or TXT assessment. Gemini extracts exercises &amp;
                    suggests {terms.outcomeCodePrefix} mappings without inventing missing marks or modifying your questions.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold shrink-0 cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2">
                  <Upload className="w-3.5 h-3.5" />
                  {busy ? 'Analyzing Exam...' : 'Upload Exam (PDF/DOCX)'}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    disabled={busy}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAnalyzeExamFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {/* Coverage Alerts */}
              {selectedAssessment.alignmentAlerts.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="font-display font-bold text-sm flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Assessment Coverage &amp; Reassessment Alerts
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
                            disabled={busy}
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

              {/* Manual Exercise / Question Editor */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display font-bold text-sm">
                      Exercises &amp; Questions ({selectedAssessment.items.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Add, edit, or delete exercises and set maximum marks (including resolving any &ldquo;Missing&rdquo; marks from AI extraction).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextList = [
                          ...(editingExercises ? itemsDraft : selectedAssessment.items),
                          {
                            id: `ex-${Date.now()}-${selectedAssessment.items.length + 1}`,
                            numberLabel: `Exercise ${(editingExercises ? itemsDraft : selectedAssessment.items).length + 1}`,
                            title: `Question ${(editingExercises ? itemsDraft : selectedAssessment.items).length + 1}`,
                            description: '',
                            maxMarks: 10,
                            chapterIds: [],
                            outcomeMappings: [],
                          },
                        ];
                        setItemsDraft(nextList);
                        setEditingExercises(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-950 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Exercise / Question
                    </button>
                    {!editingExercises ? (
                      selectedAssessment.items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setItemsDraft(selectedAssessment.items);
                            setEditingExercises(true);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit Exercises
                        </button>
                      )
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setItemsDraft(selectedAssessment.items);
                            setEditingExercises(false);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveExerciseEditor()}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Exercises
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {editingExercises && (
                  <div className="space-y-2.5 pt-2">
                    {itemsDraft.map((it, idx) => (
                      <div
                        key={it.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs items-start"
                      >
                        <input
                          value={it.numberLabel}
                          onChange={(e) =>
                            setItemsDraft((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, numberLabel: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Exercise 1"
                          className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                        />
                        <input
                          value={it.title}
                          onChange={(e) =>
                            setItemsDraft((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                            )
                          }
                          placeholder="Title / Topic"
                          className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          value={it.description}
                          onChange={(e) =>
                            setItemsDraft((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, description: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Optional prompt summary or sub-parts"
                          className="sm:col-span-4 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <div className="sm:col-span-2">
                          <input
                            type="number"
                            min={0.5}
                            step="any"
                            value={it.maxMarks ?? ''}
                            onChange={(e) =>
                              setItemsDraft((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        maxMarks:
                                          e.target.value === '' ? null : Number(e.target.value),
                                      }
                                    : x
                                )
                              )
                            }
                            placeholder="Max Marks *"
                            className={`w-full px-2.5 py-1.5 rounded border font-mono ${
                              it.maxMarks === null
                                ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950'
                            }`}
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end pt-1">
                          <button
                            type="button"
                            aria-label={`Delete ${it.numberLabel}`}
                            onClick={() =>
                              setItemsDraft((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Interactive Exercise × CLO Mapping Matrix (Supports Multi-CLO Mark Splits) */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display font-bold text-sm">
                      Interactive Exercise × {terms.outcomeCodePrefix} Coverage Matrix
                    </h4>
                    <p className="text-xs text-slate-500">
                      Click cells to approve AI suggestions, map multiple {terms.outcomeCodePrefix}s to an exercise, or edit exact allocated marks inline.
                      When &gt;1 {terms.outcomeCodePrefix} shares a single exercise score, it is labeled{' '}
                      <span className="font-semibold text-amber-700 dark:text-amber-300">Estimated Split</span> (vs{' '}
                      <span className="font-semibold text-teal-700 dark:text-teal-300">Direct</span> when dedicated to 1 outcome).
                    </p>
                  </div>
                </div>

                {selectedAssessment.items.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No exercises configured yet (add exercises above, or use the Rubric tab for rubric-graded projects).
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-slate-200 dark:border-slate-800">
                      <thead className="bg-slate-50 dark:bg-slate-800/60">
                        <tr>
                          <th className="p-2.5 text-left">Exercise / Subquestion</th>
                          <th className="p-2.5 text-center font-mono">Max</th>
                          {course.clos.map((c) => (
                            <th key={c.id} className="p-2 text-center font-mono" title={c.officialWording}>
                              {c.code}
                            </th>
                          ))}
                          <th className="p-2 text-center">Split</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {selectedAssessment.items.map((item) => {
                          const approvedSum = item.outcomeMappings
                            .filter((m) => m.approvalStatus === 'professor_approved')
                            .reduce((s, m) => s + m.allocatedMaxMarks, 0);
                          const isSplittingThis = splitEditorItemId === item.id;

                          return (
                            <React.Fragment key={item.id}>
                              <tr>
                                <td className="p-2.5">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {item.numberLabel}
                                  </div>
                                  <div className="text-slate-500">{item.title}</div>
                                </td>
                                <td className="p-2.5 text-center font-mono font-bold">
                                  {item.maxMarks !== null ? (
                                    <div>
                                      <div>{item.maxMarks}</div>
                                      <div className="text-[10px] font-normal text-slate-400">
                                        {roundDisplay(approvedSum, 1)}m mapped
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setItemsDraft(selectedAssessment.items);
                                        setEditingExercises(true);
                                      }}
                                      className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-sans font-semibold underline cursor-pointer"
                                    >
                                      Missing — Set
                                    </button>
                                  )}
                                </td>
                                {course.clos.map((clo) => {
                                  const m = item.outcomeMappings.find((x) => x.cloId === clo.id);
                                  const approved = m?.approvalStatus === 'professor_approved';
                                  const suggested = m?.approvalStatus === 'ai_suggested';

                                  if (!m || m.approvalStatus === 'rejected') {
                                    return (
                                      <td key={clo.id} className="p-2 text-center">
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => void approveOrToggleItemClo(item, clo.id)}
                                          title={`Map ${clo.code} to ${item.numberLabel}`}
                                          className="px-2.5 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-slate-700 text-slate-400 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                                        >
                                          +
                                        </button>
                                      </td>
                                    );
                                  }

                                  return (
                                    <td key={clo.id} className="p-1.5 text-center align-middle">
                                      <div
                                        className={`inline-flex flex-col items-center gap-1 rounded-lg border p-1.5 ${
                                          approved
                                            ? 'bg-teal-50/80 dark:bg-teal-950/40 border-teal-400 dark:border-teal-700'
                                            : 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700'
                                        }`}
                                      >
                                        <div className="flex items-center gap-1">
                                          {suggested && (
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => void approveOrToggleItemClo(item, clo.id)}
                                              title="Approve AI suggestion"
                                              className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold cursor-pointer"
                                            >
                                              AI ✓
                                            </button>
                                          )}
                                          <input
                                            type="number"
                                            min={0.25}
                                            max={item.maxMarks ?? undefined}
                                            step="any"
                                            defaultValue={m.allocatedMaxMarks}
                                            key={`${item.id}-${clo.id}-${m.allocatedMaxMarks}`}
                                            aria-label={`${item.numberLabel} ${clo.code} allocated marks`}
                                            onBlur={(e) => {
                                              const nextVal = Number(e.target.value);
                                              if (
                                                Number.isFinite(nextVal) &&
                                                nextVal !== m.allocatedMaxMarks
                                              ) {
                                                void handleUpdateInlineAllocatedMarks(
                                                  item,
                                                  clo.id,
                                                  nextVal
                                                );
                                              }
                                            }}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                (e.target as HTMLInputElement).blur();
                                              }
                                            }}
                                            className="w-12 text-center font-mono text-[11px] font-bold px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                                          />
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void approveOrToggleItemClo(item, clo.id)}
                                            title={`Remove ${clo.code} mapping`}
                                            className="text-slate-400 hover:text-rose-600 px-0.5 font-bold cursor-pointer"
                                          >
                                            ×
                                          </button>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => void handleToggleMeasurementType(item, clo.id)}
                                          title={
                                            m.measurementType === 'direct'
                                              ? 'Direct measurement: exercise exclusively measures this outcome'
                                              : 'Estimated split: single exercise score allocated across multiple outcomes'
                                          }
                                          className={`text-[9px] font-semibold px-1.5 py-0.2 rounded cursor-pointer ${
                                            m.measurementType === 'direct'
                                              ? 'text-teal-800 dark:text-teal-200 bg-teal-100/80 dark:bg-teal-900/60'
                                              : 'text-amber-800 dark:text-amber-200 bg-amber-100/80 dark:bg-amber-900/60'
                                          }`}
                                        >
                                          {m.measurementType === 'direct' ? 'Direct' : 'Estimated Split'}
                                        </button>
                                      </div>
                                    </td>
                                  );
                                })}
                                <td className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isSplittingThis
                                        ? setSplitEditorItemId(null)
                                        : openSplitEditorForItem(item)
                                    }
                                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    Split Marks
                                  </button>
                                </td>
                              </tr>

                              {isSplittingThis && (
                                <tr className="bg-indigo-50/50 dark:bg-indigo-950/20">
                                  <td colSpan={course.clos.length + 3} className="p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                      <div className="space-y-1">
                                        <div className="font-semibold text-indigo-950 dark:text-indigo-200">
                                          Multi-{terms.outcomeCodePrefix} Mark Allocation for {item.numberLabel} (Max{' '}
                                          {item.maxMarks}m)
                                        </div>
                                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                          Enter marks per {terms.outcomeCodePrefix} (leave blank or 0 if unmapped). Sum must be ≤{' '}
                                          {item.maxMarks}m. Mapping &gt;1 {terms.outcomeCodePrefix} automatically marks evidence as{' '}
                                          <strong>Estimated Split</strong>.
                                        </p>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        {course.clos.map((c) => (
                                          <label
                                            key={c.id}
                                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                                          >
                                            <span className="font-mono font-bold text-[11px]">
                                              {c.code}:
                                            </span>
                                            <input
                                              type="number"
                                              min={0}
                                              max={item.maxMarks ?? undefined}
                                              step="any"
                                              value={splitAllocDraft[c.id] ?? ''}
                                              onChange={(e) =>
                                                setSplitAllocDraft((prev) => ({
                                                  ...prev,
                                                  [c.id]: e.target.value,
                                                }))
                                              }
                                              placeholder="0"
                                              className="w-12 font-mono text-xs text-right bg-transparent focus:outline-none"
                                            />
                                          </label>
                                        ))}
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => void handleSaveSplitEditor(item)}
                                          className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                                        >
                                          Apply Split
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setSplitEditorItemId(null)}
                                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBVIEW 2: SPREADSHEET EXERCISE-LEVEL GRADEBOOK, FEEDBACK & AUDIT TRAIL */}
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
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-1">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                    Import XLSX / CSV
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
                        className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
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
                          <th className="p-2">{terms.studentIdLabel}</th>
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
                                <span className="text-teal-700 dark:text-teal-300 font-semibold">
                                  Valid
                                </span>
                              ) : r.status === 'warning_overwrite' ? (
                                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                  Overwrites existing mark
                                </span>
                              ) : (
                                <span className="text-rose-600 dark:text-rose-300">
                                  {r.issues.join('; ')}
                                </span>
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
                  This assessment has no exercise columns yet. Open the{' '}
                  <button
                    type="button"
                    onClick={() => setSubView('rubric')}
                    className="text-indigo-700 dark:text-indigo-300 font-semibold underline cursor-pointer"
                  >
                    Rubric
                  </button>{' '}
                  tab to evaluate via criteria, or add exercises in{' '}
                  <button
                    type="button"
                    onClick={() => setSubView('alignment')}
                    className="text-indigo-700 dark:text-indigo-300 font-semibold underline cursor-pointer"
                  >
                    Exercises &amp; Alignment
                  </button>
                  .
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold sticky left-0 z-10 bg-slate-50 dark:bg-slate-800">
                          {terms.studentIdLabel}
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
                                .join(', ') || 'Unmapped'}
                            </div>
                          </th>
                        ))}
                        <th className="px-3 py-2.5 text-right font-mono">Total</th>
                        <th className="px-3 py-2.5 text-right font-mono">%</th>
                        <th className="px-3 py-2.5 font-semibold min-w-[180px]">
                          Feedback (opt)
                        </th>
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
                              className={
                                isWithdrawn ? 'opacity-50 bg-slate-50 dark:bg-slate-800/30' : ''
                              }
                            >
                              <td className="px-3 py-2 font-mono sticky left-0 z-10 bg-white dark:bg-slate-900">
                                {enrol.studentId}
                              </td>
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
                                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950'
                                      }`}
                                    />
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                                {renderTotalCell(liveTotal)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-400">
                                {liveTotal.percent !== null
                                  ? `${roundDisplay(liveTotal.percent, 1)}%`
                                  : '—'}
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  disabled={isWithdrawn}
                                  value={commentValues[enrol.studentUserId] ?? ''}
                                  onChange={(e) => {
                                    setCommentValues((prev) => ({
                                      ...prev,
                                      [enrol.studentUserId]: e.target.value,
                                    }));
                                    setDirtyGradebook(true);
                                  }}
                                  placeholder="Optional student note..."
                                  aria-label={`Overall feedback for ${enrol.studentId}`}
                                  className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Collapsible Grade Revision Audit Trail */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setShowRevisionLog((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                    <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Grade Revision Audit Trail ({filteredAssessmentRevisions.length})
                  </span>
                  {showRevisionLog ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>
                {showRevisionLog && (
                  <div className="border-t border-slate-200 dark:border-slate-800 p-4">
                    {filteredAssessmentRevisions.length === 0 ? (
                      <p className="text-slate-500">
                        No mark revisions logged yet for {selectedAssessment.name}.
                      </p>
                    ) : (
                      <div className="overflow-x-auto max-h-64">
                        <table className="w-full text-left">
                          <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <tr>
                              <th className="p-2">Timestamp</th>
                              <th className="p-2">Student</th>
                              <th className="p-2">Exercise</th>
                              <th className="p-2">Change</th>
                              <th className="p-2">Changed By</th>
                              <th className="p-2">Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredAssessmentRevisions.map((rev) => {
                              const stu = studentByUid.get(rev.studentUserId);
                              const itemLabel =
                                selectedAssessment.items.find((i) => i.id === rev.itemId)
                                  ?.numberLabel ?? rev.itemId;
                              const prevDisplay =
                                rev.previousMarks !== null
                                  ? String(rev.previousMarks)
                                  : rev.previousStatus || '—';
                              const nextDisplay =
                                rev.newMarks !== null ? String(rev.newMarks) : rev.newStatus;
                              return (
                                <tr key={rev.id}>
                                  <td className="p-2 whitespace-nowrap text-slate-500">
                                    {new Date(rev.changedAt).toLocaleString()}
                                  </td>
                                  <td className="p-2 font-medium">
                                    {stu
                                      ? `${stu.firstName} ${stu.lastName} (${stu.studentId})`
                                      : rev.studentUserId}
                                  </td>
                                  <td className="p-2 font-mono">{itemLabel}</td>
                                  <td className="p-2 font-mono">
                                    {prevDisplay} → <strong>{nextDisplay}</strong>
                                  </td>
                                  <td className="p-2">{rev.changedBy}</td>
                                  <td className="p-2 text-slate-500">{rev.reason || '—'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>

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

          {/* SUBVIEW 3: CONFIGURABLE MANUAL & AI RUBRIC BUILDER + GROUP / INDIVIDUAL SCORING */}
          {subView === 'rubric' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                    <h4 className="font-display font-bold text-sm">
                      {activeRubric ? activeRubric.name : 'Project & Practical Assessment Rubric'}
                    </h4>
                    {activeRubric && (
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          activeRubric.approvalStatus === 'approved'
                            ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {activeRubric.approvalStatus === 'approved' ? 'Approved' : 'Draft — Review Required'}
                      </span>
                    )}
                    {activeRubric && (
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {activeRubric.isGroupProject ? 'Group Evaluation' : 'Individual Evaluation'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeRubric
                      ? activeRubric.frameworkLabel || activeRubric.calculationMethodology
                      : 'Create a custom rubric manually or import an institutional rubric document (PDF/DOCX/XLSX).'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeRubric?.approvalStatus === 'draft' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApproveRubricStatus('approved')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve Rubric
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openManualRubricEditor}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    {activeRubric ? (
                      <>
                        <Pencil className="w-3.5 h-3.5" /> Edit Rubric Manually
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" /> Create / Edit Rubric Manually
                      </>
                    )}
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-1">
                    <Upload className="w-3.5 h-3.5" />
                    Import Rubric (AI)
                    <input
                      type="file"
                      accept=".pdf,.docx,.xlsx,.csv,.txt"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleRubricFileImport(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Extraction Warnings if AI Rubric flagged missing info */}
              {activeRubric?.extractionWarnings && activeRubric.extractionWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    AI Extraction Notes — Verify Before Scoring:
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {activeRubric.extractionWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* MANUAL RUBRIC BUILDER PANEL */}
              {showRubricBuilder && rubricDraft && (
                <div className="bg-white dark:bg-slate-900 rounded-xl border-2 border-indigo-300 dark:border-indigo-800 p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <h4 className="font-display font-bold text-sm text-[#1E1B4B] dark:text-white">
                      Manual Rubric Builder — {selectedAssessment.name}
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRubricBuilder(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveManualRubric()}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Save Rubric
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5">
                      <label className="block font-semibold mb-1">Rubric Name</label>
                      <input
                        value={rubricDraft.name}
                        onChange={(e) =>
                          setRubricDraft((prev) =>
                            prev ? { ...prev, name: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block font-semibold mb-1">Evaluation Mode</label>
                      <select
                        value={rubricDraft.isGroupProject ? 'group' : 'individual'}
                        onChange={(e) =>
                          setRubricDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  isGroupProject: e.target.value === 'group',
                                  supportsIndividualContribution:
                                    e.target.value === 'group'
                                      ? prev.supportsIndividualContribution
                                      : false,
                                }
                              : null
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="group">Group Project</option>
                        <option value="individual">Individual Student</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold mb-1">Status</label>
                      <select
                        value={rubricDraft.approvalStatus}
                        onChange={(e) =>
                          setRubricDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  approvalStatus: e.target.value as 'draft' | 'approved',
                                }
                              : null
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="approved">Approved</option>
                        <option value="draft">Draft</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      {rubricDraft.isGroupProject && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer pb-1">
                          <input
                            type="checkbox"
                            checked={rubricDraft.supportsIndividualContribution}
                            onChange={(e) =>
                              setRubricDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      supportsIndividualContribution: e.target.checked,
                                    }
                                  : null
                              )
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Indiv. Contrib. %</span>
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Criteria Editor */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold uppercase tracking-wider text-slate-500">
                        Criteria &amp; Performance Bands ({rubricDraft.criteria.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRubricDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  criteria: [
                                    ...prev.criteria,
                                    {
                                      id: `crit-${Date.now().toString(36)}-${prev.criteria.length + 1}`,
                                      name: `Criterion ${prev.criteria.length + 1}`,
                                      description: '',
                                      maxMarks: 20,
                                      weightPercent: null,
                                      cloIds: course.clos[0] ? [course.clos[0].id] : [],
                                      programmeOutcomeIds: [],
                                      levels: buildDefaultLevels(20),
                                    },
                                  ],
                                }
                              : null
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Criterion
                      </button>
                    </div>

                    {rubricDraft.criteria.map((crit, cIdx) => (
                      <div
                        key={crit.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/50 dark:bg-slate-950/40"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <input
                            value={crit.name}
                            onChange={(e) =>
                              setRubricDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      criteria: prev.criteria.map((c, i) =>
                                        i === cIdx ? { ...c, name: e.target.value } : c
                                      ),
                                    }
                                  : null
                              )
                            }
                            placeholder="Criterion name"
                            className="sm:col-span-4 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                          />
                          <input
                            value={crit.description}
                            onChange={(e) =>
                              setRubricDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      criteria: prev.criteria.map((c, i) =>
                                        i === cIdx ? { ...c, description: e.target.value } : c
                                      ),
                                    }
                                  : null
                              )
                            }
                            placeholder="Criterion description"
                            className="sm:col-span-4 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={crit.maxMarks}
                            onChange={(e) => {
                              const nextMax = Number(e.target.value) || 1;
                              setRubricDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      criteria: prev.criteria.map((c, i) =>
                                        i === cIdx ? { ...c, maxMarks: nextMax } : c
                                      ),
                                    }
                                  : null
                              );
                            }}
                            placeholder="Max Marks"
                            title="Criterion Max Marks"
                            className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="any"
                            value={crit.weightPercent ?? ''}
                            onChange={(e) =>
                              setRubricDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      criteria: prev.criteria.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              weightPercent:
                                                e.target.value === ''
                                                  ? null
                                                  : Number(e.target.value),
                                            }
                                          : c
                                      ),
                                    }
                                  : null
                              )
                            }
                            placeholder="Wt % (opt)"
                            title="Optional Weight %"
                            className="sm:col-span-1 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remove ${crit.name}`}
                              onClick={() =>
                                setRubricDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        criteria: prev.criteria.filter((_, i) => i !== cIdx),
                                      }
                                    : null
                                )
                              }
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Linked CLOs */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 font-medium">
                            Linked {terms.outcomeCodePrefix}s:
                          </span>
                          {course.clos.map((clo) => {
                            const active = crit.cloIds.includes(clo.id);
                            return (
                              <button
                                key={clo.id}
                                type="button"
                                onClick={() =>
                                  setRubricDraft((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          criteria: prev.criteria.map((c, i) =>
                                            i === cIdx
                                              ? {
                                                  ...c,
                                                  cloIds: active
                                                    ? c.cloIds.filter((id) => id !== clo.id)
                                                    : [...c.cloIds, clo.id],
                                                }
                                              : c
                                          ),
                                        }
                                      : null
                                  )
                                }
                                className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border cursor-pointer ${
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900'
                                }`}
                              >
                                {clo.code}
                              </button>
                            );
                          })}
                        </div>

                        {/* Performance Levels Editor */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-500">
                              Performance Bands
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRubricDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        criteria: prev.criteria.map((c, i) =>
                                          i === cIdx
                                            ? {
                                                ...c,
                                                levels: [
                                                  ...c.levels,
                                                  {
                                                    id: `lvl-${Date.now().toString(36)}-${c.levels.length + 1}`,
                                                    label: `Band ${c.levels.length + 1}`,
                                                    minMarks: 0,
                                                    maxMarks: c.maxMarks,
                                                    descriptor: '',
                                                  },
                                                ],
                                              }
                                            : c
                                        ),
                                      }
                                    : null
                                )
                              }
                              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                              + Add Band
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                            {crit.levels.map((lvl, lIdx) => (
                              <div
                                key={lvl.id}
                                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <input
                                    value={lvl.label}
                                    onChange={(e) =>
                                      setRubricDraft((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              criteria: prev.criteria.map((c, i) =>
                                                i === cIdx
                                                  ? {
                                                      ...c,
                                                      levels: c.levels.map((l, j) =>
                                                        j === lIdx
                                                          ? { ...l, label: e.target.value }
                                                          : l
                                                      ),
                                                    }
                                                  : c
                                              ),
                                            }
                                          : null
                                      )
                                    }
                                    placeholder="Band label"
                                    className="w-full px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-semibold text-[11px]"
                                  />
                                  {crit.levels.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRubricDraft((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                criteria: prev.criteria.map((c, i) =>
                                                  i === cIdx
                                                    ? {
                                                        ...c,
                                                        levels: c.levels.filter(
                                                          (_, j) => j !== lIdx
                                                        ),
                                                      }
                                                    : c
                                                ),
                                              }
                                            : null
                                        )
                                      }
                                      className="text-slate-400 hover:text-rose-600 px-1 cursor-pointer"
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                                <div className="grid grid-cols-2 gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={lvl.minMarks}
                                    onChange={(e) =>
                                      setRubricDraft((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              criteria: prev.criteria.map((c, i) =>
                                                i === cIdx
                                                  ? {
                                                      ...c,
                                                      levels: c.levels.map((l, j) =>
                                                        j === lIdx
                                                          ? {
                                                              ...l,
                                                              minMarks: Number(e.target.value) || 0,
                                                            }
                                                          : l
                                                      ),
                                                    }
                                                  : c
                                              ),
                                            }
                                          : null
                                      )
                                    }
                                    placeholder="Min"
                                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={lvl.maxMarks}
                                    onChange={(e) =>
                                      setRubricDraft((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              criteria: prev.criteria.map((c, i) =>
                                                i === cIdx
                                                  ? {
                                                      ...c,
                                                      levels: c.levels.map((l, j) =>
                                                        j === lIdx
                                                          ? {
                                                              ...l,
                                                              maxMarks: Number(e.target.value) || 0,
                                                            }
                                                          : l
                                                      ),
                                                    }
                                                  : c
                                              ),
                                            }
                                          : null
                                      )
                                    }
                                    placeholder="Max"
                                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                                  />
                                </div>
                                <textarea
                                  rows={2}
                                  value={lvl.descriptor}
                                  onChange={(e) =>
                                    setRubricDraft((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            criteria: prev.criteria.map((c, i) =>
                                              i === cIdx
                                                ? {
                                                    ...c,
                                                    levels: c.levels.map((l, j) =>
                                                      j === lIdx
                                                        ? { ...l, descriptor: e.target.value }
                                                        : l
                                                    ),
                                                  }
                                                : c
                                            ),
                                          }
                                        : null
                                    )
                                  }
                                  placeholder="Performance descriptor"
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* RUBRIC SCORING INTERFACE */}
              {activeRubric ? (
                <div className="space-y-4">
                  {/* Target Selector: Group vs Individual Student */}
                  {activeRubric.isGroupProject ? (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold">Select Project Group:</span>
                          {distinctGroups.length > 0 ? (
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
                          ) : (
                            <span className="text-amber-700 dark:text-amber-300 font-medium">
                              No groups assigned yet
                            </span>
                          )}

                          <div className="inline-flex items-center gap-1.5">
                            <input
                              value={customGroupInput}
                              onChange={(e) => setCustomGroupInput(e.target.value)}
                              placeholder="New group name..."
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-36"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const clean = customGroupInput.trim();
                                if (!clean) return;
                                setCustomGroups((prev) =>
                                  prev.includes(clean) ? prev : [...prev, clean]
                                );
                                setSelectedGroupName(clean);
                                setCustomGroupInput('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                            >
                              + Add Group
                            </button>
                          </div>
                        </div>

                        <div className="text-xs font-mono">
                          Group Rubric Total:{' '}
                          <strong>
                            {roundDisplay(
                              activeRubric.criteria.reduce(
                                (s, c) => s + (activeEval?.criterionScores[c.id]?.awardedMarks ?? 0),
                                0
                              ),
                              1
                            )}{' '}
                            / {activeRubric.criteria.reduce((s, c) => s + c.maxMarks, 0)}
                          </strong>
                        </div>
                      </div>

                      {distinctGroups.length === 0 && (
                        <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                          No project groups are assigned on the student roster yet. Assign student groups in the{' '}
                          <strong>Students</strong> tab or create a group name above to begin scoring.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <span className="font-semibold">Select Enrolled Student:</span>
                        {activeEnrolments.length === 0 ? (
                          <span className="text-amber-700 dark:text-amber-300">
                            No active students enrolled yet (add students in the Students tab)
                          </span>
                        ) : (
                          <select
                            value={selectedStudentUserId}
                            onChange={(e) => setSelectedStudentUserId(e.target.value)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                          >
                            {activeEnrolments.map((enrol) => {
                              const stu = studentByUid.get(enrol.studentUserId);
                              return (
                                <option key={enrol.studentUserId} value={enrol.studentUserId}>
                                  {stu
                                    ? `${stu.firstName} ${stu.lastName} (${enrol.studentId})`
                                    : enrol.studentId}
                                </option>
                              );
                            })}
                          </select>
                        )}
                      </div>

                      <div className="text-xs font-mono">
                        Student Rubric Total:{' '}
                        <strong>
                          {roundDisplay(
                            activeRubric.criteria.reduce(
                              (s, c) => s + (activeEval?.criterionScores[c.id]?.awardedMarks ?? 0),
                              0
                            ),
                            1
                          )}{' '}
                          / {activeRubric.criteria.reduce((s, c) => s + c.maxMarks, 0)}
                        </strong>
                      </div>
                    </div>
                  )}

                  {/* Criteria Scoring Cards (Preset Bands + Exact Numeric Awarded Marks) */}
                  <div className="space-y-3">
                    {activeRubric.criteria.map((crit) => {
                      const currentScore = activeEval?.criterionScores[crit.id];
                      const exactVal = exactCriterionInputs[crit.id] ?? '';
                      return (
                        <div
                          key={crit.id}
                          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h5 className="font-semibold text-sm text-slate-900 dark:text-white">
                                  {crit.name}
                                </h5>
                                {typeof crit.weightPercent === 'number' && (
                                  <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    Weight {crit.weightPercent}%
                                  </span>
                                )}
                              </div>
                              {crit.description && (
                                <p className="text-xs text-slate-500 mt-0.5">{crit.description}</p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                              {crit.cloIds.length > 0 && (
                                <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-bold">
                                  {crit.cloIds.join(', ')}
                                </span>
                              )}
                              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1">
                                <span className="font-sans text-[11px] text-slate-500">Marks:</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={crit.maxMarks}
                                  step="any"
                                  value={exactVal}
                                  onChange={(e) =>
                                    setExactCriterionInputs((prev) => ({
                                      ...prev,
                                      [crit.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const n = Number(exactVal);
                                      if (exactVal.trim() !== '' && Number.isFinite(n)) {
                                        void handleSaveRubricScore(crit, null, n);
                                      }
                                    }
                                  }}
                                  placeholder="—"
                                  aria-label={`Exact awarded marks for ${crit.name}`}
                                  className="w-14 text-right font-mono font-bold bg-transparent focus:outline-none"
                                />
                                <span className="text-slate-500">/ {crit.maxMarks}</span>
                                <button
                                  type="button"
                                  disabled={
                                    busy ||
                                    exactVal.trim() === '' ||
                                    Number(exactVal) === currentScore?.awardedMarks
                                  }
                                  onClick={() => {
                                    const n = Number(exactVal);
                                    if (Number.isFinite(n)) {
                                      void handleSaveRubricScore(crit, null, n);
                                    }
                                  }}
                                  className="ml-1 rounded bg-teal-600 px-2 py-0.5 font-sans text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                                >
                                  Set
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                            {crit.levels.map((lvl) => {
                              const selected = currentScore?.selectedLevelId === lvl.id;
                              const midMark = Number(((lvl.minMarks + lvl.maxMarks) / 2).toFixed(1));
                              return (
                                <button
                                  key={lvl.id}
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSaveRubricScore(crit, lvl.id, midMark)}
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

                  {/* Editable Separate Individual Contribution Tracking for Group Projects */}
                  {activeRubric.isGroupProject &&
                    activeRubric.supportsIndividualContribution &&
                    selectedGroupName && (
                      <div className="bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h5 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-teal-600" />
                              Distinct Individual Contribution % / Adjustment — {selectedGroupName}
                            </h5>
                            <p className="text-slate-500 mt-0.5">
                              Group rubric marks are never assumed to demonstrate equal individual attainment.
                              Record each team member&apos;s verified contribution percentage separately:
                            </p>
                          </div>
                          {currentGroupMembers.length > 0 && (
                            <button
                              type="button"
                              disabled={busy || !dirtyContrib}
                              onClick={() => void handleSaveContributions()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-950 dark:bg-indigo-600 text-white font-semibold disabled:opacity-45 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {dirtyContrib ? 'Save Contributions*' : 'Contributions Saved'}
                            </button>
                          )}
                        </div>

                        {currentGroupMembers.length === 0 ? (
                          <p className="text-slate-500">
                            No enrolled students are assigned to group &ldquo;{selectedGroupName}&rdquo; yet.
                            Assign students to this group in the Students tab to record per-member contributions.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                            {currentGroupMembers.map((m) => {
                              const stu = studentByUid.get(m.studentUserId);
                              return (
                                <label
                                  key={m.id}
                                  className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                                >
                                  <span className="font-medium truncate">
                                    {stu ? `${stu.firstName} ${stu.lastName}` : m.studentId}
                                  </span>
                                  <div className="inline-flex items-center gap-1 shrink-0">
                                    <input
                                      type="number"
                                      min={0}
                                      max={200}
                                      step="any"
                                      value={contribDrafts[m.studentUserId] ?? ''}
                                      onChange={(e) => {
                                        setContribDrafts((prev) => ({
                                          ...prev,
                                          [m.studentUserId]: e.target.value,
                                        }));
                                        setDirtyContrib(true);
                                      }}
                                      placeholder="100"
                                      className="w-14 text-right font-mono font-bold px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-indigo-700 dark:text-indigo-300"
                                    />
                                    <span className="font-mono text-slate-500">%</span>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                </div>
              ) : (
                !showRubricBuilder && (
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 text-xs text-slate-500">
                    <p>
                      No rubric attached to {selectedAssessment.name} yet. Create a custom rubric manually
                      or upload your institutional rubric document above.
                    </p>
                    <button
                      type="button"
                      onClick={openManualRubricEditor}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Create Rubric Manually
                    </button>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
