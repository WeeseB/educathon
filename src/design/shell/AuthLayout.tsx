/**
 * Sign-in layout shared by the professor and student portals: brand bar, form card on the left,
 * an institutional panel on the right (stacks below the form on small screens).
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BrandLogo } from "../../components/BrandLogo";
import { LanguageMenu, ThemeButton } from "./AppShell";

export function AuthLayout({ audience, children, aside }: { audience: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <header className="flex h-16 items-center justify-between border-b border-line bg-surface px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link to="/" className="rounded-control" aria-label="ConceptLens">
            <BrandLogo variant="horizontal" size="sm" />
          </Link>
          <span className="hidden h-5 w-px bg-line sm:block" aria-hidden />
          <span className="hidden text-sm font-medium text-muted sm:block">{audience}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <LanguageMenu />
          <ThemeButton />
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center sm:px-6 sm:py-16">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-[20px] border border-line bg-surface shadow-float lg:grid-cols-[1.15fr_1fr]">
          <div className="p-6 sm:p-10">{children}</div>
          {aside && (
            <div className="relative flex flex-col overflow-hidden bg-brand-ink p-6 text-white sm:p-10">
              <div
                aria-hidden
                className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full opacity-40 blur-3xl"
                style={{ background: "radial-gradient(circle, #14b8a6 0%, transparent 70%)" }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
                  backgroundSize: "28px 28px",
                }}
              />
              <div className="relative flex flex-1 flex-col">{aside}</div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
