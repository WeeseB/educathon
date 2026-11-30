/**
 * Tabs: an accessible tablist (role="tablist"/"tab", arrow keys, Home/End) styled like the kit's
 * segmented and underline tabs. Controlled: the page owns `value`, exactly as before.
 */
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

export type TabItem<V extends string> = {
  value: V;
  label: ReactNode;
  icon?: ReactNode;
  count?: number | string;
  disabled?: boolean;
};

export function Tabs<V extends string>({
  items,
  value,
  onChange,
  variant = "underline",
  label,
  className,
  size = "md",
}: {
  items: TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  variant?: "underline" | "segmented";
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = items.map((item, index) => ({ item, index })).filter(({ item }) => !item.disabled);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const position = enabled.findIndex((entry) => entry.index === index);
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (position + 1) % enabled.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (position - 1 + enabled.length) % enabled.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = enabled.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const target = enabled[next];
    refs.current[target.index]?.focus();
    onChange(target.item.value);
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "scroll-thin flex max-w-full overflow-x-auto",
        variant === "underline" ? "gap-5 border-b border-line" : "w-fit gap-0.5 rounded-full bg-subtle p-1",
        className,
      )}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "relative inline-flex shrink-0 items-center gap-2 font-medium whitespace-nowrap transition-colors duration-120 outline-offset-[-2px] disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
              size === "sm" ? "text-[13px]" : "text-sm",
              variant === "underline"
                ? cn(
                    "-mb-px border-b px-0.5", size === "sm" ? "h-8" : "h-10",
                    selected ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
                  )
                : cn(
                    "rounded-full",
                    size === "sm" ? "h-7 px-3" : "h-8 px-3.5",
                    selected ? "bg-surface text-ink shadow-[0_0_0_1px_rgb(0_0_0/0.05),0_1px_2px_rgb(0_0_0/0.06)]" : "text-muted hover:text-ink",
                  ),
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums",
                  selected ? "bg-ink text-page" : "bg-subtle text-muted",
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
