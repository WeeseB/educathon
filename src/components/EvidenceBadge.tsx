import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Layers,
  MinusCircle,
  Sparkles,
} from 'lucide-react';
import type { EvidenceState } from '../types/domain';

export const EVIDENCE_STATE_META: Record<
  EvidenceState,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    cellBgClass: string;
    description: string;
  }
> = {
  improvement_observed: {
    label: 'Improvement observed',
    shortLabel: 'Improved',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    cellBgClass:
      'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300',
    description:
      'After an educational intervention, the student answered a targeted verification question accurately where earlier responses supported this misconception.',
  },
  repeated_indication: {
    label: 'Repeated indication',
    shortLabel: 'Repeated',
    textClass: 'text-violet-700 dark:text-violet-400',
    cellBgClass:
      'bg-violet-50 dark:bg-violet-950/60 border-violet-200 dark:border-violet-800/70 text-violet-800 dark:text-violet-300',
    description:
      'Two or more distinct questions produced responses consistent with this reasoning pattern.',
  },
  preliminary_indication: {
    label: 'Preliminary indication',
    shortLabel: 'Preliminary',
    textClass: 'text-amber-700 dark:text-amber-400',
    cellBgClass:
      'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300',
    description:
      'One distinct question produced a response consistent with this pattern; gather additional evidence before drawing conclusions.',
  },
  mixed_evidence: {
    label: 'Mixed evidence',
    shortLabel: 'Mixed',
    textClass: 'text-sky-700 dark:text-sky-400',
    cellBgClass:
      'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800/70 text-sky-800 dark:text-sky-300',
    description:
      'Both supporting and contradictory responses were recorded across relevant questions.',
  },
  further_assessment_recommended: {
    label: 'Further assessment recommended',
    shortLabel: 'Check further',
    textClass: 'text-slate-700 dark:text-slate-300',
    cellBgClass:
      'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300',
    description: 'Non-diagnostic or inconsistent answers prevent a clear instructional conclusion.',
  },
  insufficient_evidence: {
    label: 'Insufficient evidence',
    shortLabel: 'No signal',
    textClass: 'text-slate-500 dark:text-slate-400',
    cellBgClass:
      'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400',
    description: 'No diagnostic misconception evidence observed across answered questions.',
  },
};

export const EvidenceStateLabel: React.FC<{
  state: EvidenceState;
  compact?: boolean;
}> = ({ state, compact = false }) => {
  const meta = EVIDENCE_STATE_META[state];
  const Icon =
    state === 'improvement_observed'
      ? CheckCircle2
      : state === 'repeated_indication'
        ? Layers
        : state === 'preliminary_indication'
          ? AlertCircle
          : state === 'mixed_evidence'
            ? HelpCircle
            : state === 'further_assessment_recommended'
              ? Sparkles
              : MinusCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}
      title={meta.description}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
};
