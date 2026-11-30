import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { MathText } from '../MathText';
import { Callout, Overline, PageHeader, SectionCard, SelectField, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input, Textarea } from '../../design/ui/Input';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';
import type {
  AnswerOption,
  ClassroomSession,
  DiagnosticQuestion,
  DifficultyLevel,
  EducationalLevel,
  QuestionType,
} from '../../types/domain';

interface AssessmentCreatorPanelProps {
  activeSession: ClassroomSession | null;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onSaveQuestion: (question: DiagnosticQuestion, addToSession: boolean) => Promise<void>;
}

const EDUCATIONAL_LEVELS: EducationalLevel[] = [
  'Primary school',
  'Middle school',
  'Secondary school',
  'University',
  'Vocational training',
  'Other',
];

const SUBJECT_SUGGESTIONS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'History',
  'Economics',
  'Literature',
];

function createEmptyManualOptions(): AnswerOption[] {
  return [
    {
      id: 'opt-a',
      text: '',
      isCorrect: true,
      diagnosticStatus: 'correct',
      misconceptionId: null,
      reasoningPathway: 'Correct conceptual pathway.',
      diagnosticRelevance: 'none',
      suggestedIntervention: '',
    },
    {
      id: 'opt-b',
      text: '',
      isCorrect: false,
      diagnosticStatus: 'diagnostic',
      misconceptionId: '',
      reasoningPathway: '',
      diagnosticRelevance: 'high',
      suggestedIntervention: '',
    },
    {
      id: 'opt-c',
      text: '',
      isCorrect: false,
      diagnosticStatus: 'diagnostic',
      misconceptionId: '',
      reasoningPathway: '',
      diagnosticRelevance: 'moderate',
      suggestedIntervention: '',
    },
    {
      id: 'opt-d',
      text: '',
      isCorrect: false,
      diagnosticStatus: 'non_diagnostic',
      misconceptionId: null,
      reasoningPathway: 'Non-diagnostic distractor.',
      diagnosticRelevance: 'none',
      suggestedIntervention: '',
    },
  ];
}

export const AssessmentCreatorPanel: React.FC<AssessmentCreatorPanelProps> = ({
  activeSession,
  getAuthHeaders,
  onSaveQuestion,
}) => {
  const t = useT();
  const [mode, setMode] = useState<'manual' | 'ai_assessment'>('manual');
  // Presentational review state for AI drafts: which cards are open for editing / set aside.
  const [editingDraftIds, setEditingDraftIds] = useState<Record<string, boolean>>({});
  const [rejectedDraftIds, setRejectedDraftIds] = useState<Record<string, boolean>>({});

  // --- Method A: Manual Creation State ---
  const [subject, setSubject] = useState(activeSession?.subject || 'Mathematics');
  const [topic, setTopic] = useState(activeSession?.topic || 'Order of Operations');
  const [educationalLevel, setEducationalLevel] = useState<EducationalLevel>(
    activeSession?.educationalLevel || 'Middle school'
  );
  const [learningObjective, setLearningObjective] = useState(
    activeSession?.learningObjectives[0] ||
      'Evaluate arithmetic expressions applying multiplication precedence before addition.'
  );
  const [questionText, setQuestionText] = useState('');
  const [questionType, setQuestionType] = useState<QuestionType>('misconception_focused');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');
  const [explanation, setExplanation] = useState('');
  const [options, setOptions] = useState<AnswerOption[]>(createEmptyManualOptions);
  const [addToActiveSession, setAddToActiveSession] = useState(Boolean(activeSession));
  const [manualBusy, setManualBusy] = useState<'distractors' | 'save' | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSuccess, setManualSuccess] = useState<string | null>(null);

  // --- Method B: AI Assessment Generation State ---
  const [aiSubject, setAiSubject] = useState(activeSession?.subject || 'Physics');
  const [aiTopic, setAiTopic] = useState(activeSession?.topic || "Newton's Laws of Motion");
  const [aiLevel, setAiLevel] = useState<EducationalLevel>(
    activeSession?.educationalLevel || 'Secondary school'
  );
  const [aiCount, setAiCount] = useState(3);
  const [aiDifficulty, setAiDifficulty] = useState<DifficultyLevel>('intermediate');
  const [aiType, setAiType] = useState<QuestionType>('misconception_focused');
  const [aiObjectives, setAiObjectives] = useState('');
  const [aiMaterial, setAiMaterial] = useState('');
  const [aiTargetConcepts, setAiTargetConcepts] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [draftQuestions, setDraftQuestions] = useState<DiagnosticQuestion[]>([]);
  const [savedDraftIds, setSavedDraftIds] = useState<Record<string, boolean>>({});

  const correctOption = options.find((o) => o.isCorrect) ?? options[0];

  const handleSetCorrect = (optionId: string) => {
    setOptions((prev) =>
      prev.map((opt) =>
        opt.id === optionId
          ? {
              ...opt,
              isCorrect: true,
              diagnosticStatus: 'correct',
              misconceptionId: null,
              diagnosticRelevance: 'none',
            }
          : {
              ...opt,
              isCorrect: false,
              diagnosticStatus: opt.diagnosticStatus === 'correct' ? 'non_diagnostic' : opt.diagnosticStatus,
            }
      )
    );
  };

  const handleOptionChange = (optionId: string, patch: Partial<AnswerOption>) => {
    setOptions((prev) =>
      prev.map((opt) => {
        if (opt.id !== optionId) return opt;
        const next = { ...opt, ...patch };
        if (next.diagnosticStatus === 'non_diagnostic') {
          next.misconceptionId = null;
          next.diagnosticRelevance = 'none';
        }
        return next;
      })
    );
  };

  const handleAddOption = () => {
    if (options.length >= 6) return;
    const nextChar = String.fromCharCode(97 + options.length);
    setOptions((prev) => [
      ...prev,
      {
        id: `opt-${nextChar}-${Date.now().toString(36)}`,
        text: '',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: '',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
    ]);
  };

  const handleRemoveOption = (optionId: string) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((o) => o.id !== optionId));
  };

  const handleGenerateDistractors = async () => {
    setManualError(null);
    setManualSuccess(null);
    if (questionText.trim().length < 5 || !correctOption?.text.trim()) {
      setManualError('Enter both your question prompt and the correct answer before generating distractors.');
      return;
    }

    setManualBusy('distractors');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/distractors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          questionText: questionText.trim(),
          correctAnswer: correctOption.text.trim(),
          subject: subject.trim(),
          topic: topic.trim(),
          educationalLevel,
          learningObjective: learningObjective.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate diagnostic distractors.');
      }

      // Server returns { options, explanation, learningObjective } where options[] contains
      // the correct answer plus generated distractors. Keep the professor's own correct option
      // and use only the server's non-correct options as distractors.
      const serverOptions: AnswerOption[] = Array.isArray(data?.options)
        ? (data.options as AnswerOption[])
        : [];
      const serverDistractors = serverOptions.filter((o) => o && !o.isCorrect);
      if (serverDistractors.length === 0) {
        throw new Error('Gemini did not return any distractors. Please try again.');
      }

      const generatedOptions: AnswerOption[] = [
        {
          ...correctOption,
          id: 'opt-a', // avoid id collision with re-id'd distractors (opt-b, opt-c, ...)
          isCorrect: true,
          diagnosticStatus: 'correct',
          misconceptionId: null,
        },
        ...serverDistractors.map((d, idx): AnswerOption => ({
          id: `opt-${String.fromCharCode(98 + idx)}`,
          text: String(d.text ?? ''),
          isCorrect: false,
          diagnosticStatus: d.diagnosticStatus === 'diagnostic' ? 'diagnostic' : 'non_diagnostic',
          misconceptionId: d.diagnosticStatus === 'diagnostic' ? d.misconceptionId ?? null : null,
          reasoningPathway: String(d.reasoningPathway ?? ''),
          diagnosticRelevance: d.diagnosticRelevance ?? 'none',
          suggestedIntervention: String(d.suggestedIntervention ?? ''),
        })),
      ];
      setOptions(generatedOptions);
      if (data.explanation && !explanation.trim()) {
        setExplanation(data.explanation);
      }
      setManualSuccess(
        'Diagnostic distractors generated by Gemini. Review every option and misconception tag before saving.'
      );
    } catch (err) {
      setManualError(
        err instanceof Error ? err.message : 'Unable to generate distractors right now.'
      );
    } finally {
      setManualBusy(null);
    }
  };

  const handleSaveManualQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    setManualSuccess(null);

    const cleanedOptions = options.map((opt) => ({
      ...opt,
      text: opt.text.trim(),
      misconceptionId:
        opt.diagnosticStatus === 'diagnostic' && opt.misconceptionId?.trim()
          ? opt.misconceptionId.trim().toUpperCase().replace(/[^A-Z0-9._-]+/g, '_')
          : null,
      diagnosticStatus:
        opt.isCorrect
          ? ('correct' as const)
          : opt.diagnosticStatus === 'diagnostic' && opt.misconceptionId?.trim()
            ? ('diagnostic' as const)
            : ('non_diagnostic' as const),
    }));

    const correct = cleanedOptions.find((o) => o.isCorrect);
    if (!correct || !correct.text) {
      setManualError('Provide a non-empty correct answer.');
      return;
    }
    if (cleanedOptions.some((o) => !o.text)) {
      setManualError('Every answer option must have non-empty text (or remove unused options).');
      return;
    }

    const targetedMisconceptionIds = Array.from(
      new Set(cleanedOptions.map((o) => o.misconceptionId).filter((id): id is string => Boolean(id)))
    );

    const now = new Date().toISOString();
    const question: DiagnosticQuestion = {
      id: `q-teacher-${Date.now().toString(36)}`,
      version: 1,
      ownerId: 'teacher',
      subject: subject.trim(),
      topic: topic.trim(),
      educationalLevel,
      learningObjective: learningObjective.trim() || `${subject} — ${topic}`,
      text: questionText.trim(),
      questionType,
      difficulty,
      options: cleanedOptions,
      correctOptionId: correct.id,
      explanation: explanation.trim(),
      targetedMisconceptionIds,
      approved: true,
      sourceType: 'teacher',
      createdAt: now,
      updatedAt: now,
    };

    setManualBusy('save');
    try {
      await onSaveQuestion(question, addToActiveSession && Boolean(activeSession));
      setManualSuccess(
        addToActiveSession && activeSession
          ? `Question saved to your Question Bank and added to "${activeSession.title}".`
          : 'Question saved to your Question Bank.'
      );
      setQuestionText('');
      setExplanation('');
      setOptions(createEmptyManualOptions());
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Unable to save question.');
    } finally {
      setManualBusy(null);
    }
  };

  const handleGenerateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiError(null);
    setAiLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          subject: aiSubject.trim(),
          topic: aiTopic.trim(),
          educationalLevel: aiLevel,
          count: aiCount,
          difficulty: aiDifficulty,
          questionType: aiType,
          learningObjectives: aiObjectives.trim() || undefined,
          teachingMaterial: aiMaterial.trim() || undefined,
          targetConcepts: aiTargetConcepts.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate assessment drafts.');
      }
      setDraftQuestions(data.questions || []);
      setSavedDraftIds({});
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate AI assessment right now.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const updateDraft = (draftId: string, patch: Partial<DiagnosticQuestion>) => {
    setDraftQuestions((prev) => prev.map((q) => (q.id === draftId ? { ...q, ...patch } : q)));
  };

  const handleApproveAndSaveDraft = async (draft: DiagnosticQuestion, addToSession: boolean) => {
    setAiError(null);
    try {
      await onSaveQuestion({ ...draft, approved: true }, addToSession);
      setSavedDraftIds((prev) => ({ ...prev, [draft.id]: true }));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to approve and save draft question.');
    }
  };

  const questionTypeOptions = (
    <>
      <option value="misconception_focused">{t('Misconception-focused')}</option>
      <option value="conceptual">{t('Conceptual')}</option>
      <option value="computational">{t('Computational')}</option>
      <option value="application">{t('Application')}</option>
      <option value="mixed">{t('Mixed')}</option>
    </>
  );
  const difficultyOptions = (
    <>
      <option value="introductory">{t('Introductory')}</option>
      <option value="intermediate">{t('Intermediate')}</option>
      <option value="challenging">{t('Challenging')}</option>
    </>
  );
  const visibleDrafts = draftQuestions.filter((d) => !rejectedDraftIds[d.id]);
  const rejectedCount = draftQuestions.length - visibleDrafts.length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('Diagnostic authoring')}
        title={t('Create Diagnostic Assessment')}
        description={t('Build misconception-aware questions manually with optional AI distractors, or generate teacher-reviewed drafts from your chapter material.')}
        meta={activeSession ? <Badge tone="accent">{t('Active session {code}', { code: activeSession.code })}</Badge> : undefined}
      />

      <Tabs
        variant="segmented"
        label={t('Authoring mode')}
        value={mode}
        onChange={setMode}
        items={[
          { value: 'manual', label: t('Manual + AI Distractors'), icon: <PenLine /> },
          { value: 'ai_assessment', label: t('AI Assessment Generator'), icon: <Sparkles /> },
        ]}
        className="w-fit"
      />

      {/* METHOD A: MANUAL CREATION */}
      {mode === 'manual' && (
        <form onSubmit={(e) => void handleSaveManualQuestion(e)} className="space-y-6">
          <SectionCard title={t('Question context')} description={t('Where this question sits in your course.')}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field label={t('Subject')}>
                <Input
                  list="subject-suggestions"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
                <datalist id="subject-suggestions">
                  {SUBJECT_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </Field>
              <Field label={t('Topic / Chapter')}>
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} required />
              </Field>
              <Field label={t('Educational Level')}>
                <SelectField
                  className="w-full"
                  value={educationalLevel}
                  onChange={(e) => setEducationalLevel(e.target.value as EducationalLevel)}
                >
                  {EDUCATIONAL_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {t(lvl)}
                    </option>
                  ))}
                </SelectField>
              </Field>
              <Field label={t('Question Type')}>
                <SelectField
                  className="w-full"
                  value={questionType}
                  onChange={(e) => setQuestionType(e.target.value as QuestionType)}
                >
                  {questionTypeOptions}
                </SelectField>
              </Field>
              <Field label={t('Difficulty')}>
                <SelectField
                  className="w-full"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                >
                  {difficultyOptions}
                </SelectField>
              </Field>
              <Field label={t('Learning Objective')}>
                <Input
                  value={learningObjective}
                  onChange={(e) => setLearningObjective(e.target.value)}
                  required
                  placeholder={t('What concept is being verified?')}
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard title={t('Question prompt')}>
            <Field
              label={t('Question Prompt')}
              hint={
                <>
                  {t('Supports LaTeX math like')}{' '}
                  <span className="font-mono">$\\frac&#123;1&#125;&#123;2&#125; + \\frac&#123;1&#125;&#123;3&#125;$</span>
                </>
              }
            >
              <Textarea
                rows={3}
                required
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder={t('Example: Evaluate the expression $12 - 3 \\times 2$')}
              />
            </Field>
            {questionText.trim() && (
              <div className="mt-3 rounded-control border border-line bg-subtle/60 p-3 text-sm text-ink">
                <Overline className="mb-1">{t('Student Preview')}</Overline>
                <MathText text={questionText} />
              </div>
            )}
          </SectionCard>

          <SectionCard
            title={t('Answer Options & Diagnostic Mapping')}
            description={t('Enter the correct answer first, then optionally let Gemini draft misconception-mapped distractors.')}
            actions={
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={manualBusy !== null}
                  onClick={() => void handleGenerateDistractors()}
                  className="text-accent-text"
                >
                  <Sparkles className="size-3.5" aria-hidden />
                  <span>
                    {manualBusy === 'distractors'
                      ? t('Generating Distractors...')
                      : t('Generate Diagnostic Distractors with Gemini')}
                  </span>
                </Button>
                {options.length < 6 && (
                  <Button variant="ghost" size="sm" onClick={handleAddOption}>
                    <Plus className="size-3.5" aria-hidden />
                    <span>{t('Add Option')}</span>
                  </Button>
                )}
              </>
            }
          >
            <div className="space-y-3">
              {options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx);
                return (
                  <div
                    key={opt.id}
                    className={cn(
                      'rounded-control border p-4',
                      opt.isCorrect ? 'border-attained/30 bg-attained-soft/60' : 'border-line bg-subtle/40',
                    )}
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink">
                        <input
                          type="radio"
                          name="correct-option"
                          checked={opt.isCorrect}
                          onChange={() => handleSetCorrect(opt.id)}
                          className="size-4 accent-[var(--ui-attained)]"
                        />
                        <span>{t('Option {letter}', { letter })}</span>
                        <Badge size="sm" tone={opt.isCorrect ? 'attained' : 'neutral'}>
                          {opt.isCorrect ? t('Correct Answer') : t('Distractor')}
                        </Badge>
                      </label>
                      <div className="flex items-center gap-2">
                        {!opt.isCorrect && (
                          <SelectField
                            aria-label={t('Distractor type for option {letter}', { letter })}
                            className="h-8 text-[13px]"
                            value={opt.diagnosticStatus}
                            onChange={(e) =>
                              handleOptionChange(opt.id, {
                                diagnosticStatus: e.target.value as AnswerOption['diagnosticStatus'],
                              })
                            }
                          >
                            <option value="diagnostic">{t('Diagnostic misconception')}</option>
                            <option value="non_diagnostic">{t('Non-diagnostic distractor')}</option>
                          </SelectField>
                        )}
                        {options.length > 2 && !opt.isCorrect && (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            className="hover:text-gap"
                            onClick={() => handleRemoveOption(opt.id)}
                            aria-label={t('Remove option {letter}', { letter })}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Input
                        aria-label={t('Option {letter} text', { letter })}
                        value={opt.text}
                        onChange={(e) => handleOptionChange(opt.id, { text: e.target.value })}
                        required
                        placeholder={opt.isCorrect ? t('Correct answer text') : t('Distractor option text')}
                      />
                      {!opt.isCorrect && opt.diagnosticStatus === 'diagnostic' && (
                        <Input
                          aria-label={t('Misconception ID')}
                          className="font-mono text-[13px]"
                          value={opt.misconceptionId ?? ''}
                          onChange={(e) =>
                            handleOptionChange(opt.id, { misconceptionId: e.target.value })
                          }
                          placeholder={t('Misconception ID (e.g. MATH.OPS.LEFT_TO_RIGHT)')}
                        />
                      )}
                    </div>

                    {!opt.isCorrect && opt.diagnosticStatus === 'diagnostic' && (
                      <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                        <Input
                          aria-label={t('Reasoning pathway')}
                          className="h-8 text-[13px]"
                          value={opt.reasoningPathway}
                          onChange={(e) =>
                            handleOptionChange(opt.id, { reasoningPathway: e.target.value })
                          }
                          placeholder={t('Plausible student reasoning pathway behind this distractor')}
                        />
                        <Input
                          aria-label={t('Suggested follow-up')}
                          className="h-8 text-[13px]"
                          value={opt.suggestedIntervention}
                          onChange={(e) =>
                            handleOptionChange(opt.id, { suggestedIntervention: e.target.value })
                          }
                          placeholder={t('Suggested instructional follow-up')}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </SectionCard>

          <SectionCard padded={false}>
            <div className="space-y-4 p-5">
              <Field
                label={t('Teacher Explanation')}
                hint={t('Shown to students only after Results are released.')}
              >
                <Textarea
                  rows={2}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder={t('Explain why the correct answer holds and address the key misconception.')}
                />
              </Field>

              {manualError && (
                <Callout tone="gap" icon={<AlertCircle />}>
                  {manualError}
                </Callout>
              )}
              {manualSuccess && (
                <Callout tone="attained" icon={<CheckCircle2 />}>
                  {manualSuccess}
                </Callout>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-line bg-subtle/40 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              {activeSession ? (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={addToActiveSession}
                    onChange={(e) => setAddToActiveSession(e.target.checked)}
                    className="size-4 rounded accent-[var(--ui-accent)]"
                  />
                  <span>{t('Also add directly to active session ({code})', { code: activeSession.code })}</span>
                </label>
              ) : (
                <span className="text-xs text-muted">{t('Question will be saved to your reusable Question Bank.')}</span>
              )}
              <Button type="submit" variant="primary" disabled={manualBusy !== null}>
                <CheckCircle2 className="size-4" aria-hidden />
                <span>{manualBusy === 'save' ? t('Saving...') : t('Approve & Save Question')}</span>
              </Button>
            </div>
          </SectionCard>
        </form>
      )}

      {/* METHOD B: AI ASSESSMENT GENERATOR */}
      {mode === 'ai_assessment' && (
        <div className="space-y-6">
          <form onSubmit={(e) => void handleGenerateAssessment(e)}>
            <SectionCard
              title={t('Generation brief')}
              description={t('Tell the generator what to assess. Drafts come back for your review.')}
              padded={false}
            >
              <div className="space-y-4 p-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label={t('Subject')}>
                    <Input
                      list="subject-suggestions-ai"
                      value={aiSubject}
                      onChange={(e) => setAiSubject(e.target.value)}
                      required
                    />
                    <datalist id="subject-suggestions-ai">
                      {SUBJECT_SUGGESTIONS.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label={t('Topic / Chapter')}>
                    <Input value={aiTopic} onChange={(e) => setAiTopic(e.target.value)} required />
                  </Field>
                  <Field label={t('Educational Level')}>
                    <SelectField
                      className="w-full"
                      value={aiLevel}
                      onChange={(e) => setAiLevel(e.target.value as EducationalLevel)}
                    >
                      {EDUCATIONAL_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {t(lvl)}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                  <Field label={t('Number of Questions (1–5)')}>
                    <SelectField
                      className="w-full"
                      value={aiCount}
                      onChange={(e) => setAiCount(Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n > 1 ? t('{n} diagnostic questions', { n }) : t('1 diagnostic question')}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                  <Field label={t('Difficulty')}>
                    <SelectField
                      className="w-full"
                      value={aiDifficulty}
                      onChange={(e) => setAiDifficulty(e.target.value as DifficultyLevel)}
                    >
                      {difficultyOptions}
                    </SelectField>
                  </Field>
                  <Field label={t('Question Focus')}>
                    <SelectField
                      className="w-full"
                      value={aiType}
                      onChange={(e) => setAiType(e.target.value as QuestionType)}
                    >
                      {questionTypeOptions}
                    </SelectField>
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label={t('Learning Objectives')} hint={t('Optional')}>
                    <Textarea
                      rows={2}
                      value={aiObjectives}
                      onChange={(e) => setAiObjectives(e.target.value)}
                      placeholder={t('List specific curriculum goals to assess...')}
                    />
                  </Field>
                  <Field label={t('Target Misconceptions or Key Concepts')} hint={t('Optional')}>
                    <Textarea
                      rows={2}
                      value={aiTargetConcepts}
                      onChange={(e) => setAiTargetConcepts(e.target.value)}
                      placeholder={t('e.g., Distinguishing velocity from acceleration...')}
                    />
                  </Field>
                </div>

                <Field label={t('Pasted Lesson Notes or Teaching Material')} hint={t('Optional')}>
                  <Textarea
                    rows={3}
                    value={aiMaterial}
                    onChange={(e) => setAiMaterial(e.target.value)}
                    placeholder={t('Paste excerpt from your lesson notes so generated questions align with your class terminology.')}
                  />
                </Field>

                {aiError && (
                  <Callout tone="gap" icon={<AlertCircle />}>
                    {aiError}
                  </Callout>
                )}
              </div>

              <div className="flex flex-col gap-3 border-t border-line bg-subtle/40 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="m-0 max-w-xl text-xs leading-5 text-muted">
                  {t('All AI-generated items start as unapproved drafts. Teachers must review and approve every question before students can see it.')}
                </p>
                <Button type="submit" variant="primary" disabled={aiLoading}>
                  <Sparkles className="size-4" aria-hidden />
                  <span>{aiLoading ? t('Generating Drafts...') : t('Generate Draft Assessment')}</span>
                </Button>
              </div>
            </SectionCard>
          </form>

          {/* Review & Approve Drafts */}
          {draftQuestions.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-[15px] font-semibold text-ink">
                  {t('Review AI-Generated Drafts ({n})', { n: draftQuestions.length })}
                </h3>
                {rejectedCount > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setRejectedDraftIds({})}>
                    <Undo2 className="size-3.5" aria-hidden />
                    <span>{t('Restore {n} rejected', { n: rejectedCount })}</span>
                  </Button>
                )}
              </div>
              {draftQuestions.map((draft, idx) => {
                if (rejectedDraftIds[draft.id]) return null;
                const isSaved = Boolean(savedDraftIds[draft.id]);
                const isEditing = Boolean(editingDraftIds[draft.id]) && !isSaved;
                return (
                  <article
                    key={draft.id}
                    className={cn(
                      'overflow-hidden rounded-card border bg-surface shadow-raise',
                      isSaved ? 'border-attained/30' : 'border-line',
                    )}
                  >
                    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex size-6 items-center justify-center rounded-[7px] bg-accent-soft text-accent-text">
                          <Sparkles className="size-3.5" aria-hidden />
                        </span>
                        <span className="text-[13px] font-semibold text-ink">{t('Draft {n}', { n: idx + 1 })}</span>
                        <Badge size="sm" tone={isSaved ? 'attained' : 'partial'}>
                          {isSaved ? t('Approved & Saved') : t('Pending Teacher Approval')}
                        </Badge>
                      </div>
                      <span className="text-xs text-faint capitalize">
                        {draft.subject} · {draft.topic} · {draft.difficulty}
                      </span>
                    </header>

                    <div className="space-y-4 p-5">
                      {isEditing ? (
                        <Field label={t('Edit Question Prompt')}>
                          <Textarea
                            rows={2}
                            value={draft.text}
                            onChange={(e) => updateDraft(draft.id, { text: e.target.value })}
                          />
                        </Field>
                      ) : (
                        <div className="text-[15px] leading-6 font-medium text-ink">
                          <MathText text={draft.text} />
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {draft.options.map((opt, optIdx) => (
                          <div
                            key={opt.id}
                            className={cn(
                              'space-y-1 rounded-control border p-3 text-[13px]',
                              opt.isCorrect ? 'border-attained/30 bg-attained-soft/60' : 'border-line bg-subtle/40',
                            )}
                          >
                            <div className="flex items-start gap-2 font-medium text-ink">
                              <span
                                className={cn(
                                  'flex size-5 shrink-0 items-center justify-center rounded-[6px] font-mono text-[11px] font-semibold',
                                  opt.isCorrect ? 'bg-attained text-accent-fg' : 'bg-surface text-muted ring-1 ring-line ring-inset',
                                )}
                              >
                                {String.fromCharCode(65 + optIdx)}
                              </span>
                              <span className="min-w-0">
                                <MathText text={opt.text} />
                                {opt.isCorrect && <span className="ml-1 text-attained">· {t('Correct')}</span>}
                              </span>
                            </div>
                            {opt.misconceptionId && (
                              <div className="pl-7 font-mono text-[11px] text-accent-text">{opt.misconceptionId}</div>
                            )}
                            {opt.reasoningPathway && (
                              <p className="m-0 pl-7 text-xs leading-5 text-muted">{opt.reasoningPathway}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-subtle/40 px-5 py-3">
                      {!isSaved && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="hover:text-gap sm:mr-auto"
                            onClick={() => setRejectedDraftIds((prev) => ({ ...prev, [draft.id]: true }))}
                          >
                            <X className="size-3.5" aria-hidden />
                            <span>{t('Reject')}</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-pressed={isEditing}
                            onClick={() => setEditingDraftIds((prev) => ({ ...prev, [draft.id]: !prev[draft.id] }))}
                          >
                            <PenLine className="size-3.5" aria-hidden />
                            <span>{isEditing ? t('Done editing') : t('Edit')}</span>
                          </Button>
                        </>
                      )}
                      <Button
                        variant={activeSession ? 'outline' : 'primary'}
                        size="sm"
                        disabled={isSaved}
                        onClick={() => void handleApproveAndSaveDraft(draft, false)}
                      >
                        {!activeSession && <CheckCircle2 className="size-3.5" aria-hidden />}
                        <span>{t('Approve & Save to Bank')}</span>
                      </Button>
                      {activeSession && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isSaved}
                          onClick={() => void handleApproveAndSaveDraft(draft, true)}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden />
                          <span>
                            {isSaved
                              ? t('Approved & Added')
                              : t('Approve & Add to {code}', { code: activeSession.code })}
                          </span>
                        </Button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Labelled form field: label above, optional hint beside it. */
function Field({ label, hint, children }: { label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="text-[13px] font-medium text-ink">{label}</span>
        {hint && <span className="text-xs text-faint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
