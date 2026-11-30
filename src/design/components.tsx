/**
 * ConceptLens building blocks on top of the HorizonX kit primitives (src/design/ui).
 * Page structure: PageHeader → sections (SectionCard) → content (StatCard, DataFrame, EmptyState).
 */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./ui/cn";

export { cn };

/** Small uppercase label above a heading or a group. */
export function Overline({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase", className)} {...props} />;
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
    <header className={cn("flex flex-col gap-4 md:flex-row md:items-end md:justify-between", className)}>
      <div className="min-w-0 space-y-1.5">
        {eyebrow && <Overline>{eyebrow}</Overline>}
        <h1 className="m-0 text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {description && <p className="m-0 max-w-3xl text-sm leading-6 text-muted">{description}</p>}
        {meta && <div className="flex flex-wrap items-center gap-2 pt-1">{meta}</div>}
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
  return (
    <section id={id} className={cn("rounded-card border border-line bg-surface shadow-raise", className)}>
      {(title || actions) && (
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {title && <h2 className="m-0 text-[15px] leading-6 font-semibold text-ink">{title}</h2>}
            {description && <p className="m-0 mt-0.5 text-[13px] leading-5 text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(padded && "p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export type StatTone = "neutral" | "accent" | "attained" | "gap" | "partial" | "formative";

const STAT_ICON_TONE: Record<StatTone, string> = {
  neutral: "bg-subtle text-muted",
  accent: "bg-accent-soft text-accent-text",
  attained: "bg-attained-soft text-attained",
  gap: "bg-gap-soft text-gap",
  partial: "bg-partial-soft text-partial",
  formative: "bg-formative-soft text-formative",
};

/** KPI tile (HorizonX charts/kpi-cards pattern). */
export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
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
  return (
    <div className={cn("flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-raise", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="m-0 text-[13px] leading-5 font-medium text-muted">{label}</p>
        {icon && <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-[9px] [&>svg]:size-4", STAT_ICON_TONE[tone])}>{icon}</span>}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[26px] leading-none font-semibold tracking-tight text-ink tabular-nums">{value}</span>
        {unit && <span className="text-sm font-medium text-faint">{unit}</span>}
        {trend && (
          <span
            className={cn(
              "ml-auto rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums",
              trend.direction === "flat" ? "bg-subtle text-muted" : trendGood ? "bg-attained-soft text-attained" : "bg-gap-soft text-gap",
            )}
          >
            {trend.value}
          </span>
        )}
      </div>
      {hint && <p className="m-0 text-xs leading-5 text-faint">{hint}</p>}
      {children}
    </div>
  );
}

export function EmptyState({
  icon,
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
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line-strong bg-surface px-6 py-12 text-center", className)}>
      {icon && <span className="flex size-11 items-center justify-center rounded-full bg-subtle text-muted [&>svg]:size-5">{icon}</span>}
      <div className="space-y-1">
        <p className="m-0 text-[15px] font-semibold text-ink">{title}</p>
        {description && <p className="m-0 max-w-md text-sm leading-6 text-muted">{description}</p>}
      </div>
      {action}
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

/** Thin progress bar with optional threshold marker. */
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
      className={cn("relative h-1.5 w-full overflow-visible rounded-full bg-subtle", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-ui-out", fill)} style={{ width: `${pct}%` }} />
      {threshold !== undefined && (
        <span
          aria-hidden
          className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink/60"
          style={{ left: `calc(${Math.max(0, Math.min(100, (threshold / (max || 1)) * 100))}% - 1px)` }}
        />
      )}
    </div>
  );
}

/** Accessible on/off switch (settings/shared/Switch pattern). */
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
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150",
          checked ? "bg-accent" : "bg-active",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block size-4 rounded-full bg-white shadow-raise transition-transform duration-150 ease-ui-out",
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

/** Native select styled as a kit field (keeps form semantics and mobile pickers). */
export function SelectField({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 appearance-none rounded-control border border-input bg-surface bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-9 pl-3 text-sm text-ink outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ui-accent)_22%,transparent)]",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%236e6e7a%22 stroke-width=%222%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')]",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export type CalloutTone = "accent" | "partial" | "gap" | "attained" | "formative" | "neutral";

const CALLOUT_TONE: Record<CalloutTone, { box: string; icon: string }> = {
  accent: { box: "border-accent/20 bg-accent-soft", icon: "text-accent-text" },
  partial: { box: "border-partial/25 bg-partial-soft", icon: "text-partial" },
  gap: { box: "border-gap/20 bg-gap-soft", icon: "text-gap" },
  attained: { box: "border-attained/20 bg-attained-soft", icon: "text-attained" },
  formative: { box: "border-formative/20 bg-formative-soft", icon: "text-formative" },
  neutral: { box: "border-line bg-subtle", icon: "text-muted" },
};

/** Inline notice: demo-data disclosure, policy notes, warnings. */
export function Callout({
  tone = "neutral",
  icon,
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
  const t = CALLOUT_TONE[tone];
  return (
    <div className={cn("flex gap-3 rounded-card border px-4 py-3.5", t.box, className)}>
      {icon && <span className={cn("mt-0.5 shrink-0 [&>svg]:size-[18px]", t.icon)}>{icon}</span>}
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="m-0 text-sm font-semibold text-ink">{title}</p>}
        {children && <div className="text-[13px] leading-6 text-muted">{children}</div>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}
