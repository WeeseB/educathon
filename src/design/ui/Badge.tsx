import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "success"
  | "danger"
  | "warning"
  | "info"
  | "attained"
  | "gap"
  | "partial"
  | "descriptive"
  | "formative"
  | "not-graded";

const TONE: Record<BadgeTone, string> = {
  neutral: "bg-subtle text-muted ring-line",
  accent: "bg-accent-soft text-accent-text ring-accent/15",
  success: "bg-success-soft text-success ring-success/15",
  danger: "bg-danger-soft text-danger ring-danger/15",
  warning: "bg-warning-soft text-warning ring-warning/20",
  info: "bg-info-soft text-info ring-info/15",
  attained: "bg-attained-soft text-attained ring-attained/20",
  gap: "bg-gap-soft text-gap ring-gap/20",
  partial: "bg-partial-soft text-partial ring-partial/20",
  descriptive: "bg-descriptive-soft text-descriptive ring-descriptive/20",
  formative: "bg-formative-soft text-formative ring-formative/20",
  "not-graded": "bg-not-graded-soft text-not-graded ring-line",
};

export function Badge({
  tone = "neutral",
  size = "md",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone; size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-medium leading-none whitespace-nowrap ring-1 ring-inset [&>svg]:size-3 [&>svg]:shrink-0",
        size === "sm" ? "h-5 px-1.5 text-[11px]" : "h-6 px-2 text-xs",
        TONE[tone],
        className,
      )}
      {...props}
    />
  );
}
