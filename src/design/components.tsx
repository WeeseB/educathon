/**
 * ConceptLens building blocks in the "Ledger" style (adapted from HorizonX ALMANAC):
 * serif headings and figures, sentence-case labels, hairline paper cards, no decorative icon tiles.
 * Props are unchanged from the first redesign; `icon` props are accepted but intentionally not
 * rendered as decoration (colour and type carry meaning instead).
 */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./ui/cn";

export { cn };

/** Small label above a heading or a group. Sentence case, muted (ALMANAC eyebrow). */
export function Overline({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("m-0 text-[13px] leading-5 font-medium text-muted", className)} {...props} />;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  meta,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-col gap-5 border-b border-line pb-6 md:flex-row md:items-end md:justify-between", className)}>
      <div className="min-w-0 space-y-2">
        {eyebrow && <Overline>{eyebrow}</Overline>}
        <h1 className="m-0 font-serif text-[30px] leading-[1.15] tracking-[-0.015em] text-ink sm:text-[38px]">{title}</h1>
        {description && <p className="m-0 max-w-[62ch] text-[15px] leading-6 text-muted">{description}</p>}
        {meta && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">{meta}</div>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  padded = true,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  padded?: boolean;
  id?: string;
}) {
  const hasHead = Boolean(title || actions);
  return (
    <section id={id} className={cn("rounded-card border border-line bg-surface", className)}>
      {(title || actions) && (
        <div className="flex flex-col gap-3 px-6 pt-5 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {title && <h2 className="m-0 font-serif text-[20px] leading-7 text-ink">{title}</h2>}
            {description && <p className="m-0 mt-0.5 text-[13px] leading-5 text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(padded && "px-6 pb-6", padded && !hasHead && "pt-6", !padded && hasHead && "border-t border-line", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

export type StatTone = "neutral" | "accent" | "attained" | "gap" | "partial" | "formative";

const STAT_DOT: Record<StatTone, string | null> = {
  neutral: null,
  accent: null,
  attained: "bg-attained",
  gap: "bg-gap",
  partial: "bg-partial",
  formative: "bg-formative",
};

/** Key figure (ALMANAC stat): label, serif italic numeral, one line of context. No icon tile. */
export function StatCard({
  label,
  value,
  unit,
  hint,
  tone = "neutral",
  trend,
  className,
  children,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  trend?: { value: string; direction: "up" | "down" | "flat"; positive?: boolean };
  className?: string;
  children?: ReactNode;
}) {
  const trendGood = trend ? trend.positive ?? trend.direction === "up" : false;
  const dot = STAT_DOT[tone];
  return (
    <div className={cn("flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface px-5 pt-4 pb-5", className)}>
      <p className="m-0 flex items-center gap-2 text-[13px] leading-5 text-muted">
        {dot && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dot)} />}
        {label}
      </p>
      <div className="flex items-baseline gap-2">
        <span className="figure-num text-[44px] leading-none text-ink">{value}</span>
        {unit && <span className="text-sm text-muted">{unit}</span>}
        {trend && (
          <span
            className={cn(
              "ml-auto text-[13px] font-medium tabular-nums",
              trend.direction === "flat" ? "text-muted" : trendGood ? "text-attained" : "text-gap",
            )}
          >
            {trend.value}
          </span>
        )}
      </div>
      {hint && <p className="m-0 text-[13px] leading-5 text-muted">{hint}</p>}
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line-strong bg-surface px-6 py-14 text-center", className)}>
      <p className="m-0 font-serif text-[20px] leading-7 text-ink">{title}</p>
      {description && <p className="m-0 max-w-md text-sm leading-6 text-muted">{description}</p>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

/** Scroll container for wide data (gradebook, matrices): scrolls inside, never the page. */
export function DataFrame({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <div
      role={label ? "region" : undefined}
      aria-label={label}
      tabIndex={label ? 0 : undefined}
      className={cn("scroll-thin relative max-w-full overflow-auto rounded-card border border-line bg-surface", className)}
    >
      {children}
    </div>
  );
}

/** Hairline progress bar with an optional threshold tick. */
export function ProgressBar({
  value,
  max = 100,
  threshold,
  tone = "accent",
  label,
  className,
}: {
  value: number;
  max?: number;
  threshold?: number;
  tone?: "accent" | "attained" | "gap" | "partial";
  label?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  const fill = { accent: "bg-accent", attained: "bg-attained", gap: "bg-gap", partial: "bg-partial" }[tone];
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className={cn("relative h-1 w-full overflow-visible rounded-full bg-active", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-ui-out", fill)} style={{ width: `${pct}%` }} />
      {threshold !== undefined && (
        <span
          aria-hidden
          className="absolute -top-1.5 h-4 w-px bg-ink/70"
          style={{ left: `${Math.max(0, Math.min(100, (threshold / (max || 1)) * 100))}%` }}
        />
      )}
    </div>
  );
}

/** Accessible on/off switch. */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("inline-flex cursor-pointer items-start gap-3 select-none", disabled && "cursor-not-allowed opacity-50", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150", checked ? "bg-accent" : "bg-active")}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block size-4 rounded-full bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.15)] transition-transform duration-150 ease-ui-out",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description && <span className="block text-xs leading-5 text-muted">{description}</span>}
      </span>
    </label>
  );
}

/** Native select styled as a pill field (keeps form semantics and mobile pickers). */
export function SelectField({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 appearance-none rounded-full border border-line bg-subtle bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9 pl-4 text-sm text-ink outline-none transition-colors hover:bg-hover focus-visible:border-ink focus-visible:bg-surface",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2372757d%22 stroke-width=%222%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')]",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export type CalloutTone = "accent" | "partial" | "gap" | "attained" | "formative" | "neutral";

const CALLOUT_RULE: Record<CalloutTone, string> = {
  accent: "border-l-accent-text bg-accent-soft",
  partial: "border-l-partial bg-partial-soft",
  gap: "border-l-gap bg-gap-soft",
  attained: "border-l-attained bg-attained-soft",
  formative: "border-l-formative bg-formative-soft",
  neutral: "border-l-line-strong bg-subtle",
};

/** Margin note: a tinted panel with a coloured left rule. No icon. */
export function Callout({
  tone = "neutral",
  title,
  children,
  action,
  className,
}: {
  tone?: CalloutTone;
  icon?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-r-[14px] border-l-2 px-5 py-4", CALLOUT_RULE[tone], className)}>
      <div className="min-w-0 space-y-1">
        {title && <p className="m-0 text-sm font-medium text-ink">{title}</p>}
        {children && <div className="text-[13px] leading-6 text-muted">{children}</div>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}
