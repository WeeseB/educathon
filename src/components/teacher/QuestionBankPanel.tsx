import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Library, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { MathText } from '../MathText';
import type { ClassroomSession, DiagnosticQuestion } from '../../types/domain';
import { EmptyState, PageHeader, SelectField, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input } from '../../design/ui/Input';
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../../design/ui/Menu';
import { useT } from '../../i18n/t';

interface QuestionBankPanelProps {
  questions: DiagnosticQuestion[];
  activeSession: ClassroomSession | null;
  activeSessionQuestionIds: string[];
  onAddToSession: (question: DiagnosticQuestion) => Promise<void>;
  onDuplicateQuestion: (question: DiagnosticQuestion) => Promise<void>;
}

type FacetKey = 'subject' | 'sourceType' | 'difficulty' | 'educationalLevel';
type SortKey = 'topic' | 'subject' | 'difficulty';

const SOURCE_LABEL: Record<string, string> = {
  builtin: 'Pre-validated Built-in',
  teacher: 'Teacher Authored',
  ai_generated: 'AI Draft (Approved)',
};

/** Question bank with faceted filtering (HorizonX data-table/filter-bar pattern). */
export const QuestionBankPanel: React.FC<QuestionBankPanelProps> = ({
  questions,
  activeSession,
  activeSessionQuestionIds,
  onAddToSession,
  onDuplicateQuestion,
}) => {
  const t = useT();
  const [search, setSearch] = useState('');
  const [facets, setFacets] = useState<Record<FacetKey, string[]>>({
    subject: [],
    sourceType: [],
    difficulty: [],
    educationalLevel: [],
  });
  const [sort, setSort] = useState<SortKey>('topic');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const options = useMemo(() => {
    const collect = (key: FacetKey) => {
      const counts = new Map<string, number>();
      questions.forEach((q) => {
        const v = String(q[key] ?? '');
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
      });
      return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    };
    return {
      subject: collect('subject'),
      sourceType: collect('sourceType'),
      difficulty: collect('difficulty'),
      educationalLevel: collect('educationalLevel'),
    };
  }, [questions]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = questions.filter((q) => {
      for (const key of Object.keys(facets) as FacetKey[]) {
        if (facets[key].length && !facets[key].includes(String(q[key] ?? ''))) return false;
      }
      if (!query) return true;
      return (
        q.text.toLowerCase().includes(query) ||
        q.topic.toLowerCase().includes(query) ||
        q.learningObjective.toLowerCase().includes(query) ||
        q.targetedMisconceptionIds.some((id) => id.toLowerCase().includes(query))
      );
    });
    return [...list].sort((a, b) => String(a[sort] ?? '').localeCompare(String(b[sort] ?? '')));
  }, [questions, search, facets, sort]);

  const toggleFacet = (key: FacetKey, value: string) =>
    setFacets((prev) => ({
      ...prev,
      [key]: prev[key].includes(value) ? prev[key].filter((v) => v !== value) : [...prev[key], value],
    }));

  const activeChips = (Object.keys(facets) as FacetKey[]).flatMap((key) => facets[key].map((value) => ({ key, value })));
  const clearAll = () => {
    setFacets({ subject: [], sourceType: [], difficulty: [], educationalLevel: [] });
    setSearch('');
  };

  const facetLabel: Record<FacetKey, string> = {
    subject: t('Subject'),
    sourceType: t('Source'),
    difficulty: t('Difficulty'),
    educationalLevel: t('Level'),
  };
  const valueLabel = (key: FacetKey, value: string) => (key === 'sourceType' ? t(SOURCE_LABEL[value] ?? value) : value);

  const handleAdd = async (q: DiagnosticQuestion) => {
    setAddingId(q.id);
    try {
      await onAddToSession(q);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('Live Quiz Studio')}
        title={t('Reusable Question Bank')}
        description={t('{n} diagnostic questions with explicit misconception mappings, ready for classroom reuse.', { n: questions.length })}
        meta={
          activeSession && (
            <Badge tone="formative">
              {t('Target session')}: {activeSession.title} · {activeSession.code}
            </Badge>
          )
        }
      />

      {/* Filter bar */}
      <div className="space-y-3 rounded-card border border-line bg-surface p-3 shadow-raise">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Search by question text, topic, objective, or misconception ID...')}
              aria-label={t('Search questions')}
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(options) as FacetKey[]).map((key) =>
              options[key].length > 1 ? (
                <MenuRoot key={key}>
                  <MenuTrigger
                    render={
                      <Button variant={facets[key].length ? 'secondary' : 'outline'} size="sm" className={cn(facets[key].length > 0 && 'text-accent-text')} />
                    }
                  >
                    {facetLabel[key]}
                    {facets[key].length > 0 && (
                      <span className="rounded-full bg-accent px-1.5 text-[11px] leading-4 text-accent-fg tabular-nums">{facets[key].length}</span>
                    )}
                    <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                  </MenuTrigger>
                  <MenuContent aria-label={facetLabel[key]} className="max-h-72 overflow-y-auto">
                    {options[key].map(([value, count]) => {
                      const on = facets[key].includes(value);
                      return (
                        <MenuItem key={value} closeOnClick={false} onClick={() => toggleFacet(key, value)}>
                          <span
                            className={cn(
                              'flex size-4 items-center justify-center rounded-[4px] border',
                              on ? 'border-accent bg-accent text-accent-fg' : 'border-input',
                            )}
                            aria-hidden
                          >
                            {on && <Check className="size-3" />}
                          </span>
                          <span className="flex-1 capitalize">{valueLabel(key, value)}</span>
                          <span className="text-xs text-faint tabular-nums">{count}</span>
                        </MenuItem>
                      );
                    })}
                  </MenuContent>
                </MenuRoot>
              ) : null,
            )}
            <span className="mx-1 hidden h-6 w-px bg-line lg:block" aria-hidden />
            <label className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-faint" aria-hidden />
              <span className="sr-only">{t('Sort by')}</span>
              <SelectField value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-8 text-[13px]">
                <option value="topic">{t('Sort: Topic')}</option>
                <option value="subject">{t('Sort: Subject')}</option>
                <option value="difficulty">{t('Sort: Difficulty')}</option>
              </SelectField>
            </label>
          </div>
        </div>

        {(activeChips.length > 0 || search) && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            <span className="mr-1 text-xs text-faint">{t('{n} of {total} questions', { n: filtered.length, total: questions.length })}</span>
            {activeChips.map(({ key, value }) => (
              <button
                key={`${key}:${value}`}
                type="button"
                onClick={() => toggleFacet(key, value)}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-accent-soft pr-1.5 pl-2.5 text-xs font-medium text-accent-text hover:brightness-95"
                aria-label={t('Remove filter {f}', { f: `${facetLabel[key]}: ${valueLabel(key, value)}` })}
              >
                <span className="text-accent-text/70">{facetLabel[key]}:</span>
                <span className="capitalize">{valueLabel(key, value)}</span>
                <X className="size-3" aria-hidden />
              </button>
            ))}
            <Button variant="ghost" size="sm" onClick={clearAll} className="h-6 px-2 text-xs">
              {t('Clear all')}
            </Button>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Library />}
          title={t('No diagnostic questions match your current filters.')}
          action={
            <Button variant="outline" size="sm" onClick={clearAll}>
              {t('Clear all')}
            </Button>
          }
        />
      ) : (
        <ul className="m-0 list-none space-y-3 p-0">
          {filtered.map((q) => {
            const isExpanded = expandedId === q.id;
            const inSession = activeSessionQuestionIds.includes(q.id);
            return (
              <li key={q.id} className="overflow-hidden rounded-card border border-line bg-surface shadow-raise">
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{q.subject}</Badge>
                      <Badge tone="neutral">{q.topic}</Badge>
                      <Badge tone="neutral" className="capitalize">
                        {q.difficulty}
                      </Badge>
                      <Badge tone="neutral">{q.educationalLevel}</Badge>
                      <Badge tone={q.sourceType === 'ai_generated' ? 'formative' : q.sourceType === 'teacher' ? 'descriptive' : 'attained'}>
                        {valueLabel('sourceType', q.sourceType)}
                      </Badge>
                    </div>
                    <div className="text-[15px] leading-6 font-medium text-ink">
                      <MathText text={q.text} />
                    </div>
                    <p className="m-0 text-[13px] text-muted">
                      <span className="text-faint">{t('Objective')}:</span> {q.learningObjective}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setExpandedId(isExpanded ? null : q.id)} aria-expanded={isExpanded}>
                      {isExpanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
                      {isExpanded ? t('Hide Mapping') : t('Inspect Options')}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void onDuplicateQuestion(q)}>
                      <Copy aria-hidden />
                      {t('Duplicate')}
                    </Button>
                    {activeSession && (
                      <Button variant="primary" size="sm" disabled={inSession || addingId === q.id} onClick={() => void handleAdd(q)}>
                        {inSession ? <Check aria-hidden /> : <Plus aria-hidden />}
                        {inSession ? t('In Session') : t('Add to Session')}
                      </Button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-3 border-t border-line bg-subtle/40 px-5 py-4">
                    <div className="grid gap-2.5 md:grid-cols-2">
                      {q.options.map((opt, idx) => (
                        <div
                          key={opt.id}
                          className={cn(
                            'space-y-1 rounded-control border p-3 text-[13px]',
                            opt.isCorrect ? 'border-attained/30 bg-attained-soft' : 'border-line bg-surface',
                          )}
                        >
                          <div className="flex items-start gap-2 font-medium text-ink">
                            <span
                              className={cn(
                                'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                                opt.isCorrect ? 'bg-attained text-white' : 'bg-subtle text-muted',
                              )}
                            >
                              {String.fromCharCode(65 + idx)}
                            </span>
                            <span className="min-w-0">
                              <MathText text={opt.text} />
                              {opt.isCorrect && <span className="ml-1 text-attained">· {t('Correct')}</span>}
                            </span>
                          </div>
                          {opt.misconceptionId && <div className="pl-7 font-mono text-[11px] text-accent-text">{opt.misconceptionId}</div>}
                          {opt.reasoningPathway && <p className="m-0 pl-7 text-xs leading-5 text-muted">{opt.reasoningPathway}</p>}
                        </div>
                      ))}
                    </div>
                    {q.explanation && (
                      <div className="text-[13px] leading-6 text-muted">
                        <strong className="font-semibold text-ink">{t('Explanation')}:</strong> <MathText text={q.explanation} />
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
