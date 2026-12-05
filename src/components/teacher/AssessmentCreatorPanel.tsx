import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MathText } from '../MathText';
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
  const [mode, setMode] = useState<'manual' | 'ai_assessment'>('manual');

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
  const [aiObjectives, setAiObjectives] = useState(
    activeSession?.learningObjectives?.join('; ') || ''
  );
  const [aiMaterial, setAiMaterial] = useState('');
  const [aiTargetConcepts, setAiTargetConcepts] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [draftQuestions, setDraftQuestions] = useState<DiagnosticQuestion[]>([]);
  const [savedDraftIds, setSavedDraftIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!activeSession) return;
    setSubject(activeSession.subject);
    setTopic(activeSession.topic);
    setEducationalLevel(activeSession.educationalLevel);
    if (activeSession.learningObjectives[0]) {
      setLearningObjective(activeSession.learningObjectives[0]);
    }
    setAddToActiveSession(true);
    setAiSubject(activeSession.subject);
    setAiTopic(activeSession.topic);
    setAiLevel(activeSession.educationalLevel);
    if (activeSession.learningObjectives.length > 0) {
      setAiObjectives(activeSession.learningObjectives.join('; '));
    }
  }, [activeSession?.id]);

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

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Create Diagnostic Assessment
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Build misconception-aware questions manually with optional AI distractors, or generate
              teacher-reviewed drafts from your chapter material.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
                mode === 'manual'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Manual + AI Distractors
            </button>
            <button
              type="button"
              onClick={() => setMode('ai_assessment')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
                mode === 'ai_assessment'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              AI Assessment Generator
            </button>
          </div>
        </div>
      </div>

      {/* METHOD A: MANUAL CREATION */}
      {mode === 'manual' && (
        <form
          onSubmit={(e) => void handleSaveManualQuestion(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Subject
              </label>
              <input
                list="subject-suggestions"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <datalist id="subject-suggestions">
                {SUBJECT_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Topic / Chapter
              </label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Educational Level
              </label>
              <select
                value={educationalLevel}
                onChange={(e) => setEducationalLevel(e.target.value as EducationalLevel)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {EDUCATIONAL_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-1">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Question Type
              </label>
              <select
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value as QuestionType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="misconception_focused">Misconception-focused</option>
                <option value="conceptual">Conceptual</option>
                <option value="computational">Computational</option>
                <option value="application">Application</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="introductory">Introductory</option>
                <option value="intermediate">Intermediate</option>
                <option value="challenging">Challenging</option>
              </select>
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Learning Objective
              </label>
              <input
                value={learningObjective}
                onChange={(e) => setLearningObjective(e.target.value)}
                required
                placeholder="What concept is being verified?"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              Question Prompt (supports LaTeX math like{' '}
              <span className="font-mono">$\\frac&#123;1&#125;&#123;2&#125; + \\frac&#123;1&#125;&#123;3&#125;$</span>)
            </label>
            <textarea
              rows={3}
              required
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Example: Evaluate the expression $12 - 3 \\times 2$"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            {questionText.trim() && (
              <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                  Student Preview
                </span>
                <MathText text={questionText} />
              </div>
            )}
          </div>

          {/* Options & Gemini Distractor Helper */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Answer Options & Diagnostic Mapping
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter the correct answer first, then optionally let Gemini draft misconception-mapped distractors.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={manualBusy !== null}
                  onClick={() => void handleGenerateDistractors()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {manualBusy === 'distractors'
                      ? 'Generating Distractors...'
                      : 'Generate Diagnostic Distractors with Gemini'}
                  </span>
                </button>
                {options.length < 6 && (
                  <button
                    type="button"
                    onClick={handleAddOption}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Option</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              {options.map((opt, idx) => (
                <div
                  key={opt.id}
                  className={`p-4 rounded-lg border ${
                    opt.isCorrect
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="radio"
                        name="correct-option"
                        checked={opt.isCorrect}
                        onChange={() => handleSetCorrect(opt.id)}
                        className="accent-emerald-600"
                      />
                      <span>
                        Option {String.fromCharCode(65 + idx)}{' '}
                        {opt.isCorrect ? '· Correct Answer' : '· Distractor'}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      {!opt.isCorrect && (
                        <select
                          value={opt.diagnosticStatus}
                          onChange={(e) =>
                            handleOptionChange(opt.id, {
                              diagnosticStatus: e.target.value as AnswerOption['diagnosticStatus'],
                            })
                          }
                          className="text-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                        >
                          <option value="diagnostic">Diagnostic misconception</option>
                          <option value="non_diagnostic">Non-diagnostic distractor</option>
                        </select>
                      )}
                      {options.length > 2 && !opt.isCorrect && (
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(opt.id)}
                          aria-label={`Remove option ${String.fromCharCode(65 + idx)}`}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <input
                        value={opt.text}
                        onChange={(e) => handleOptionChange(opt.id, { text: e.target.value })}
                        required
                        placeholder={opt.isCorrect ? 'Correct answer text' : 'Distractor option text'}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    {!opt.isCorrect && opt.diagnosticStatus === 'diagnostic' && (
                      <div>
                        <input
                          value={opt.misconceptionId ?? ''}
                          onChange={(e) =>
                            handleOptionChange(opt.id, { misconceptionId: e.target.value })
                          }
                          placeholder="Misconception ID (e.g. MATH.OPS.LEFT_TO_RIGHT)"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}
                  </div>

                  {!opt.isCorrect && opt.diagnosticStatus === 'diagnostic' && (
                    <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input
                        value={opt.reasoningPathway}
                        onChange={(e) =>
                          handleOptionChange(opt.id, { reasoningPathway: e.target.value })
                        }
                        placeholder="Plausible student reasoning pathway behind this distractor"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                      />
                      <input
                        value={opt.suggestedIntervention}
                        onChange={(e) =>
                          handleOptionChange(opt.id, { suggestedIntervention: e.target.value })
                        }
                        placeholder="Suggested instructional follow-up"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              Teacher Explanation (shown to students only after Results are released)
            </label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain why the correct answer holds and address the key misconception."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          {manualError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{manualError}</span>
            </div>
          )}

          {manualSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{manualSuccess}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            {activeSession ? (
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addToActiveSession}
                  onChange={(e) => setAddToActiveSession(e.target.checked)}
                  className="accent-indigo-600 rounded"
                />
                <span>Also add directly to active session ({activeSession.code})</span>
              </label>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Question will be saved to your reusable Question Bank.
              </span>
            )}

            <button
              type="submit"
              disabled={manualBusy !== null}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{manualBusy === 'save' ? 'Saving...' : 'Approve & Save Question'}</span>
            </button>
          </div>
        </form>
      )}

      {/* METHOD B: AI ASSESSMENT GENERATOR */}
      {mode === 'ai_assessment' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleGenerateAssessment(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Subject
                </label>
                <input
                  list="subject-suggestions-ai"
                  value={aiSubject}
                  onChange={(e) => setAiSubject(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <datalist id="subject-suggestions-ai">
                  {SUBJECT_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Topic / Chapter
                </label>
                <input
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Educational Level
                </label>
                <select
                  value={aiLevel}
                  onChange={(e) => setAiLevel(e.target.value as EducationalLevel)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {EDUCATIONAL_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Number of Questions (1–5)
                </label>
                <select
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} diagnostic question{n > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Difficulty
                </label>
                <select
                  value={aiDifficulty}
                  onChange={(e) => setAiDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="introductory">Introductory</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="challenging">Challenging</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Question Focus
                </label>
                <select
                  value={aiType}
                  onChange={(e) => setAiType(e.target.value as QuestionType)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="misconception_focused">Misconception-focused</option>
                  <option value="conceptual">Conceptual</option>
                  <option value="computational">Computational</option>
                  <option value="application">Application</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Learning Objectives (optional)
                </label>
                <textarea
                  rows={2}
                  value={aiObjectives}
                  onChange={(e) => setAiObjectives(e.target.value)}
                  placeholder="List specific curriculum goals to assess..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Target Misconceptions or Key Concepts (optional)
                </label>
                <textarea
                  rows={2}
                  value={aiTargetConcepts}
                  onChange={(e) => setAiTargetConcepts(e.target.value)}
                  placeholder="e.g., Distinguishing velocity from acceleration..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Pasted Lesson Notes or Teaching Material (optional)
              </label>
              <textarea
                rows={3}
                value={aiMaterial}
                onChange={(e) => setAiMaterial(e.target.value)}
                placeholder="Paste excerpt from your lesson notes so generated questions align with your class terminology."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            {aiError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{aiError}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 pt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All AI-generated items start as unapproved drafts. Teachers must review and approve
                every question before students can see it.
              </p>
              <button
                type="submit"
                disabled={aiLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50 shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>{aiLoading ? 'Generating Drafts...' : 'Generate Draft Assessment'}</span>
              </button>
            </div>
          </form>

          {/* Review & Approve Drafts */}
          {draftQuestions.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                Review AI-Generated Drafts ({draftQuestions.length})
              </h3>
              {draftQuestions.map((draft, idx) => {
                const isSaved = Boolean(savedDraftIds[draft.id]);
                return (
                  <div
                    key={draft.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        {isSaved ? 'Approved & Saved' : `Draft ${idx + 1} · Pending Teacher Approval`}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {draft.subject} · {draft.topic} · {draft.difficulty}
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Edit Question Prompt
                      </label>
                      <textarea
                        rows={2}
                        value={draft.text}
                        onChange={(e) => updateDraft(draft.id, { text: e.target.value })}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {draft.options.map((opt, optIdx) => (
                        <div
                          key={opt.id}
                          className={`p-3 rounded-lg border text-xs space-y-2 ${
                            opt.isCorrect
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-slate-100">
                            <span>
                              Option {String.fromCharCode(65 + optIdx)}
                              {opt.isCorrect ? ' · Correct' : ' · Distractor'}
                            </span>
                            {opt.misconceptionId && (
                              <span className="font-mono text-[11px] text-indigo-700 dark:text-indigo-400">
                                {opt.misconceptionId}
                              </span>
                            )}
                          </div>
                          <input
                            value={opt.text}
                            disabled={isSaved}
                            onChange={(e) =>
                              updateDraft(draft.id, {
                                options: draft.options.map((o) =>
                                  o.id === opt.id ? { ...o, text: e.target.value } : o
                                ),
                              })
                            }
                            aria-label={`Draft ${idx + 1} Option ${String.fromCharCode(65 + optIdx)} text`}
                            className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                          {opt.text.includes('$') && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              Preview: <MathText text={opt.text} />
                            </div>
                          )}
                          {opt.reasoningPathway && (
                            <p className="text-slate-600 dark:text-slate-400">
                              {opt.reasoningPathway}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Edit Explanation
                      </label>
                      <input
                        value={draft.explanation}
                        disabled={isSaved}
                        onChange={(e) => updateDraft(draft.id, { explanation: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={isSaved}
                        onClick={() => void handleApproveAndSaveDraft(draft, false)}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
                      >
                        Approve & Save to Bank
                      </button>
                      {activeSession && (
                        <button
                          type="button"
                          disabled={isSaved}
                          onClick={() => void handleApproveAndSaveDraft(draft, true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isSaved
                              ? 'Approved & Added'
                              : `Approve & Add to ${activeSession.code}`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
