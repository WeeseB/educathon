/**
 * Menu: Base UI Menu (MIT) with the kit styling. Keyboard (arrows, Home/End, typeahead, Esc),
 * focus return and ARIA come from Base UI. Compose: MenuRoot > MenuTrigger + MenuContent > items.
 */
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export const MenuRoot = BaseMenu.Root;
export const MenuTrigger = BaseMenu.Trigger;
export const MenuRadioGroup = BaseMenu.RadioGroup;
export const MenuGroup = BaseMenu.Group;

export const FLOAT_PANEL = "rounded-card border border-line bg-surface text-ink shadow-float outline-none";
const ITEM =
  "flex min-h-9 cursor-default items-center gap-2.5 rounded-[8px] px-2.5 text-sm text-ink outline-none select-none data-[disabled]:opacity-45 data-[highlighted]:bg-hover [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted";

export function MenuContent({
  children,
  side = "bottom",
  align = "start",
  sideOffset = 6,
  className,
  "aria-label": ariaLabel,
}: {
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner side={side} align={align} sideOffset={sideOffset} collisionPadding={12} className="z-50 outline-none">
        <BaseMenu.Popup aria-label={ariaLabel} className={cn(FLOAT_PANEL, "float-motion min-w-48 p-1", className)}>
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export function MenuItem({ className, tone, ...props }: BaseMenu.Item.Props & { tone?: "danger" }) {
  return (
    <BaseMenu.Item
      className={cn(ITEM, tone === "danger" && "text-danger [&>svg]:text-danger", typeof className === "string" ? className : undefined)}
      {...props}
    />
  );
}

export function MenuRadioItem({ className, children, ...props }: BaseMenu.RadioItem.Props) {
  return (
    <BaseMenu.RadioItem className={cn(ITEM, "pr-8 relative", typeof className === "string" ? className : undefined)} {...props}>
      {children}
      <BaseMenu.RadioItemIndicator className="absolute right-2.5 flex text-accent-text" keepMounted={false}>
        <Check aria-hidden className="size-4" />
      </BaseMenu.RadioItemIndicator>
    </BaseMenu.RadioItem>
  );
}

export function MenuGroupLabel({ className, ...props }: BaseMenu.GroupLabel.Props) {
  return <BaseMenu.GroupLabel className={cn("px-2.5 pt-2 pb-1 text-xs font-medium text-faint", typeof className === "string" ? className : undefined)} {...props} />;
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="mx-1 my-1 h-px bg-line" />;
}
