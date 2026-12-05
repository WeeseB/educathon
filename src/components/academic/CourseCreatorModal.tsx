import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ASSESSMENT_TYPE_OPTIONS,
  getInstitutionTerminology,
} from '../../lib/institutionProfile';
import type {
  AcademicLevel,
  AssessmentType,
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
import type { InstitutionType } from '../../types/rbac';

interface CourseCreatorModalProps {
  defaultInstitutionName?: string;
  defaultInstitutionType?: InstitutionType;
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

const ACADEMIC_LEVELS: AcademicLevel[] = [
  'Primary school',
  'Middle school',
  'Secondary school',
  'Undergraduate',
  'Graduate',
  'Vocational training',
  'Other',
];

const VALID_ASSESSMENT_TYPES = new Set<string>(ASSESSMENT_TYPE_OPTIONS.map((o) => o.value));

export const CourseCreatorModal: React.FC<CourseCreatorModalProps> = ({
  defaultInstitutionName,
  defaultInstitutionType = 'university',
  onClose,
  onCreated,
  getAuthHeaders,
}) => {
  const [institutionType, setInstitutionType] = useState<InstitutionType>(defaultInstitutionType);
  const terms = getInstitutionTerminology(institutionType);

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
  const [section, setSection] = useState(terms.sectionPlaceholder);
  const [gradeLevel, setGradeLevel] = useState('');
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>(terms.defaultAcademicLevel);
  const [academicTerm, setAcademicTerm] = useState(terms.termPlaceholder);
  const [academicYear, setAcademicYear] = useState('2026–2027');
  const [credits, setCredits] = useState<string>(defaultInstitutionType === 'school' ? '' : '3');
  const [totalWeeks, setTotalWeeks] = useState<number>(terms.defaultTotalWeeks);
  const [teachingLanguage, setTeachingLanguage] = useState('English');
  const [prerequisites, setPrerequisites] = useState('');
  const [passingGrade, setPassingGrade] = useState('');
  const [description, setDescription] = useState('');

  const [clos, setClos] = useState<CourseLearningOutcome[]>([
    {
      id: `${terms.outcomeCodePrefix}1`,
      code: `${terms.outcomeCodePrefix}1`,
      officialWording: '',
      shortDescription: '',
      provenance: { sourceType: 'professor_manual' },
    },
  ]);
  const [outcomeGroups, setOutcomeGroups] = useState<OutcomeGroup[]>([
    {
      id: 'DEFAULT_PLO',
      name: terms.programmeOutcomeLabel,
      categoryLabel: institutionType === 'school' ? 'Custom' : 'PLO',
    },
  ]);
  const [programmeOutcomes, setProgrammeOutcomes] = useState<ProgrammeOutcome[]>([]);
  const [alignments, setAlignments] = useState<CloPloAlignment[]>([]);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [plannedAssessments, setPlannedAssessments] = useState<
    Array<{
      name: string;
      type: AssessmentType;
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

  // Close modal cleanly on Escape key
  useEffect(() => {
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape' && !extracting && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, extracting, saving]);

  const handleSwitchInstitutionType = (nextType: InstitutionType) => {
    setInstitutionType(nextType);
    const nextTerms = getInstitutionTerminology(nextType);
    setTotalWeeks(nextTerms.defaultTotalWeeks);
    setAcademicLevel(nextTerms.defaultAcademicLevel);
    if (!academicTerm || academicTerm === terms.termPlaceholder) {
      setAcademicTerm(nextTerms.termPlaceholder);
    }
    if (!section || section === terms.sectionPlaceholder) {
      setSection(nextTerms.sectionPlaceholder);
    }
    if (nextType === 'school') {
      setCredits('');
    } else if (!credits) {
      setCredits('3');
    }
    setClos((prev) =>
      prev.length === 1 && !prev[0].officialWording.trim()
        ? [
            {
              ...prev[0],
              id: `${nextTerms.outcomeCodePrefix}1`,
              code: `${nextTerms.outcomeCodePrefix}1`,
            },
          ]
        : prev
    );
  };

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
      const d = data.draft || {};
      setUploadedFileName(data.fileName || file.name);
      setSourceMethod('ai_syllabus_import');
      setInstitutionName(d.institutionName || defaultInstitutionName || '');
      setFaculty(d.faculty || '');
      setDepartment(d.department || '');
      setProgramme(d.programme || '');
      setCourseCode(d.courseCode || '');
      setCourseTitle(d.courseTitle || '');
      setAcademicTerm(d.academicTerm || terms.termPlaceholder);
      setAcademicYear(d.academicYear || '2026–2027');
      setCredits(typeof d.credits === 'number' && d.credits > 0 ? String(d.credits) : '');
      setTotalWeeks(Number(d.totalWeeks) > 0 ? Number(d.totalWeeks) : terms.defaultTotalWeeks);
      setTeachingLanguage(d.teachingLanguage || 'English');
      setPrerequisites(d.prerequisites || '');
      setPassingGrade(d.passingGrade || '');
      setDescription(d.description || '');
      if (d.academicLevel && ACADEMIC_LEVELS.includes(d.academicLevel as AcademicLevel)) {
        setAcademicLevel(d.academicLevel as AcademicLevel);
      }

      const extractedClos: CourseLearningOutcome[] = (Array.isArray(d.clos) ? d.clos : []).map(
        (c: Record<string, unknown>, idx: number) => {
          const code = String(c.code || `${terms.outcomeCodePrefix}${idx + 1}`).trim();
          const id = String(
            c.id || code.toUpperCase().replace(/[^A-Z0-9_-]/g, '_')
          ).trim();
          return {
            id,
            code,
            officialWording: String(c.officialWording || ''),
            shortDescription: String(c.shortDescription || ''),
            provenance: (c.provenance as CourseLearningOutcome['provenance']) || {
              sourceType: 'syllabus_document',
            },
          };
        }
      );
      setClos(extractedClos);

      const codeToId = new Map<string, string>();
      for (const c of extractedClos) {
        codeToId.set(c.code.trim().toUpperCase(), c.id);
        codeToId.set(c.id.trim().toUpperCase(), c.id);
      }
      const resolveCloIds = (rawList: unknown): string[] => {
        if (!Array.isArray(rawList)) return [];
        return Array.from(
          new Set(
            rawList
              .map((raw) => {
                const key = String(raw || '').trim().toUpperCase();
                return codeToId.get(key) || String(raw || '').trim();
              })
              .filter(Boolean)
          )
        );
      };

      setOutcomeGroups(Array.isArray(d.outcomeGroups) ? d.outcomeGroups : []);
      setProgrammeOutcomes(Array.isArray(d.programmeOutcomes) ? d.programmeOutcomes : []);
      setAlignments(Array.isArray(d.cloPloAlignments) ? d.cloPloAlignments : []);

      // Ensure startWeek & endWeek default safely to 1 (never null or NaN)
      const safeChapters: ChapterItem[] = (Array.isArray(d.chapters) ? d.chapters : []).map(
        (ch: Record<string, unknown>, idx: number) => {
          const sw = Number(ch.startWeek) > 0 ? Number(ch.startWeek) : 1;
          const ew = Number(ch.endWeek) >= sw ? Number(ch.endWeek) : sw;
          return {
            id: String(ch.id || `ch-ai-${Date.now()}-${idx + 1}`),
            chapterNumber: String(ch.chapterNumber || `Chapter ${idx + 1}`),
            title: String(ch.title || ''),
            topics: Array.isArray(ch.topics) ? ch.topics.map(String) : [],
            startWeek: sw,
            endWeek: ew,
            teachingMethods: Array.isArray(ch.teachingMethods)
              ? ch.teachingMethods.map(String)
              : [],
            cloIds: resolveCloIds(ch.cloIds ?? ch.cloCodes),
            status: 'not_started',
          };
        }
      );
      setChapters(safeChapters);

      setPlannedAssessments(
        (Array.isArray(d.plannedAssessments) ? d.plannedAssessments : []).map(
          (a: Record<string, unknown>) => {
            const rawType = String(a.type || 'test').toLowerCase();
            const safeType: AssessmentType = VALID_ASSESSMENT_TYPES.has(rawType)
              ? (rawType as AssessmentType)
              : 'test';
            return {
              name: String(a.name || ''),
              type: safeType,
              academicWeek: Number(a.academicWeek) > 0 ? Number(a.academicWeek) : 1,
              intendedCloIds: resolveCloIds(a.intendedCloIds ?? a.intendedCloCodes),
              courseWeightPercent:
                typeof a.weightPercent === 'number'
                  ? a.weightPercent
                  : typeof a.courseWeightPercent === 'number'
                    ? a.courseWeightPercent
                    : null,
              notes: String(a.notes || ''),
            };
          }
        )
      );

      setGradingWeights(
        (Array.isArray(d.gradingWeights) ? d.gradingWeights : []).map(
          (gw: Record<string, unknown>, idx: number) => ({
            id: String(gw.id || `gw-ai-${idx + 1}`),
            label: String(gw.label || ''),
            weightPercent: typeof gw.weightPercent === 'number' ? gw.weightPercent : null,
            linkedAssessmentIds: [],
            notes: gw.notes ? String(gw.notes) : undefined,
          })
        )
      );
      setGradingScale(Array.isArray(d.gradingScale) ? d.gradingScale : []);
      const incList = Array.isArray(d.inconsistencies) ? d.inconsistencies : [];
      setInconsistencies(incList);
      setProfessorConfirmed(false);
      setMode('editor');
      setActiveTab(incList.length > 0 ? 'warnings' : 'info');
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

  const removeClo = (idx: number) => {
    const target = clos[idx];
    setClos((prev) => prev.filter((_, i) => i !== idx));
    if (target) {
      setAlignments((prev) => prev.filter((a) => a.cloId !== target.id));
      setChapters((prev) =>
        prev.map((ch) => ({ ...ch, cloIds: ch.cloIds.filter((id) => id !== target.id) }))
      );
      setPlannedAssessments((prev) =>
        prev.map((pa) => ({
          ...pa,
          intendedCloIds: pa.intendedCloIds.filter((id) => id !== target.id),
        }))
      );
    }
  };

  const removePlo = (idx: number) => {
    const target = programmeOutcomes[idx];
    setProgrammeOutcomes((prev) => prev.filter((_, i) => i !== idx));
    if (target) {
      setAlignments((prev) => prev.filter((a) => a.programmeOutcomeId !== target.id));
    }
  };

  const toggleChapterClo = (chapterIdx: number, cloId: string) => {
    setChapters((prev) =>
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

  const togglePlannedAssessmentClo = (assIdx: number, cloId: string) => {
    setPlannedAssessments((prev) =>
      prev.map((pa, idx) => {
        if (idx !== assIdx) return pa;
        const has = pa.intendedCloIds.includes(cloId);
        return {
          ...pa,
          intendedCloIds: has
            ? pa.intendedCloIds.filter((id) => id !== cloId)
            : [...pa.intendedCloIds, cloId],
        };
      })
    );
  };

  const handleSaveCourse = async () => {
    setError(null);
    if (!courseCode.trim() || !courseTitle.trim()) {
      setError(`${terms.courseSingular} code and title are required.`);
      setActiveTab('info');
      return;
    }
    if (sourceMethod === 'ai_syllabus_import' && !professorConfirmed) {
      setError(
        `Please confirm that you have reviewed the AI-reconstructed ${terms.syllabusLabel.toLowerCase()} before activating.`
      );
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

      const sanitizedChapters = chapters.map((ch) => {
        const sw = Math.max(1, Number(ch.startWeek) || 1);
        const ew = Math.max(sw, Number(ch.endWeek) || sw);
        return {
          ...ch,
          startWeek: sw,
          endWeek: ew,
        };
      });

      const res = await fetch('/api/academic/courses', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          institutionName,
          institutionType,
          gradeLevel: gradeLevel.trim() || undefined,
          faculty,
          department,
          programme,
          courseCode,
          courseTitle,
          section: section.trim() || terms.sectionPlaceholder,
          academicLevel,
          academicTerm,
          academicYear,
          credits: credits.trim() !== '' ? Number(credits) : null,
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
          chapters: sanitizedChapters,
          gradingWeights: gradingWeights.filter((gw) => gw.label.trim()),
          gradingScale,
          inconsistencies,
          initialAssessments: plannedAssessments.filter((a) => a.name.trim()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Could not create ${terms.courseSingular.toLowerCase()}.`);
      onCreated(data.course);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to save ${terms.courseSingular.toLowerCase()}.`);
    } finally {
      setSaving(false);
    }
  };

  const modalTitle =
    mode === 'choose'
      ? `Create Persistent Academic ${terms.courseSingular}`
      : mode === 'ai_upload'
        ? 'AI Syllabus / Curriculum Import'
        : sourceMethod === 'ai_syllabus_import'
          ? `Review Reconstructed ${terms.syllabusLabel}${uploadedFileName ? ` — ${uploadedFileName}` : ''}`
          : `Manual ${terms.courseSingular} Setup`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-creator-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2
              id="course-creator-modal-title"
              className="font-display font-bold text-lg text-[#1E1B4B] dark:text-white"
            >
              {modalTitle}
            </h2>
            <p className="text-xs text-slate-500">
              Both AI-assisted import and manual entry produce the exact same verified academic schema.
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
            <div
              role="alert"
              className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {mode === 'choose' && (
            <div className="space-y-4">
              {/* University vs K-12 School Adaptive Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-3 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Academic Profile &amp; Terminology:
                </span>
                <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchInstitutionType('university')}
                    className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                      institutionType === 'university'
                        ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    University / Higher Ed (Course · CLO)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchInstitutionType('school')}
                    className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                      institutionType === 'school'
                        ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    K-12 School (Class · Learning Objective)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 py-2">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMethod('ai_syllabus_import');
                    setMode('ai_upload');
                  }}
                  className="text-left p-6 rounded-xl border-2 border-indigo-200 dark:border-indigo-900 hover:border-indigo-600 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-3 cursor-pointer transition-colors"
                >
                  <div className="w-10 h-10 rounded-lg bg-indigo-700 text-white flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    Method A — AI Syllabus / Curriculum Import
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Upload an official PDF, DOCX, or TXT {terms.syllabusLabel.toLowerCase()}. Gemini extracts metadata,
                    verbatim {terms.outcomeCodePrefix}s &amp; standards, weekly units, assessments, and flags source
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
                    Method B — Manual {terms.courseSingular} Setup
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Enter {terms.courseSingular.toLowerCase()} details, {terms.outcomePlural.toLowerCase()}, optional{' '}
                    {terms.programmeOutcomeLabel.toLowerCase()}, weekly schedule, and grading weights directly without AI.
                  </p>
                </button>
              </div>
            </div>
          )}

          {mode === 'ai_upload' && (
            <div className="max-w-xl mx-auto py-8 text-center space-y-4">
              <div className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-800 p-8 space-y-3">
                <Sparkles className="w-8 h-8 text-indigo-600 mx-auto" />
                <h3 className="font-display font-bold text-base">
                  Upload Official {terms.syllabusLabel} (PDF, DOCX, or TXT)
                </h3>
                <p className="text-xs text-slate-500">
                  Official wording of {terms.outcomeCodePrefix}s and {terms.programmeOutcomeShort}s is preserved verbatim.
                  Any missing weights or schedule discrepancies will be flagged in the Warnings tab for your approval.
                </p>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-semibold cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2">
                  <Upload className="w-4 h-4" />
                  {extracting ? 'Analyzing document with Gemini...' : `Select ${terms.syllabusLabel} File`}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    disabled={extracting}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleSyllabusUpload(f);
                      e.target.value = '';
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
                    { id: 'info', label: `1. ${terms.courseSingular} Info` },
                    { id: 'clos', label: `2. ${terms.outcomeCodePrefix}s (${clos.length})` },
                    { id: 'plos', label: `3. ${terms.programmeOutcomeShort}s (${programmeOutcomes.length})` },
                    { id: 'alignment', label: '4. Outcome Alignment' },
                    { id: 'schedule', label: `5. Weekly Schedule (${chapters.length})` },
                    { id: 'assessments', label: `6. Assessments (${plannedAssessments.length})` },
                    { id: 'grading', label: `7. Grading (${gradingWeights.length})` },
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
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Institution Mode:
                    </span>
                    <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                      <button
                        type="button"
                        onClick={() => handleSwitchInstitutionType('university')}
                        className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                          institutionType === 'university'
                            ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        University
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchInstitutionType('school')}
                        className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                          institutionType === 'school'
                            ? 'bg-[#1E1B4B] text-white dark:bg-indigo-600'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        K-12 School
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {terms.courseSingular} Code *
                    </label>
                    <input
                      value={courseCode}
                      onChange={(e) => setCourseCode(e.target.value)}
                      placeholder={`e.g., ${terms.courseCodePlaceholder}`}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {terms.courseSingular} Title *
                    </label>
                    <input
                      value={courseTitle}
                      onChange={(e) => setCourseTitle(e.target.value)}
                      placeholder={`e.g., ${terms.courseTitlePlaceholder}`}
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
                    <label className="block text-xs font-semibold mb-1">Section / Homeroom</label>
                    <input
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      placeholder={terms.sectionPlaceholder}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {terms.facultyOrDivisionLabel}
                    </label>
                    <input
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {terms.departmentOrSubjectLabel}
                    </label>
                    <input
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Academic Level</label>
                    <select
                      value={academicLevel}
                      onChange={(e) => setAcademicLevel(e.target.value as AcademicLevel)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {ACADEMIC_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Academic Term</label>
                    <input
                      value={academicTerm}
                      onChange={(e) => setAcademicTerm(e.target.value)}
                      placeholder={terms.termPlaceholder}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  {terms.showGradeLevelField && (
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Grade Level (K-12)
                      </label>
                      <input
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        placeholder="e.g., Grade 8 or Year 10"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Credits {terms.showCreditsField ? '' : '(opt)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={credits}
                        onChange={(e) => setCredits(e.target.value)}
                        placeholder={terms.showCreditsField ? '3' : 'Optional'}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Total Weeks</label>
                      <input
                        type="number"
                        min={1}
                        max={52}
                        value={totalWeeks}
                        onChange={(e) =>
                          setTotalWeeks(Number(e.target.value) || terms.defaultTotalWeeks)
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Passing Grade</label>
                      <input
                        value={passingGrade}
                        onChange={(e) => setPassingGrade(e.target.value)}
                        placeholder="e.g., 60%"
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
                    <label className="block text-xs font-semibold mb-1">
                      {terms.courseSingular} Description
                    </label>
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
                      Preserve exact official {terms.outcomeCodePrefix} wording; add a concise label for dashboard display.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setClos((prev) => {
                          let num = prev.length + 1;
                          let nextCode = `${terms.outcomeCodePrefix}${num}`;
                          while (prev.some((x) => x.id === nextCode || x.code === nextCode)) {
                            num += 1;
                            nextCode = `${terms.outcomeCodePrefix}${num}`;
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
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add {terms.outcomeCodePrefix}
                    </button>
                  </div>
                  {clos.map((c, idx) => (
                    <div
                      key={c.id + idx}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs items-center"
                    >
                      <input
                        value={c.code}
                        onChange={(e) => {
                          const val = e.target.value;
                          setClos((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    code: val,
                                    id: val.trim()
                                      ? val.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_')
                                      : x.id,
                                  }
                                : x
                            )
                          );
                        }}
                        placeholder={`${terms.outcomeCodePrefix}1`}
                        className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                      <input
                        value={c.officialWording}
                        onChange={(e) =>
                          setClos((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, officialWording: e.target.value } : x
                            )
                          )
                        }
                        placeholder={`Exact official ${terms.outcomeCodePrefix} wording`}
                        className="sm:col-span-6 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <input
                        value={c.shortDescription}
                        onChange={(e) =>
                          setClos((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, shortDescription: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Short dashboard label"
                        className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          aria-label={`Delete ${c.code || 'outcome'}`}
                          onClick={() => removeClo(idx)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'plos' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Optional. Distinct outcome groups keep duplicate display codes separate.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const gid = outcomeGroups[0]?.id || 'DEFAULT_PLO';
                        const prefix = institutionType === 'school' ? 'STD' : 'PLO';
                        setProgrammeOutcomes((prev) => [
                          ...prev,
                          {
                            id: `${gid}_${prefix}${prev.length + 1}_${Date.now().toString(36).toUpperCase()}`,
                            groupId: gid,
                            displayCode: `${prefix}${prev.length + 1}`,
                            officialWording: '',
                            shortDescription: '',
                            provenance: { sourceType: 'professor_manual' },
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add {terms.programmeOutcomeShort}
                    </button>
                  </div>
                  {programmeOutcomes.map((po, idx) => (
                    <div
                      key={po.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs items-center"
                    >
                      <span className="sm:col-span-3 font-mono text-[11px] px-2 py-1.5 rounded bg-slate-100 dark:bg-slate-800 truncate">
                        {po.id}
                      </span>
                      <input
                        value={po.displayCode}
                        onChange={(e) =>
                          setProgrammeOutcomes((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, displayCode: e.target.value } : x
                            )
                          )
                        }
                        className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                      <input
                        value={po.officialWording}
                        onChange={(e) =>
                          setProgrammeOutcomes((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, officialWording: e.target.value } : x
                            )
                          )
                        }
                        placeholder={`Verbatim ${terms.programmeOutcomeShort} wording`}
                        className="sm:col-span-6 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          aria-label={`Delete ${po.displayCode}`}
                          onClick={() => removePlo(idx)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'alignment' && (
                <div className="overflow-x-auto">
                  {programmeOutcomes.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Add {terms.programmeOutcomeShort}s in Tab 3 to edit the alignment matrix (optional).
                    </p>
                  ) : (
                    <table className="w-full text-xs border border-slate-200 dark:border-slate-800">
                      <thead className="bg-slate-50 dark:bg-slate-800/60">
                        <tr>
                          <th className="p-2 text-left">{terms.outcomeCodePrefix}</th>
                          {programmeOutcomes.map((po) => (
                            <th key={po.id} className="p-2 text-center font-mono">
                              <div>{po.displayCode}</div>
                              <div className="text-[10px] font-normal text-slate-400">
                                {po.groupId.slice(0, 10)}
                              </div>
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
                      setChapters((prev) => {
                        const lastEnd = prev[prev.length - 1]?.endWeek ?? 0;
                        const sw = Math.min(totalWeeks, lastEnd + 1);
                        return [
                          ...prev,
                          {
                            id: `ch-man-${Date.now()}-${prev.length + 1}`,
                            chapterNumber: `Chapter ${prev.length + 1}`,
                            title: '',
                            topics: [],
                            startWeek: sw,
                            endWeek: Math.min(totalWeeks, sw + 1),
                            teachingMethods: [],
                            cloIds: [],
                            status: 'not_started',
                          },
                        ];
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Chapter / Teaching Unit
                  </button>
                  {chapters.map((ch, idx) => (
                    <div
                      key={ch.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          value={ch.chapterNumber}
                          onChange={(e) =>
                            setChapters((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, chapterNumber: e.target.value } : x
                              )
                            )
                          }
                          className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          value={ch.title}
                          onChange={(e) =>
                            setChapters((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                            )
                          }
                          placeholder="Chapter / Unit title"
                          className="sm:col-span-4 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          type="number"
                          min={1}
                          max={totalWeeks}
                          value={ch.startWeek}
                          onChange={(e) =>
                            setChapters((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, startWeek: Number(e.target.value) || 1 } : x
                              )
                            )
                          }
                          className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                          placeholder="Start Wk"
                        />
                        <input
                          type="number"
                          min={1}
                          max={totalWeeks}
                          value={ch.endWeek}
                          onChange={(e) =>
                            setChapters((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, endWeek: Number(e.target.value) || 1 } : x
                              )
                            )
                          }
                          className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                          placeholder="End Wk"
                        />
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            aria-label={`Delete ${ch.chapterNumber}`}
                            onClick={() => setChapters((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {clos.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 font-medium mr-1">
                            Linked {terms.outcomeCodePrefix}s:
                          </span>
                          {clos.map((c) => {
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
              )}

              {activeTab === 'assessments' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPlannedAssessments((prev) => [
                        ...prev,
                        {
                          name: `Assessment ${prev.length + 1}`,
                          type: 'test',
                          academicWeek: Math.min(totalWeeks, 6),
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
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          value={pa.name}
                          onChange={(e) =>
                            setPlannedAssessments((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                            )
                          }
                          placeholder="Assessment name"
                          className="sm:col-span-4 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <select
                          value={pa.type}
                          onChange={(e) =>
                            setPlannedAssessments((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, type: e.target.value as AssessmentType } : x
                              )
                            )
                          }
                          className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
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
                          max={totalWeeks}
                          value={pa.academicWeek}
                          onChange={(e) =>
                            setPlannedAssessments((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? { ...x, academicWeek: Number(e.target.value) || 1 }
                                  : x
                              )
                            )
                          }
                          className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                          placeholder="Week"
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={pa.courseWeightPercent ?? ''}
                          onChange={(e) =>
                            setPlannedAssessments((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      courseWeightPercent:
                                        e.target.value === '' ? null : Number(e.target.value),
                                    }
                                  : x
                              )
                            )
                          }
                          className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                          placeholder="Weight %"
                        />
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            aria-label={`Delete ${pa.name || 'assessment'}`}
                            onClick={() =>
                              setPlannedAssessments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {clos.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 font-medium mr-1">
                            Intended {terms.outcomeCodePrefix}s:
                          </span>
                          {clos.map((c) => {
                            const linked = pa.intendedCloIds.includes(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => togglePlannedAssessmentClo(idx, c.id)}
                                className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border cursor-pointer ${
                                  linked
                                    ? 'bg-indigo-600 text-white border-indigo-600'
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
              )}

              {activeTab === 'grading' && (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-slate-500">
                      Grading components (leave Weight % blank if unstated rather than inventing weights):
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setGradingWeights((prev) => [
                          ...prev,
                          {
                            id: `gw-man-${Date.now()}-${prev.length + 1}`,
                            label: '',
                            weightPercent: null,
                            linkedAssessmentIds: [],
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Component
                    </button>
                  </div>
                  {gradingWeights.map((gw, idx) => (
                    <div
                      key={gw.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <input
                        value={gw.label}
                        onChange={(e) =>
                          setGradingWeights((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                          )
                        }
                        placeholder="Component label (e.g., Midterm Exam)"
                        className="sm:col-span-5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        value={gw.weightPercent ?? ''}
                        onChange={(e) =>
                          setGradingWeights((prev) =>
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
                        placeholder="Weight % (blank if unstated)"
                        className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                      <input
                        value={gw.notes ?? ''}
                        onChange={(e) =>
                          setGradingWeights((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, notes: e.target.value } : x))
                          )
                        }
                        placeholder="Notes (optional)"
                        className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          aria-label={`Delete ${gw.label || 'component'}`}
                          onClick={() =>
                            setGradingWeights((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
                    <strong>{terms.educatorSingular} Approval Gate:</strong> I have reviewed the extracted{' '}
                    {terms.syllabusLabel.toLowerCase()} structure, verified official outcome wording, and approve
                    activating this {terms.courseSingular.toLowerCase()}.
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
              {saving ? `Activating ${terms.courseSingular}...` : `Approve & Activate ${terms.courseSingular}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
