import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, type, ...rest }: InputProps) {
  return (
    <input
      type={type ?? "text"}
      className={cn(
        "w-full rounded border border-ink-300 bg-white px-3 py-1.5 text-sm text-ink-800 placeholder:text-ink-400",
        "focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-400/30",
        "disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...rest}
    />
  );
}
