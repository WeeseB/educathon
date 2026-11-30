/** Popover: Base UI Popover (MIT) with the kit styling. Esc and outside click close; focus returns. */
import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { FLOAT_PANEL } from "./Menu";

export const PopoverRoot = BasePopover.Root;
export const PopoverTrigger = BasePopover.Trigger;
export const PopoverTitle = BasePopover.Title;
export const PopoverDescription = BasePopover.Description;
export const PopoverClose = BasePopover.Close;

export function PopoverContent({
  children,
  side = "bottom",
  align = "center",
  sideOffset = 8,
  className,
  initialFocus,
}: {
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  className?: string;
  initialFocus?: BasePopover.Popup.Props["initialFocus"];
}) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner side={side} align={align} sideOffset={sideOffset} collisionPadding={12} className="z-50 outline-none">
        <BasePopover.Popup initialFocus={initialFocus} className={cn(FLOAT_PANEL, "float-motion p-3", className)}>
          {children}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}
