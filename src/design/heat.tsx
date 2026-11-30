import type { ReactNode } from "react";
import { useT } from "../i18n/t";
import type { AttainmentTone } from "./academic";
import { cn } from "./ui/cn";

/** Legend for the attainment heatmap and the Δ (pp) view. */
export function HeatLegend({ mode, threshold }: { mode: "latest" | "cumulative" | "delta"; threshold: number }) {
  const t = useT();
  if (mode === "delta") {
    return (
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted" aria-label={t("Legend")}>
        <LegendSwatch className="bg-gap-soft" label={t("Declined")} />
        <LegendSwatch className="bg-subtle" label={t("No change")} />
        <LegendSwatch className="bg-attained-soft" label={t("Improved")} />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted" aria-label={t("Legend")}>
      <span className="flex items-center gap-1.5">
        <span className="flex overflow-hidden rounded-[4px] ring-1 ring-line">
          {["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"].map((c) => (
            <span key={c} className={cn("h-3 w-5", c)} />
          ))}
        </span>
        <span className="tabular-nums">0% → 100%</span>
      </span>
      <span className="tabular-nums">{t("Threshold {n}%", { n: threshold })}</span>
      <LegendSwatch className="bg-descriptive-soft" label={t("Descriptive")} />
      <LegendSwatch className="bg-[repeating-linear-gradient(135deg,var(--ui-subtle)_0_3px,transparent_3px_6px)]" label={t("No evidence")} />
    </div>
  );
}

function LegendSwatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-3 rounded-[3px] ring-1 ring-line", className)} />
      {label}
    </span>
  );
}

const TILE_TONE: Partial<Record<AttainmentTone, string>> = {
  attained: "text-attained",
  gap: "text-gap",
  partial: "text-partial",
};

/** Compact right-aligned metric used on CLO cards. */
export function MetricTile({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: AttainmentTone }) {
  return (
    <div className="min-w-[112px] rounded-control border border-line bg-subtle/50 px-3.5 py-2.5 text-right">
      <div className="text-overline font-semibold tracking-[0.06em] text-faint uppercase">{label}</div>
      <div className={cn("mt-0.5 text-xl font-semibold tabular-nums", (tone && TILE_TONE[tone]) || "text-ink")}>{value}</div>
      {hint && <div className="text-[11px] text-faint tabular-nums">{hint}</div>}
    </div>
  );
}
