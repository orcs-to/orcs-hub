import type { TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, ...rest }: TextareaProps) {
  return (
    <textarea
      className={cn(
        "w-full rounded border border-ink-300 bg-white px-3 py-2 text-sm text-ink-800 placeholder:text-ink-400",
        "focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-400/30",
        "resize-y min-h-[8rem] font-mono",
        className,
      )}
      {...rest}
    />
  );
}
