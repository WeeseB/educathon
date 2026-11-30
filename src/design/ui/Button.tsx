import { Children, isValidElement, type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
/** sm 32 px, md 36 px, lg 40 px. icon and icon-sm are square; give them an aria-label. */
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "bg-subtle text-ink hover:bg-active",
  outline: "border border-ink/80 bg-transparent text-ink hover:bg-subtle",
  ghost: "bg-transparent text-muted hover:bg-hover hover:text-ink",
  danger: "bg-danger text-danger-fg hover:opacity-90",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-[13px]",
  md: "h-9 px-4 text-sm",
  lg: "h-11 px-5 text-[15px]",
  icon: "size-9 rounded-full [&>svg]:size-[18px]",
  "icon-sm": "size-7 rounded-full [&>svg]:size-4",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: Ref<HTMLButtonElement>;
};

/**
 * Pill button (ALMANAC): ink primary, quiet secondary, ink-outline ghost.
 * Decorative leading icons are hidden on text buttons; icon-only buttons, disclosure chevrons and
 * arrows still render.
 */
const KEEP_ICONS = new Set(["ChevronDown", "ChevronUp", "ArrowRight", "ChevronsUpDown", "ChevronRight", "ChevronLeft"]);

function iconName(node: ReactNode): string | null {
  if (!isValidElement(node)) return null;
  const type = node.type as { displayName?: string; render?: unknown };
  return typeof type === "object" && type !== null && typeof type.displayName === "string" ? type.displayName : null;
}

/** Drops decorative lucide icons from buttons that also carry a text label. */
function quietIcons(children: ReactNode): ReactNode {
  const items = Children.toArray(children);
  const hasLabel = items.some((c) => typeof c === "string" || typeof c === "number" || (isValidElement(c) && !iconName(c)));
  if (!hasLabel) return children;
  return items.filter((c) => {
    const name = iconName(c);
    return !name || KEEP_ICONS.has(name);
  });
}
export function Button({ variant = "secondary", size = "md", className, type = "button", ref, children, ...props }: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium tracking-[-0.005em] whitespace-nowrap select-none",
        "transition-[background-color,color,opacity,transform] duration-120 ease-ui-out active:scale-[0.97]",
        "disabled:pointer-events-none disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100",
        "[&>svg]:shrink-0",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...props}
    >
      {size === "icon" || size === "icon-sm" ? children : quietIcons(children)}
    </button>
  );
}
