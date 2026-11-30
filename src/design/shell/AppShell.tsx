/**
 * AppShell: the one frame for the professor portal, the student portal and the Live Studio.
 * Desktop: fixed sidebar (collapsible to an icon rail) + sticky top bar.
 * Below lg: top bar with a menu button that opens the same navigation as a side sheet.
 *
 * Built from the HorizonX kit layout patterns (Agent monitor / Kanban workspaces) and the
 * kit's Dialog sheet, Menu and Tooltip primitives.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronsLeft, ChevronsRight, Globe, LogOut, Menu as MenuIcon, Moon, Sun } from "lucide-react";
import { BrandLogo } from "../../components/BrandLogo";
import { useApp, type AppLocale } from "../../context/AppContext";
import { useT } from "../../i18n/t";
import { Button } from "../ui/Button";
import { DialogRoot, SheetContent, DialogCloseButton } from "../ui/Dialog";
import { MenuContent, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from "../ui/Menu";
import { Tooltip } from "../ui/Tooltip";
import { cn } from "../ui/cn";
import { useMediaQuery } from "../ui/useMediaQuery";

export type NavItem = {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  onSelect: () => void;
  badge?: ReactNode;
  disabled?: boolean;
};

export type NavGroup = {
  label?: string;
  items: NavItem[];
};

const COLLAPSE_KEY = "conceptlens_sidebar_collapsed";

export function AppShell({
  portalLabel,
  nav,
  sidebarTop,
  sidebarFooter,
  topbarLeft,
  topbarRight,
  children,
  contentClassName,
  homeHref = "/",
}: {
  portalLabel: string;
  nav: NavGroup[];
  sidebarTop?: ReactNode;
  sidebarFooter?: ReactNode;
  topbarLeft?: ReactNode;
  topbarRight?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
  homeHref?: string;
}) {
  const t = useT();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      // Not persisted; still applied.
    }
  }, [collapsed]);

  useEffect(() => {
    if (desktop) setDrawerOpen(false);
  }, [desktop]);

  const rail = desktop && collapsed;

  const navList = (compact: boolean, onAfterSelect?: () => void) => (
    <nav aria-label={t("Primary navigation")} className="flex flex-col gap-5">
      {nav.map((group, gi) => (
        <div key={gi} className="flex flex-col gap-0.5">
          {group.label && !compact && (
            <p className="m-0 px-2.5 pb-1.5 text-overline font-semibold tracking-[0.08em] text-faint uppercase">{group.label}</p>
          )}
          {group.label && compact && gi > 0 && <span aria-hidden className="mx-auto mb-2 h-px w-6 bg-line" />}
          {group.items.map((item) => {
            const button = (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                aria-current={item.active ? "page" : undefined}
                aria-label={compact ? item.label : undefined}
                onClick={() => {
                  item.onSelect();
                  onAfterSelect?.();
                }}
                className={cn(
                  "group relative flex h-9 w-full items-center gap-2.5 rounded-control text-left text-sm font-medium transition-colors duration-120 disabled:opacity-45 [&_svg]:size-[18px] [&_svg]:shrink-0",
                  compact ? "justify-center px-0" : "px-2.5",
                  item.active ? "bg-accent-soft text-accent-text" : "text-muted hover:bg-hover hover:text-ink",
                )}
              >
                {item.active && !compact && <span aria-hidden className="absolute top-2 bottom-2 -left-3 w-[3px] rounded-r-full bg-accent" />}
                <span className={cn(item.active ? "text-accent-text" : "text-faint group-hover:text-muted")}>{item.icon}</span>
                {!compact && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                {!compact && item.badge}
              </button>
            );
            return compact ? (
              <Tooltip key={item.id} label={item.label} side="right">
                {button}
              </Tooltip>
            ) : (
              button
            );
          })}
        </div>
      ))}
    </nav>
  );

  const sidebarBody = (compact: boolean, onAfterSelect?: () => void) => (
    <>
      <div
        className={cn(
          "flex h-[var(--ui-topbar-h)] shrink-0 items-center border-b border-line",
          compact ? "justify-center px-2" : "justify-between px-4",
          onAfterSelect && "pr-14",
        )}
      >
        <Link to={homeHref} className="flex min-w-0 items-center gap-2 rounded-control" aria-label="ConceptLens">
          <BrandLogo variant={compact ? "icon" : "horizontal"} size="sm" />
        </Link>
        {!compact && <span className="ml-2 truncate rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-muted">{portalLabel}</span>}
      </div>
      {sidebarTop && !compact && <div className="border-b border-line px-3 py-3">{sidebarTop}</div>}
      <div className={cn("scroll-thin min-h-0 flex-1 overflow-y-auto py-4", compact ? "px-2" : "px-3")}>{navList(compact, onAfterSelect)}</div>
      {sidebarFooter && <div className={cn("border-t border-line", compact ? "px-2 py-3" : "px-3 py-3")}>{sidebarFooter}</div>}
    </>
  );

  return (
    <div className="min-h-dvh bg-page text-ink">
      {desktop && (
        <aside
          className={cn(
            "no-print fixed inset-y-0 left-0 z-30 flex flex-col border-r border-line bg-sidebar transition-[width] duration-200 ease-ui-out",
            rail ? "w-[68px]" : "w-[var(--ui-sidebar-w)]",
          )}
        >
          {sidebarBody(rail)}
          <div className={cn("border-t border-line py-2", rail ? "px-2" : "px-3")}>
            <Button
              variant="ghost"
              size="sm"
              className={cn("w-full text-faint", rail ? "justify-center px-0" : "justify-start")}
              onClick={() => setCollapsed((v) => !v)}
              aria-label={rail ? t("Expand sidebar") : t("Collapse sidebar")}
            >
              {rail ? <ChevronsRight aria-hidden /> : <ChevronsLeft aria-hidden />}
              {!rail && t("Collapse sidebar")}
            </Button>
          </div>
        </aside>
      )}

      <div className={cn("print-shell-reset flex min-h-dvh flex-col", desktop && (rail ? "pl-[68px]" : "pl-[var(--ui-sidebar-w)]"))}>
        <header className="no-print sticky top-0 z-20 flex h-[var(--ui-topbar-h)] shrink-0 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-surface/75 sm:px-6">
          {!desktop && (
            <DialogRoot open={drawerOpen} onOpenChange={setDrawerOpen}>
              <Button variant="ghost" size="icon" aria-label={t("Open navigation")} onClick={() => setDrawerOpen(true)}>
                <MenuIcon aria-hidden />
              </Button>
              <SheetContent label={t("Primary navigation")} className="w-[min(300px,calc(100vw-48px))]">
                <div className="absolute top-3 right-3 z-10">
                  <DialogCloseButton label={t("Close")} />
                </div>
                {sidebarBody(false, () => setDrawerOpen(false))}
              </SheetContent>
            </DialogRoot>
          )}
          {!desktop && (
            <Link to={homeHref} className="shrink-0 rounded-control" aria-label="ConceptLens">
              <BrandLogo variant="icon" size="sm" />
            </Link>
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2">{topbarLeft}</div>
          <div className="flex shrink-0 items-center gap-1.5">
            {topbarRight}
            <LanguageMenu />
            <ThemeButton />
          </div>
        </header>
        <main className={cn("print-shell-reset mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8", contentClassName)}>{children}</main>
      </div>
    </div>
  );
}

const LOCALES: Array<{ value: AppLocale; label: string; short: string }> = [
  { value: "en", label: "English", short: "EN" },
  { value: "fr", label: "Français", short: "FR" },
  { value: "ar", label: "العربية (RTL)", short: "AR" },
];

export function LanguageMenu() {
  const { locale, setLocale } = useApp();
  const t = useT();
  const current = LOCALES.find((l) => l.value === locale) ?? LOCALES[0];
  return (
    <MenuRoot>
      <MenuTrigger render={<Button variant="ghost" size="sm" aria-label={t("Language")} className="gap-1.5 px-2 text-muted" />}>
        <Globe aria-hidden className="size-4" />
        <span className="text-xs font-semibold">{current.short}</span>
      </MenuTrigger>
      <MenuContent align="end" aria-label={t("Language")}>
        <MenuRadioGroup value={locale} onValueChange={(v) => setLocale(v as AppLocale)}>
          {LOCALES.map((l) => (
            <MenuRadioItem key={l.value} value={l.value}>
              {l.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </MenuRoot>
  );
}

export function ThemeButton() {
  const { theme, toggleTheme } = useApp();
  const t = useT();
  const label = theme === "dark" ? t("Switch to light mode") : t("Switch to dark mode");
  return (
    <Tooltip label={label} side="bottom">
      <Button variant="ghost" size="icon" aria-label={label} onClick={toggleTheme} className="text-muted">
        {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
      </Button>
    </Tooltip>
  );
}

/** Identity block for the sidebar footer. */
export function SidebarUser({ name, subtitle, onSignOut }: { name: string; subtitle: string; onSignOut: () => void }) {
  const t = useT();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-text">{initials || "?"}</span>
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate text-[13px] font-semibold text-ink">{name}</p>
        <p className="m-0 truncate text-xs text-faint">{subtitle}</p>
      </div>
      <Tooltip label={t("Sign Out")}>
        <Button variant="ghost" size="icon-sm" aria-label={t("Sign Out")} onClick={onSignOut} className="text-faint hover:text-danger">
          <LogOut aria-hidden />
        </Button>
      </Tooltip>
    </div>
  );
}
