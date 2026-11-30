/**
 * Recharts colours from the design tokens. Values are read from CSS variables at render time, so
 * charts follow light/dark and any future brand change. Re-read when the theme changes:
 *   const c = useChartTheme();  <Bar fill={c.series[0]} />
 */
import { useMemo } from "react";
import { useApp } from "../context/AppContext";

const FALLBACK = {
  series: ["#4f46e5", "#0d9488", "#d97706", "#db2777", "#0284c7"],
  grid: "#e7e7ec",
  axis: "#6e6e7a",
  attained: "#0f766e",
  gap: "#be123c",
  partial: "#b45309",
  accent: "#3730a3",
  text: "#16161d",
  surface: "#ffffff",
  border: "#e4e4e9",
};

export type ChartTheme = typeof FALLBACK;

function read(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function readChartTheme(): ChartTheme {
  return {
    series: [1, 2, 3, 4, 5].map((n, i) => read(`--ui-chart-${n}`, FALLBACK.series[i])),
    grid: read("--ui-chart-grid", FALLBACK.grid),
    axis: read("--ui-chart-axis", FALLBACK.axis),
    attained: read("--ui-attained", FALLBACK.attained),
    gap: read("--ui-gap", FALLBACK.gap),
    partial: read("--ui-partial", FALLBACK.partial),
    accent: read("--ui-accent", FALLBACK.accent),
    text: read("--ui-text", FALLBACK.text),
    surface: read("--ui-surface", FALLBACK.surface),
    border: read("--ui-border", FALLBACK.border),
  };
}

export function useChartTheme(): ChartTheme {
  const { theme } = useApp();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => readChartTheme(), [theme]);
}

/** Shared tooltip styling for Recharts <Tooltip contentStyle={...} />. */
export function tooltipStyle(c: ChartTheme) {
  return {
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: 10,
    color: c.text,
    fontSize: 12,
    boxShadow: "0 12px 32px -8px rgb(22 22 29 / 0.18)",
  } as const;
}
