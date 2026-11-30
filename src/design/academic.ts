/**
 * Academic visual semantics shared by every screen: attainment status → tone, attainment % →
 * heatmap cell. One mapping replaces the per-file emerald/rose/indigo choices.
 */
import type { BadgeTone } from "./ui/Badge";

export type AttainmentTone = "attained" | "gap" | "partial" | "descriptive" | "not-graded" | "formative";

/** Maps the status strings used across outcomeEngine results to a badge tone. */
export function attainmentTone(status: string | undefined | null): AttainmentTone {
  const s = (status ?? "").toLowerCase();
  if (!s) return "not-graded";
  if (s.includes("not met") || s.includes("gap") || s.includes("below") || s === "not_met" || s === "unmet") return "gap";
  if (s.includes("met") || s.includes("attained") || s.includes("achieved") || s === "met") return "attained";
  if (s.includes("partial") || s.includes("approach") || s.includes("progress") || s.includes("developing")) return "partial";
  if (s.includes("descriptive") || s.includes("insufficient") || s.includes("limited")) return "descriptive";
  if (s.includes("formative")) return "formative";
  return "not-graded";
}

/** CLO status codes from outcomeEngine → tone. */
export function cloStatusTone(code: string): AttainmentTone {
  switch (code) {
    case "below_target":
      return "gap";
    case "target_met_latest":
    case "cumulative_target_met":
    case "improvement_observed":
      return "attained";
    case "evidence_incomplete":
      return "partial";
    case "taught_not_assessed":
      return "descriptive";
    default:
      return "not-graded";
  }
}

export function badgeToneForAttainment(status: string | undefined | null): BadgeTone {
  return attainmentTone(status);
}

/**
 * Heatmap cell class for an attainment percentage against a threshold.
 * Five steps, diverging at the threshold so "just below" and "just above" read differently.
 */
export function heatClass(pct: number | null | undefined, threshold = 70): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return "bg-not-graded-soft text-faint";
  if (pct < threshold * 0.6) return "bg-heat-0 text-heat-text";
  if (pct < threshold * 0.85) return "bg-heat-1 text-heat-text";
  if (pct < threshold) return "bg-heat-2 text-heat-text";
  if (pct < threshold + (100 - threshold) / 2) return "bg-heat-3 text-heat-text";
  return "bg-heat-4 text-heat-text";
}

/** Delta (percentage points) cell class. */
export function deltaClass(delta: number | null | undefined): string {
  if (delta === null || delta === undefined || Number.isNaN(delta)) return "bg-not-graded-soft text-faint";
  if (delta > 0) return "bg-attained-soft text-attained";
  if (delta < 0) return "bg-gap-soft text-gap";
  return "bg-subtle text-muted";
}
