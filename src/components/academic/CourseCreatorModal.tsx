import React, { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Callout, DataFrame, EmptyState, Overline, SectionCard, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input, Textarea } from '../../design/ui/Input';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';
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


/** Purely presentational: labelled form field. */
function Field({
  label,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn('block min-w-0 space-y-1.5', className)}>
      <span className="block text-[13px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="block text-xs leading-5 text-faint">{hint}</span>}
    </label>
  );
}

/** Purely presentational: one step of the creation flow shown in the header. */
function FlowStep({ n, label, state }: { n: number; label: string; state: 'done' | 'current' | 'todo' }) {
  return (
    <li className="flex min-w-0 items-center gap-2" aria-current={state === 'current' ? 'step' : undefined}>
      <span
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
          state === 'done' && 'bg-attained-soft text-attained',
          state === 'current' && 'bg-accent text-accent-fg',
          state === 'todo' && 'border border-line-strong text-faint',
        )}
      >
        {state === 'done' ? <Check className="size-3.5" aria-hidden /> : n}
      </span>
      <span className={cn('truncate text-[13px] font-medium', state === 'todo' ? 'text-faint' : 'text-ink')}>{label}</span>
    </li>
  );
}

const ROW_CARD = 'rounded-control border border-line bg-surface p-3.5';

export const CourseCreatorModal: React.FC<CourseCreatorModalProps> = ({
  onClose,
  onCreated,
  getAuthHeaders,
}) => {
  const t = useT();
  // Escape closes the dialog, as with every other dialog in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const [mode, setMode] = useState<'choose' | 'ai_upload' | 'editor'>('choose');
  const [sourceMethod, setSourceMethod] = useState<'ai_syllabus_import' | 'manual'>('manual');
  const [activeTab, setActiveTab] = useState<ReviewTab>('info');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // Structured editable state (identical for Method A & Method B)
  const [institutionName, setInstitutionName] = useState('Université La Sagesse');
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


  const reviewTabs: Array<{ value: ReviewTab; label: string; count?: number }> = [
    { value: 'info', label: t('Course Info') },
    { value: 'clos', label: t('CLOs'), count: clos.length },
    { value: 'plos', label: t('SO/PLOs'), count: programmeOutcomes.length },
    { value: 'alignment', label: t('Outcome Alignment') },
    { value: 'schedule', label: t('Weekly Schedule'), count: chapters.length },
    { value: 'assessments', label: t('Assessments'), count: plannedAssessments.length },
    { value: 'grading', label: t('Grading') },
    { value: 'warnings', label: t('Warnings'), count: inconsistencies.length },
  ];
  const tabIndex = reviewTabs.findIndex((x) => x.value === activeTab);
  const flowIndex = mode === 'choose' ? 0 : mode === 'ai_upload' ? (extracting ? 2 : 1) : 3;
  const flowSteps = [t('Choose method'), t('Upload syllabus'), t('AI extraction'), t('Review & approve')];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-scrim p-2 backdrop-blur-xs sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="course-creator-title"
        className="flex h-[min(940px,calc(100dvh-16px))] w-full max-w-6xl flex-col overflow-hidden rounded-[20px] border border-line bg-surface text-ink shadow-float sm:h-[min(940px,calc(100dvh-32px))]"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-line">
          <div className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-start gap-3">
              <span aria-hidden className="mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text sm:flex">
                {sourceMethod === 'ai_syllabus_import' || mode === 'ai_upload' ? <Sparkles className="size-[18px]" /> : <FileText className="size-[18px]" />}
              </span>
              <div className="min-w-0">
                <Overline>{t('New course')}</Overline>
                <h2 id="course-creator-title" className="m-0 mt-0.5 truncate text-lg leading-7 font-semibold text-ink">
                  {mode === 'choose'
                    ? t('Create Persistent Academic Course')
                    : sourceMethod === 'ai_syllabus_import'
                      ? `${t('Review Reconstructed Syllabus')}${uploadedFileName ? ` — ${uploadedFileName}` : ''}`
                      : t('Manual Course & Syllabus Setup')}
                </h2>
                <p className="m-0 mt-0.5 text-[13px] leading-5 text-muted">
                  {t('Both AI-assisted syllabus import and manual entry produce the exact same course schema.')}
                </p>
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('Close modal')}>
              <X aria-hidden />
            </Button>
          </div>
          {(mode !== 'editor' || sourceMethod === 'ai_syllabus_import') && (
            <ol className="m-0 hidden list-none grid-cols-4 gap-3 px-6 pb-4 md:grid" aria-label={t('Course creation steps')}>
              {flowSteps.map((label, i) => (
                <FlowStep key={label} n={i + 1} label={label} state={i < flowIndex ? 'done' : i === flowIndex ? 'current' : 'todo'} />
              ))}
            </ol>
          )}
          {mode === 'editor' && (
            <Tabs
              items={reviewTabs.map((x, i) => ({ value: x.value, label: `${i + 1}. ${x.label}`, count: x.count }))}
              value={activeTab}
              onChange={(v) => setActiveTab(v)}
              label={t('Syllabus review sections')}
              size="sm"
              className="px-4 sm:px-5"
            />
          )}
        </div>

        {/* Body */}
        <div className="scroll-thin flex-1 overflow-y-auto bg-page px-4 py-5 sm:px-6">
          {mode === 'choose' && (
            <div className="mx-auto grid max-w-4xl grid-cols-1 gap-4 py-2 md:grid-cols-2 md:py-6">
              <button
                type="button"
                onClick={() => setMode('ai_upload')}
                className="group flex cursor-pointer flex-col gap-4 rounded-card border border-line bg-surface p-6 text-left shadow-raise transition-[border-color,box-shadow] duration-150 hover:border-accent hover:shadow-float"
              >
                <div className="flex items-center justify-between">
                  <span className="hidden size-11 items-center justify-center rounded-[12px] bg-accent text-accent-fg">
                    <Upload className="size-5" aria-hidden />
                  </span>
                  <Badge tone="accent">
                    <Sparkles aria-hidden />
                    {t('Recommended')}
                  </Badge>
                </div>
                <div className="space-y-1.5">
                  <Overline>{t('Method A')}</Overline>
                  <h3 className="m-0 text-base font-semibold text-ink">{t('AI-Assisted Syllabus Import')}</h3>
                  <p className="m-0 text-[13px] leading-6 text-muted">
                    {t('Upload an official PDF or DOCX syllabus. Gemini extracts metadata, verbatim CLOs & grouped PLOs, alignment matrix, weekly chapters, assessments, and flags source conflicts for your confirmation.')}
                  </p>
                </div>
                <span className="mt-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent-text">
                  {t('Upload a syllabus')}
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSourceMethod('manual');
                  setMode('editor');
                }}
                className="group flex cursor-pointer flex-col gap-4 rounded-card border border-line bg-surface p-6 text-left shadow-raise transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-float"
              >
                <span className="hidden size-11 items-center justify-center rounded-[12px] bg-subtle text-ink">
                  <FileText className="size-5" aria-hidden />
                </span>
                <div className="space-y-1.5">
                  <Overline>{t('Method B')}</Overline>
                  <h3 className="m-0 text-base font-semibold text-ink">{t('Manual Course Creation')}</h3>
                  <p className="m-0 text-[13px] leading-6 text-muted">
                    {t('Enter course details, learning outcomes, optional programme outcomes (suitable for universities or schools), weekly schedule, and grading weights directly without AI.')}
                  </p>
                </div>
                <span className="mt-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  {t('Start from scratch')}
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
                </span>
              </button>
            </div>
          )}

          {mode === 'ai_upload' && (
            <div className="mx-auto max-w-2xl space-y-4 py-2 md:py-6">
              <label
                aria-busy={extracting}
                className={cn(
                  'flex flex-col items-center gap-4 rounded-card border-2 border-dashed bg-surface px-6 py-10 text-center transition-colors duration-150 focus-within:border-accent',
                  extracting ? 'cursor-progress border-accent' : 'cursor-pointer border-line-strong hover:border-accent hover:bg-accent-soft/40',
                )}
              >
                <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent-text">
                  {extracting ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Sparkles className="size-6" aria-hidden />}
                </span>
                <div className="space-y-1.5">
                  <h3 className="m-0 text-base font-semibold text-ink">
                    {t('Upload Official Course Syllabus (PDF, DOCX, or TXT)')}
                  </h3>
                  <p className="m-0 mx-auto max-w-md text-[13px] leading-6 text-muted">
                    {t('Official wording of CLOs and SOs/PLOs is preserved verbatim. Any missing weights or schedule discrepancies will be flagged in the Warnings tab for your approval.')}
                  </p>
                </div>
                <span
                  className={cn(
                    'inline-flex h-10 items-center gap-2 rounded-control px-4 text-sm font-semibold',
                    extracting ? 'bg-subtle text-muted' : 'bg-accent text-accent-fg',
                  )}
                >
                  {extracting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
                  {extracting ? t('Analyzing syllabus with Gemini...') : t('Select Syllabus File')}
                </span>
                <span className="text-xs text-faint">{t('Accepted formats: .pdf, .docx, .txt')}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  disabled={extracting}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleSyllabusUpload(f);
                  }}
                />
              </label>

              {extracting && (
                <SectionCard title={t('AI extraction in progress')} description={t('This usually takes under a minute. Keep this window open.')}>
                  <div role="status" aria-live="polite" className="space-y-3">
                    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                      <div className="absolute inset-y-0 left-0 w-1/3 animate-pulse rounded-full bg-accent" />
                    </div>
                    <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                      {[
                        t('Reading course metadata'),
                        t('Preserving verbatim CLO and PLO wording'),
                        t('Reconstructing the alignment matrix'),
                        t('Flagging source inconsistencies'),
                      ].map((label) => (
                        <li key={label} className="flex items-center gap-2 text-[13px] text-muted">
                          <Loader2 className="size-3.5 shrink-0 animate-spin text-accent-text" aria-hidden />
                          {label}
                        </li>
                      ))}
                    </ul>
                  </div>
                </SectionCard>
              )}
            </div>
          )}

          {mode === 'editor' && (
            <div className="mx-auto max-w-5xl space-y-5">
              {activeTab === 'info' && (
                <SectionCard title={t('Course Info')} description={t('Official course metadata. Fields marked * are required.')}>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={`${t('Course Code')} *`}>
                      <Input
                        value={courseCode}
                        onChange={(e) => setCourseCode(e.target.value)}
                        placeholder={t('e.g., MGT 440 or CS 201')}
                      />
                    </Field>
                    <Field label={`${t('Course Title')} *`}>
                      <Input
                        value={courseTitle}
                        onChange={(e) => setCourseTitle(e.target.value)}
                        placeholder={t('e.g., Entrepreneurship')}
                      />
                    </Field>
                    <Field label={t('Institution')}>
                      <Input value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} />
                    </Field>
                    <Field label={t('Faculty / School')}>
                      <Input value={faculty} onChange={(e) => setFaculty(e.target.value)} />
                    </Field>
                    <Field label={t('Department')}>
                      <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
                    </Field>
                    <Field label={t('Academic Term')}>
                      <Input value={academicTerm} onChange={(e) => setAcademicTerm(e.target.value)} />
                    </Field>
                    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
                      <Field label={t('Credits')}>
                        <Input value={credits} onChange={(e) => setCredits(e.target.value)} />
                      </Field>
                      <Field label={t('Weeks')}>
                        <Input
                          type="number"
                          min={1}
                          max={52}
                          value={totalWeeks}
                          onChange={(e) => setTotalWeeks(Number(e.target.value) || 15)}
                        />
                      </Field>
                      <Field label={t('Passing Grade')}>
                        <Input
                          value={passingGrade}
                          onChange={(e) => setPassingGrade(e.target.value)}
                          placeholder={t('e.g., D (60)')}
                        />
                      </Field>
                    </div>
                    <Field label={t('Prerequisites')}>
                      <Input value={prerequisites} onChange={(e) => setPrerequisites(e.target.value)} />
                    </Field>
                    <Field label={t('Course Description')} className="sm:col-span-2">
                      <Textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </Field>
                  </div>
                </SectionCard>
              )}

              {activeTab === 'clos' && (
                <SectionCard
                  title={t('Course Learning Outcomes')}
                  description={t('Preserve exact official CLO wording from the syllabus; add a concise label for dashboard display.')}
                  actions={
                    <Button
                      variant="outline"
                      size="sm"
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
                    >
                      <Plus aria-hidden /> {t('Add CLO')}
                    </Button>
                  }
                >
                  <div className="space-y-3">
                    {clos.map((c, idx) => (
                      <div key={c.id + idx} className={cn(ROW_CARD, 'grid grid-cols-1 gap-3 sm:grid-cols-12')}>
                        <Field label={t('Code')} className="sm:col-span-2">
                          <Input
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
                            className="font-mono"
                          />
                        </Field>
                        <Field label={t('Official wording')} className="sm:col-span-6">
                          <Input
                            value={c.officialWording}
                            onChange={(e) =>
                              setClos((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, officialWording: e.target.value } : x))
                              )
                            }
                            placeholder={t('Exact official CLO wording')}
                          />
                        </Field>
                        <Field label={t('Dashboard label')} className="sm:col-span-4">
                          <Input
                            value={c.shortDescription}
                            onChange={(e) =>
                              setClos((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, shortDescription: e.target.value } : x))
                              )
                            }
                            placeholder={t('Short dashboard label')}
                          />
                        </Field>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}

              {activeTab === 'plos' && (
                <SectionCard
                  title={t('Programme Outcomes (SO/PLO)')}
                  description={t('Optional for school courses. Distinct outcome groups keep duplicate display codes (e.g., Common PLO1 vs Concentration PLO1) separate.')}
                  actions={
                    <Button
                      variant="outline"
                      size="sm"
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
                    >
                      <Plus aria-hidden /> {t('Add SO/PLO')}
                    </Button>
                  }
                >
                  {programmeOutcomes.length === 0 ? (
                    <EmptyState
                      title={t('No programme outcomes yet')}
                      description={t('Add SO/PLOs to map course outcomes to programme-level goals.')}
                    />
                  ) : (
                    <div className="space-y-3">
                      {programmeOutcomes.map((po, idx) => (
                        <div key={po.id} className={cn(ROW_CARD, 'grid grid-cols-1 gap-3 sm:grid-cols-12')}>
                          <div className="min-w-0 space-y-1.5 sm:col-span-3">
                            <span className="block text-[13px] font-medium text-ink">{t('Internal ID')}</span>
                            <span className="flex h-9 items-center truncate rounded-control bg-subtle px-3 font-mono text-xs text-muted">
                              {po.id}
                            </span>
                          </div>
                          <Field label={t('Display code')} className="sm:col-span-2">
                            <Input
                              value={po.displayCode}
                              onChange={(e) =>
                                setProgrammeOutcomes((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, displayCode: e.target.value } : x))
                                )
                              }
                              className="font-mono"
                            />
                          </Field>
                          <Field label={t('Official wording')} className="sm:col-span-7">
                            <Input
                              value={po.officialWording}
                              onChange={(e) =>
                                setProgrammeOutcomes((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, officialWording: e.target.value } : x))
                                )
                              }
                              placeholder={t('Verbatim SO/PLO wording')}
                            />
                          </Field>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              )}

              {activeTab === 'alignment' && (
                <SectionCard
                  title={t('CLO–PLO Alignment Matrix')}
                  description={t('Click a cell to toggle alignment')}
                  padded={programmeOutcomes.length === 0}
                >
                  {programmeOutcomes.length === 0 ? (
                    <EmptyState
                      title={t('No programme outcomes to align')}
                      description={t('Add SO/PLOs in Tab 3 to edit the CLO–PLO alignment matrix (optional for school courses).')}
                    />
                  ) : (
                    <DataFrame className="rounded-none border-0" label={t('CLO–PLO Alignment Matrix')}>
                      <table className="w-full border-separate border-spacing-0 text-[13px]">
                        <thead>
                          <tr>
                            <th className="sticky left-0 z-10 border-b border-line bg-subtle px-4 py-2.5 text-left text-xs font-semibold text-muted">
                              {t('CLO')}
                            </th>
                            {programmeOutcomes.map((po) => (
                              <th
                                key={po.id}
                                title={`${po.id}: ${po.officialWording}`}
                                className="min-w-[56px] border-b border-l border-line bg-subtle px-1.5 py-2 text-center font-mono text-[11px] font-semibold text-muted"
                              >
                                <div className="text-ink">{po.displayCode}</div>
                                <div className="text-[10px] font-normal text-faint">{po.groupId.slice(0, 10)}</div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {clos.map((clo) => (
                            <tr key={clo.id} className="group">
                              <th
                                scope="row"
                                title={clo.officialWording}
                                className="sticky left-0 z-10 border-b border-line bg-surface px-4 py-1.5 text-left font-mono text-xs font-semibold whitespace-nowrap text-accent-text group-hover:bg-hover"
                              >
                                {clo.code}
                              </th>
                              {programmeOutcomes.map((po) => {
                                const checked = alignments.some(
                                  (a) => a.cloId === clo.id && a.programmeOutcomeId === po.id
                                );
                                return (
                                  <td key={po.id} className="border-b border-l border-line p-1 text-center group-hover:bg-hover/60">
                                    <button
                                      type="button"
                                      onClick={() => toggleAlignmentCell(clo.id, po.id)}
                                      aria-pressed={checked}
                                      aria-label={t('{clo} aligned to {po}', { clo: clo.code, po: po.id })}
                                      className={cn(
                                        'inline-flex size-8 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color,border-color,transform] duration-120 active:scale-95',
                                        checked
                                          ? 'bg-accent text-accent-fg shadow-raise hover:bg-accent-hover'
                                          : 'border border-dashed border-line-strong text-transparent hover:border-accent hover:bg-accent-soft hover:text-accent-text',
                                      )}
                                    >
                                      <Check className="size-4" aria-hidden />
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
              )}

              {activeTab === 'schedule' && (
                <SectionCard
                  title={t('Weekly Schedule')}
                  description={t('Chapters or teaching units with the weeks they cover.')}
                  actions={
                    <Button
                      variant="outline"
                      size="sm"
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
                    >
                      <Plus aria-hidden /> {t('Add Chapter / Teaching Unit')}
                    </Button>
                  }
                >
                  {chapters.length === 0 ? (
                    <EmptyState title={t('No chapters yet')} description={t('Add the first chapter or teaching unit of the course.')} />
                  ) : (
                    <div className="space-y-3">
                      {chapters.map((ch, idx) => (
                        <div key={ch.id} className={cn(ROW_CARD, 'grid grid-cols-2 gap-3 sm:grid-cols-12')}>
                          <Field label={t('Chapter')} className="col-span-2 sm:col-span-3">
                            <Input
                              value={ch.chapterNumber}
                              onChange={(e) =>
                                setChapters((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, chapterNumber: e.target.value } : x))
                                )
                              }
                            />
                          </Field>
                          <Field label={t('Title')} className="col-span-2 sm:col-span-5">
                            <Input
                              value={ch.title}
                              onChange={(e) =>
                                setChapters((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                                )
                              }
                              placeholder={t('Chapter title')}
                            />
                          </Field>
                          <Field label={t('Start week')} className="sm:col-span-2">
                            <Input
                              type="number"
                              value={ch.startWeek}
                              onChange={(e) =>
                                setChapters((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, startWeek: Number(e.target.value) || 1 } : x))
                                )
                              }
                            />
                          </Field>
                          <Field label={t('End week')} className="sm:col-span-2">
                            <Input
                              type="number"
                              value={ch.endWeek}
                              onChange={(e) =>
                                setChapters((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, endWeek: Number(e.target.value) || 1 } : x))
                                )
                              }
                            />
                          </Field>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              )}

              {activeTab === 'assessments' && (
                <SectionCard
                  title={t('Planned Assessments')}
                  description={t('Leave the weight blank when the syllabus does not state it.')}
                  actions={
                    <Button
                      variant="outline"
                      size="sm"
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
                    >
                      <Plus aria-hidden /> {t('Add Planned Assessment')}
                    </Button>
                  }
                >
                  {plannedAssessments.length === 0 ? (
                    <EmptyState title={t('No planned assessments')} description={t('Add tests, projects or exams planned in the syllabus.')} />
                  ) : (
                    <div className="space-y-3">
                      {plannedAssessments.map((pa, idx) => (
                        <div key={idx} className={cn(ROW_CARD, 'grid grid-cols-2 gap-3 sm:grid-cols-12')}>
                          <Field label={t('Assessment name')} className="col-span-2 sm:col-span-6">
                            <Input
                              value={pa.name}
                              onChange={(e) =>
                                setPlannedAssessments((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                                )
                              }
                            />
                          </Field>
                          <Field label={t('Week')} className="sm:col-span-3">
                            <Input
                              type="number"
                              value={pa.academicWeek}
                              onChange={(e) =>
                                setPlannedAssessments((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, academicWeek: Number(e.target.value) || 1 } : x))
                                )
                              }
                            />
                          </Field>
                          <Field label={t('Weight %')} className="sm:col-span-3">
                            <Input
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
                              placeholder={t('Blank if unstated')}
                            />
                          </Field>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              )}

              {activeTab === 'grading' && (
                <SectionCard
                  title={t('Grading')}
                  description={t('Recorded grading components from syllabus (unstated weights remain blank rather than invented):')}
                  padded={gradingWeights.length === 0}
                >
                  {gradingWeights.length === 0 ? (
                    <EmptyState title={t('No grading components recorded')} />
                  ) : (
                    <DataFrame className="rounded-none border-0" label={t('Grading components')}>
                      <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                        <thead>
                          <tr>
                            <th scope="col" className="border-b border-line bg-subtle px-5 py-2.5 text-xs font-semibold text-muted">
                              {t('Component')}
                            </th>
                            <th scope="col" className="border-b border-line bg-subtle px-5 py-2.5 text-right text-xs font-semibold text-muted">
                              {t('Weight')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {gradingWeights.map((gw) => (
                            <tr key={gw.id} className="hover:bg-hover">
                              <td className="border-b border-line px-5 py-2.5 text-ink">{gw.label}</td>
                              <td className="border-b border-line px-5 py-2.5 text-right">
                                {gw.weightPercent !== null ? (
                                  <span className="font-mono font-semibold text-ink tabular-nums">{`${gw.weightPercent}%`}</span>
                                ) : (
                                  <Badge tone="partial" size="sm">{t('Unstated')}</Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </DataFrame>
                  )}
                </SectionCard>
              )}

              {activeTab === 'warnings' && (
                <SectionCard
                  title={t('Source Warnings')}
                  description={t('Conflicts, gaps and ambiguities found in the source syllabus. Review each before approving.')}
                >
                  <div className="space-y-3">
                    {inconsistencies.length === 0 ? (
                      <Callout tone="attained" icon={<CheckCircle2 />} title={t('No source inconsistencies flagged.')} />
                    ) : (
                      inconsistencies.map((inc) => (
                        <Callout
                          key={inc.id}
                          tone={inc.severity === 'conflict' ? 'gap' : 'partial'}
                          icon={<AlertTriangle />}
                          title={inc.summary}
                        >
                          <p className="m-0">{inc.details}</p>
                          {inc.sourceRef && (
                            <p className="m-0 mt-1 text-xs text-faint">{t('Source: {ref}', { ref: inc.sourceRef })}</p>
                          )}
                        </Callout>
                      ))
                    )}
                  </div>
                </SectionCard>
              )}

              {sourceMethod === 'ai_syllabus_import' && (
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-card border px-4 py-3.5 transition-colors',
                    professorConfirmed ? 'border-attained/25 bg-attained-soft' : 'border-accent/20 bg-accent-soft',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={professorConfirmed}
                    onChange={(e) => setProfessorConfirmed(e.target.checked)}
                    className="mt-1 size-4 shrink-0 accent-[var(--ui-accent)]"
                  />
                  <span className="min-w-0 text-[13px] leading-6 text-muted">
                    <span className="flex items-center gap-1.5 font-semibold text-ink">
                      <ShieldCheck className="size-4 text-accent-text" aria-hidden />
                      {t('Professor Approval Gate:')}
                    </span>
                    {t('I have reviewed the extracted syllabus structure, verified official learning outcome wording, and approve activating this syllabus version.')}
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        {/* Sticky footer */}
        <div className="shrink-0 space-y-3 border-t border-line bg-surface px-4 py-3 sm:px-6">
          {error && (
            <Callout tone="gap" icon={<AlertTriangle />}>
              {error}
            </Callout>
          )}
          {mode === 'ai_upload' && (
            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => setMode('choose')} disabled={extracting}>
                <ArrowLeft aria-hidden />
                {t('Back to creation options')}
              </Button>
            </div>
          )}
          {mode === 'choose' && (
            <div className="flex items-center justify-between gap-3">
              <p className="m-0 hidden text-xs text-faint sm:block">{t('Choose how to start. You can review everything before activation.')}</p>
              <Button variant="outline" onClick={onClose} className="ml-auto">
                {t('Cancel')}
              </Button>
            </div>
          )}
          {mode === 'editor' && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={tabIndex <= 0}
                  onClick={() => setActiveTab(reviewTabs[Math.max(0, tabIndex - 1)].value)}
                >
                  <ArrowLeft aria-hidden />
                  {t('Back')}
                </Button>
                <span className="text-xs text-faint tabular-nums">
                  {t('Section {n} of {total}', { n: tabIndex + 1, total: reviewTabs.length })}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={tabIndex >= reviewTabs.length - 1}
                  onClick={() => setActiveTab(reviewTabs[Math.min(reviewTabs.length - 1, tabIndex + 1)].value)}
                >
                  {t('Next')}
                  <ArrowRight aria-hidden />
                </Button>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button variant="outline" onClick={onClose}>
                  {t('Cancel')}
                </Button>
                <Button variant="primary" onClick={handleSaveCourse} disabled={saving}>
                  {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check aria-hidden />}
                  {saving ? t('Activating Course...') : t('Approve & Activate Course')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
