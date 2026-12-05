import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  ChapterItem,
  CloPloAlignment,
  CourseLearningOutcome,
  CourseRecord,
  GradingScaleBand,
  GradingWeightItem,
  OutcomeGroup,
  ProgrammeOutcome,
  SyllabusInconsistency,
} from '../../types/academic';

interface CourseCreatorModalProps {
  defaultInstitutionName?: string;
  onClose: () => void;
  onCreated: (course: CourseRecord) => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

type ReviewTab =
  | 'info'
  | 'clos'
  | 'plos'
  | 'alignment'
  | 'schedule'
  | 'assessments'
  | 'grading'
  | 'warnings';

export const CourseCreatorModal: React.FC<CourseCreatorModalProps> = ({
  defaultInstitutionName,
  onClose,
  onCreated,
  getAuthHeaders,
}) => {
  const [mode, setMode] = useState<'choose' | 'ai_upload' | 'editor'>('choose');
  const [sourceMethod, setSourceMethod] = useState<'ai_syllabus_import' | 'manual'>('manual');
  const [activeTab, setActiveTab] = useState<ReviewTab>('info');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // Structured editable state (identical for Method A & Method B)
  const [institutionName, setInstitutionName] = useState(defaultInstitutionName || '');
  const [faculty, setFaculty] = useState('');
  const [department, setDepartment] = useState('');
  const [programme, setProgramme] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [academicTerm, setAcademicTerm] = useState('Fall 2026');
  const [academicYear, setAcademicYear] = useState('2026–2027');
  const [credits, setCredits] = useState<string>('3');
  const [totalWeeks, setTotalWeeks] = useState<number>(15);
  const [teachingLanguage, setTeachingLanguage] = useState('English');
  const [prerequisites, setPrerequisites] = useState('');
  const [passingGrade, setPassingGrade] = useState('');
  const [description, setDescription] = useState('');

  const [clos, setClos] = useState<CourseLearningOutcome[]>([
    {
      id: 'CLO1',
      code: 'CLO1',
      officialWording: '',
      shortDescription: '',
      provenance: { sourceType: 'professor_manual' },
    },
  ]);
  const [outcomeGroups, setOutcomeGroups] = useState<OutcomeGroup[]>([
    { id: 'DEFAULT_PLO', name: 'Programme Learning Outcomes', categoryLabel: 'PLO' },
  ]);
  const [programmeOutcomes, setProgrammeOutcomes] = useState<ProgrammeOutcome[]>([]);
  const [alignments, setAlignments] = useState<CloPloAlignment[]>([]);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [plannedAssessments, setPlannedAssessments] = useState<
    Array<{
      name: string;
      type: 'test' | 'midterm' | 'final_exam' | 'assignment' | 'case_study' | 'lab' | 'project' | 'presentation' | 'other';
      academicWeek: number;
      intendedCloIds: string[];
      courseWeightPercent: number | null;
      notes?: string;
    }>
  >([]);
  const [gradingWeights, setGradingWeights] = useState<GradingWeightItem[]>([]);
  const [gradingScale, setGradingScale] = useState<GradingScaleBand[]>([]);
  const [inconsistencies, setInconsistencies] = useState<SyllabusInconsistency[]>([]);
  const [professorConfirmed, setProfessorConfirmed] = useState(false);

  const handleSyllabusUpload = async (file: File) => {
    setError(null);
    setExtracting(true);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/academic/syllabus/extract', {
        method: 'POST',
        headers,
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to extract syllabus.');
      }
      const d = data.draft;
      setUploadedFileName(data.fileName || file.name);
      setSourceMethod('ai_syllabus_import');
      setInstitutionName(d.institutionName || '');
      setFaculty(d.faculty || '');
      setDepartment(d.department || '');
      setProgramme(d.programme || '');
      setCourseCode(d.courseCode || '');
      setCourseTitle(d.courseTitle || '');
      setAcademicTerm(d.academicTerm || 'Fall 2026');
      setAcademicYear(d.academicYear || '2026–2027');
      setCredits(d.credits ? String(d.credits) : '');
      setTotalWeeks(d.totalWeeks || 15);
      setTeachingLanguage(d.teachingLanguage || 'English');
      setPrerequisites(d.prerequisites || '');
      setPassingGrade(d.passingGrade || '');
      setDescription(d.description || '');
      setClos(d.clos || []);
      setOutcomeGroups(d.outcomeGroups || []);
      setProgrammeOutcomes(d.programmeOutcomes || []);
      setAlignments(d.cloPloAlignments || []);
      setChapters(d.chapters || []);
      setPlannedAssessments(
        (d.plannedAssessments || []).map((a: Record<string, unknown>) => ({
          name: String(a.name || ''),
          type: 'test',
          academicWeek: Number(a.academicWeek) || 1,
          intendedCloIds: Array.isArray(a.intendedCloCodes) ? (a.intendedCloCodes as string[]) : [],
          courseWeightPercent: typeof a.weightPercent === 'number' ? a.weightPercent : null,
          notes: String(a.notes || ''),
        }))
      );
      setGradingWeights(d.gradingWeights || []);
      setGradingScale(d.gradingScale || []);
      setInconsistencies(d.inconsistencies || []);
      setProfessorConfirmed(false);
      setMode('editor');
      setActiveTab((d.inconsistencies || []).length > 0 ? 'warnings' : 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Syllabus extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const toggleAlignmentCell = (cloId: string, poId: string) => {
    setAlignments((prev) => {
      const exists = prev.find((a) => a.cloId === cloId && a.programmeOutcomeId === poId);
      if (exists) {
        return prev.filter((a) => !(a.cloId === cloId && a.programmeOutcomeId === poId));
      }
      return [
        ...prev,
        { cloId, programmeOutcomeId: poId, approved: true, source: 'professor_manual' },
      ];
    });
  };

  const handleSaveCourse = async () => {
    setError(null);
    if (!courseCode.trim() || !courseTitle.trim()) {
      setError('Course code and course title are required.');
      setActiveTab('info');
      return;
    }
    if (sourceMethod === 'ai_syllabus_import' && !professorConfirmed) {
      setError('Please confirm that you have reviewed the AI-reconstructed syllabus before activating the course.');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const validClos = clos
        .filter((c) => c.code.trim() && c.officialWording.trim())
        .map((c) => ({
          ...c,
          id: c.id || c.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_'),
          shortDescription: c.shortDescription.trim() || c.officialWording.trim().slice(0, 90),
        }));

      const res = await fetch('/api/academic/courses', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          institutionName,
          faculty,
          department,
          programme,
          courseCode,
          courseTitle,
          academicTerm,
          academicYear,
          credits: credits ? Number(credits) : null,
          totalWeeks,
          teachingLanguage,
          prerequisites,
          passingGrade,
          description,
          sourceMethod,
          clos: validClos,
          outcomeGroups,
          programmeOutcomes,
          cloPloAlignments: alignments.map((a) => ({ ...a, approved: true })),
          chapters,
          gradingWeights,
          gradingScale,
          inconsistencies,
          initialAssessments: plannedAssessments.filter((a) => a.name.trim()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create course.');
      onCreated(data.course);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save course.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-lg text-[#1E1B4B] dark:text-white">
              {mode === 'choose'
                ? 'Create Persistent Academic Course'
                : sourceMethod === 'ai_syllabus_import'
                  ? `Review Reconstructed Syllabus${uploadedFileName ? ` — ${uploadedFileName}` : ''}`
                  : 'Manual Course & Syllabus Setup'}
            </h2>
            <p className="text-xs text-slate-500">
              Both AI-assisted syllabus import and manual entry produce the exact same course schema.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === 'choose' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 py-4">
              <button
                type="button"
                onClick={() => setMode('ai_upload')}
                className="text-left p-6 rounded-xl border-2 border-indigo-200 dark:border-indigo-900 hover:border-indigo-600 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-3 cursor-pointer transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-indigo-700 text-white flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  Method A — AI-Assisted Syllabus Import
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Upload an official PDF or DOCX syllabus. Gemini extracts metadata, verbatim CLOs
                  & grouped PLOs, alignment matrix, weekly chapters, assessments, and flags source
                  conflicts for your confirmation.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSourceMethod('manual');
                  setMode('editor');
                }}
                className="text-left p-6 rounded-xl border-2 border-slate-200 dark:border-slate-800 hover:border-teal-600 bg-white dark:bg-slate-900 space-y-3 cursor-pointer transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-teal-600 text-white flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  Method B — Manual Course Creation
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Enter course details, learning outcomes, optional programme outcomes (suitable for
                  universities or schools), weekly schedule, and grading weights directly without AI.
                </p>
              </button>
            </div>
          )}

          {mode === 'ai_upload' && (
            <div className="max-w-xl mx-auto py-8 text-center space-y-4">
              <div className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-800 p-8 space-y-3">
                <Sparkles className="w-8 h-8 text-indigo-600 mx-auto" />
                <h3 className="font-display font-bold text-base">
                  Upload Official Course Syllabus (PDF, DOCX, or TXT)
                </h3>
                <p className="text-xs text-slate-500">
                  Official wording of CLOs and SOs/PLOs is preserved verbatim. Any missing weights or
                  schedule discrepancies will be flagged in the Warnings tab for your approval.
                </p>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 text-white text-sm font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {extracting ? 'Analyzing syllabus with Gemini...' : 'Select Syllabus File'}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    disabled={extracting}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleSyllabusUpload(f);
                    }}
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => setMode('choose')}
                className="text-xs text-slate-500 hover:underline cursor-pointer"
              >
                Back to creation options
              </button>
            </div>
          )}

          {mode === 'editor' && (
            <div className="space-y-5">
              {/* 8 Structured Review Tabs */}
              <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
                {(
                  [
                    { id: 'info', label: '1. Course Info' },
                    { id: 'clos', label: `2. CLOs (${clos.length})` },
                    { id: 'plos', label: `3. SO/PLOs (${programmeOutcomes.length})` },
                    { id: 'alignment', label: '4. Outcome Alignment' },
                    { id: 'schedule', label: `5. Weekly Schedule (${chapters.length})` },
                    { id: 'assessments', label: `6. Assessments (${plannedAssessments.length})` },
                    { id: 'grading', label: '7. Grading' },
                    { id: 'warnings', label: `8. Warnings (${inconsistencies.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      activeTab === t.id
                        ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activeTab === 'info' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Course Code *</label>
                    <input
                      value={courseCode}
                      onChange={(e) => setCourseCode(e.target.value)}
                      placeholder="e.g., CS 201 or ECON 310"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Course Title *</label>
                    <input
                      value={courseTitle}
                      onChange={(e) => setCourseTitle(e.target.value)}
                      placeholder="e.g., Data Structures or Managerial Economics"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Institution</label>
                    <input
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Faculty / School</label>
                    <input
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Department</label>
                    <input
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Academic Term</label>
                    <input
                      value={academicTerm}
                      onChange={(e) => setAcademicTerm(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Credits</label>
                      <input
                        value={credits}
                        onChange={(e) => setCredits(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Weeks</label>
                      <input
                        type="number"
                        min={1}
                        max={52}
                        value={totalWeeks}
                        onChange={(e) => setTotalWeeks(Number(e.target.value) || 15)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Passing Grade</label>
                      <input
                        value={passingGrade}
                        onChange={(e) => setPassingGrade(e.target.value)}
                        placeholder="e.g., D (60)"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Prerequisites</label>
                    <input
                      value={prerequisites}
                      onChange={(e) => setPrerequisites(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold mb-1">Course Description</label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}

              {activeTab === 'clos' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Preserve exact official CLO wording from the syllabus; add a concise label for dashboard display.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setClos((prev) => [
                          ...prev,
                          {
                            id: `CLO${prev.length + 1}`,
                            code: `CLO${prev.length + 1}`,
                            officialWording: '',
                            shortDescription: '',
                            provenance: { sourceType: 'professor_manual' },
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add CLO
                    </button>
                  </div>
                  {clos.map((c, idx) => (
                    <div
                      key={c.id + idx}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
                    >
                      <input
                        value={c.code}
                        onChange={(e) => {
                          const val = e.target.value;
                          setClos((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, code: val, id: val.toUpperCase().replace(/[^A-Z0-9_-]/g, '_') } : x
                            )
                          );
                        }}
                        placeholder="CLO1"
                        className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-mono"
                      />
                      <input
                        value={c.officialWording}
                        onChange={(e) =>
                          setClos((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, officialWording: e.target.value } : x))
                          )
                        }
                        placeholder="Exact official CLO wording"
                        className="sm:col-span-6 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                      />
                      <input
                        value={c.shortDescription}
                        onChange={(e) =>
                          setClos((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, shortDescription: e.target.value } : x))
                          )
                        }
                        placeholder="Short dashboard label"
                        className="sm:col-span-4 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'plos' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Optional for school courses. Distinct outcome groups keep duplicate display codes (e.g., Common PLO1 vs Concentration PLO1) separate.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const gid = outcomeGroups[0]?.id || 'DEFAULT_PLO';
                        setProgrammeOutcomes((prev) => [
                          ...prev,
                          {
                            id: `${gid}_PLO${prev.length + 1}`,
                            groupId: gid,
                            displayCode: `PLO${prev.length + 1}`,
                            officialWording: '',
                            shortDescription: '',
                            provenance: { sourceType: 'professor_manual' },
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add SO/PLO
                    </button>
                  </div>
                  {programmeOutcomes.map((po, idx) => (
                    <div
                      key={po.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
                    >
                      <span className="sm:col-span-3 font-mono text-[11px] px-2 py-1.5 rounded bg-slate-100 dark:bg-slate-800 truncate">
                        {po.id}
                      </span>
                      <input
                        value={po.displayCode}
                        onChange={(e) =>
                          setProgrammeOutcomes((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, displayCode: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-mono"
                      />
                      <input
                        value={po.officialWording}
                        onChange={(e) =>
                          setProgrammeOutcomes((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, officialWording: e.target.value } : x))
                          )
                        }
                        placeholder="Verbatim SO/PLO wording"
                        className="sm:col-span-7 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'alignment' && (
                <div className="overflow-x-auto">
                  {programmeOutcomes.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Add SO/PLOs in Tab 3 to edit the CLO–PLO alignment matrix (optional for school courses).
                    </p>
                  ) : (
                    <table className="w-full text-xs border border-slate-200 dark:border-slate-800">
                      <thead className="bg-slate-50 dark:bg-slate-800/60">
                        <tr>
                          <th className="p-2 text-left">CLO</th>
                          {programmeOutcomes.map((po) => (
                            <th key={po.id} className="p-2 text-center font-mono">
                              <div>{po.displayCode}</div>
                              <div className="text-[10px] font-normal text-slate-400">{po.groupId.slice(0, 10)}</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {clos.map((clo) => (
                          <tr key={clo.id}>
                            <td className="p-2 font-mono font-semibold">{clo.code}</td>
                            {programmeOutcomes.map((po) => {
                              const checked = alignments.some(
                                (a) => a.cloId === clo.id && a.programmeOutcomeId === po.id
                              );
                              return (
                                <td key={po.id} className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => toggleAlignmentCell(clo.id, po.id)}
                                    className={`w-6 h-6 rounded inline-flex items-center justify-center cursor-pointer ${
                                      checked
                                        ? 'bg-teal-600 text-white'
                                        : 'border border-slate-300 dark:border-slate-700'
                                    }`}
                                  >
                                    {checked && <Check className="w-3.5 h-3.5" />}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {activeTab === 'schedule' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() =>
                      setChapters((prev) => [
                        ...prev,
                        {
                          id: `ch-man-${Date.now()}`,
                          chapterNumber: `Chapter ${prev.length + 1}`,
                          title: '',
                          topics: [],
                          startWeek: prev.length * 2 + 1,
                          endWeek: prev.length * 2 + 2,
                          teachingMethods: [],
                          cloIds: [],
                          status: 'not_started',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Chapter / Teaching Unit
                  </button>
                  {chapters.map((ch, idx) => (
                    <div
                      key={ch.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
                    >
                      <input
                        value={ch.chapterNumber}
                        onChange={(e) =>
                          setChapters((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, chapterNumber: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                      />
                      <input
                        value={ch.title}
                        onChange={(e) =>
                          setChapters((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                          )
                        }
                        placeholder="Chapter title"
                        className="sm:col-span-5 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                      />
                      <input
                        type="number"
                        value={ch.startWeek}
                        onChange={(e) =>
                          setChapters((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, startWeek: Number(e.target.value) || 1 } : x))
                          )
                        }
                        className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                        placeholder="Start Wk"
                      />
                      <input
                        type="number"
                        value={ch.endWeek}
                        onChange={(e) =>
                          setChapters((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, endWeek: Number(e.target.value) || 1 } : x))
                          )
                        }
                        className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                        placeholder="End Wk"
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'assessments' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPlannedAssessments((prev) => [
                        ...prev,
                        {
                          name: `Test ${prev.length + 1}`,
                          type: 'test',
                          academicWeek: 6,
                          intendedCloIds: [],
                          courseWeightPercent: null,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Planned Assessment
                  </button>
                  {plannedAssessments.map((pa, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
                    >
                      <input
                        value={pa.name}
                        onChange={(e) =>
                          setPlannedAssessments((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-6 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                      />
                      <input
                        type="number"
                        value={pa.academicWeek}
                        onChange={(e) =>
                          setPlannedAssessments((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, academicWeek: Number(e.target.value) || 1 } : x))
                          )
                        }
                        className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                        placeholder="Week"
                      />
                      <input
                        value={pa.courseWeightPercent ?? ''}
                        onChange={(e) =>
                          setPlannedAssessments((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    courseWeightPercent: e.target.value ? Number(e.target.value) : null,
                                  }
                                : x
                            )
                          )
                        }
                        className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                        placeholder="Weight % (blank if unstated)"
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'grading' && (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-500">
                    Recorded grading components from syllabus (unstated weights remain blank rather than invented):
                  </p>
                  {gradingWeights.map((gw) => (
                    <div
                      key={gw.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between"
                    >
                      <span>{gw.label}</span>
                      <span className="font-mono font-bold">
                        {gw.weightPercent !== null ? `${gw.weightPercent}%` : 'Unstated'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'warnings' && (
                <div className="space-y-3">
                  {inconsistencies.length === 0 ? (
                    <div className="p-4 rounded-lg bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      No source inconsistencies flagged.
                    </div>
                  ) : (
                    inconsistencies.map((inc) => (
                      <div
                        key={inc.id}
                        className="p-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 text-xs space-y-1"
                      >
                        <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-300">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{inc.summary}</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{inc.details}</p>
                        {inc.sourceRef && <p className="text-slate-500">Source: {inc.sourceRef}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {sourceMethod === 'ai_syllabus_import' && (
                <label className="flex items-start gap-2.5 p-3.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={professorConfirmed}
                    onChange={(e) => setProfessorConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Professor Approval Gate:</strong> I have reviewed the extracted syllabus
                    structure, verified official learning outcome wording, and approve activating
                    this syllabus version.
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        {mode === 'editor' && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCourse}
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Activating Course...' : 'Approve & Activate Course'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
