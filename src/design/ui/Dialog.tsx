/**
 * Dialogs: Base UI Dialog and Alert Dialog (MIT). Focus trap, Esc, outside press, scroll lock and
 * focus return come from Base UI.
 *   DialogContent  centered dialog
 *   SheetContent   side sheet (mobile navigation, detail panels)
 *   ConfirmDialog  a yes/no alert dialog for destructive actions
 */
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { cn } from "./cn";

export const DialogRoot = Dialog.Root;
export const DialogTrigger = Dialog.Trigger;
export const DialogClose = Dialog.Close;
export const DialogTitle = Dialog.Title;
export const DialogDescription = Dialog.Description;

const BACKDROP = "fade-motion fixed inset-0 z-50 bg-scrim";

export function DialogContent({ children, className, initialFocus }: { children: ReactNode; className?: string; initialFocus?: Dialog.Popup.Props["initialFocus"] }) {
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className={BACKDROP} />
      <Dialog.Popup
        initialFocus={initialFocus}
        className={cn(
          "float-motion fixed top-1/2 left-1/2 z-50 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-card border border-line bg-surface p-5 text-ink shadow-float outline-none",
          className,
        )}
      >
        {children}
      </Dialog.Popup>
    </Dialog.Portal>
  );
}

export function SheetContent({ side = "left", label, children, className }: { side?: "left" | "right"; label: string; children: ReactNode; className?: string }) {
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className={BACKDROP} />
      <Dialog.Popup
        aria-label={label}
        className={cn(
          "sheet-motion fixed top-0 bottom-0 z-50 flex w-[min(320px,calc(100vw-48px))] flex-col bg-surface text-ink shadow-float outline-none",
          side === "left" ? "left-0 border-r border-line" : "right-0 border-l border-line",
          className,
        )}
        data-sheet-side={side}
      >
        {children}
      </Dialog.Popup>
    </Dialog.Portal>
  );
}

/** Close button for a dialog or sheet corner. */
export function DialogCloseButton({ label = "Close" }: { label?: string }) {
  return <Dialog.Close render={<Button variant="ghost" size="icon-sm" aria-label={label} />}>{<X aria-hidden />}</Dialog.Close>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  finalFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  /** Where focus goes after closing. Default: back to what had focus before. After a delete, point it at a stable control. */
  finalFocus?: AlertDialog.Popup.Props["finalFocus"];
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP} />
        <AlertDialog.Popup finalFocus={finalFocus} className="float-motion fixed top-1/2 left-1/2 z-50 w-[min(400px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-card border border-line bg-surface p-5 text-ink shadow-float outline-none">
          <AlertDialog.Title className="m-0 text-base font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 mb-0 text-sm leading-6 text-muted">{description}</AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Close render={<Button variant="outline" />}>Cancel</AlertDialog.Close>
            <Button
              variant="danger"
              onClick={() => {
                onConfirm();
                onOpenChange(false);
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
