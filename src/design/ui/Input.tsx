import type { InputHTMLAttributes, Ref, TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

/** Field outline: --ui-border-input (3:1), accent ring on focus. */
export const FIELD =
  "w-full rounded-field border border-line bg-subtle text-ink placeholder:text-faint outline-none transition-[border-color,background-color] duration-120 hover:bg-hover focus-visible:border-ink focus-visible:bg-surface focus-visible:outline-none aria-[invalid=true]:border-danger";

export function Input({ className, ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cn(FIELD, "h-9 px-3.5 text-sm", className)} {...props} />;
}

export function Textarea({ className, ref, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={cn(FIELD, "min-h-20 resize-none px-3 py-2 text-sm leading-6", className)} {...props} />;
}
