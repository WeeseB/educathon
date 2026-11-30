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

/**
 * Ledger badges (ALMANAC chips and status):
 * - neutral / accent: quiet pill chips;
 * - status tones: a coloured dot and coloured text, no filled block.
 * Icons passed as children are hidden — the dot and wording carry the meaning.
 */
const CHIP: Partial<Record<BadgeTone, string>> = {
  neutral: "bg-subtle text-muted",
  accent: "bg-accent-soft text-accent-text",
};

const STATUS: Record<Exclude<BadgeTone, "neutral" | "accent">, string> = {
  success: "text-success",
  danger: "text-danger",
  warning: "text-warning",
  info: "text-info",
  attained: "text-attained",
  gap: "text-gap",
  partial: "text-partial",
  descriptive: "text-descriptive",
  formative: "text-formative",
  "not-graded": "text-not-graded",
};

export function Badge({
  tone = "neutral",
  size = "md",
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone; size?: "sm" | "md" }) {
  const chip = CHIP[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 leading-none font-medium whitespace-nowrap [&>svg]:hidden",
        size === "sm" ? "text-[11px]" : "text-[13px]",
        chip ? cn("rounded-full", size === "sm" ? "h-5 px-2" : "h-6 px-2.5", chip) : STATUS[tone as keyof typeof STATUS],
        className,
      )}
      {...props}
    >
      {!chip && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}
