/** Hover card: Base UI Preview Card (MIT). Opens on hover and on keyboard focus of a link. */
import { PreviewCard } from "@base-ui/react/preview-card";
import type { ReactElement, ReactNode } from "react";
import { cn } from "./cn";
import { FLOAT_PANEL } from "./Menu";

export function HoverCard({ trigger, children, className }: { trigger: ReactElement; children: ReactNode; className?: string }) {
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger render={trigger} delay={200} closeDelay={120} />
      <PreviewCard.Portal>
        <PreviewCard.Positioner side="top" sideOffset={8} collisionPadding={12} className="z-50">
          <PreviewCard.Popup data-testid="hover-card" className={cn(FLOAT_PANEL, "float-motion w-72 max-w-[calc(100vw-24px)] p-3", className)}>{children}</PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
