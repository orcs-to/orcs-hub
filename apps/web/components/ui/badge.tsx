import type { MissionStatus, RiskLevel } from "@orcs-to/core";
import type { HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "info" | "warn" | "success" | "danger";
};

const toneClasses: Record<NonNullable<BadgeProps["tone"]>, string> = {
  neutral: "bg-ink-100 text-ink-700 border-ink-200",
  info: "bg-blue-50 text-blue-700 border-blue-200",
  warn: "bg-amber-50 text-amber-700 border-amber-200",
  success: "bg-green-50 text-green-700 border-green-200",
  danger: "bg-red-50 text-red-700 border-red-200",
};

export function Badge({ tone = "neutral", className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-medium",
        toneClasses[tone],
        className,
      )}
      {...rest}
    />
  );
}

type Tone = NonNullable<BadgeProps["tone"]>;

const statusToTone: Record<MissionStatus, Tone> = {
  draft: "neutral",
  ready: "info",
  running: "info",
  checkpointed: "warn",
  succeeded: "success",
  failed: "danger",
  cancelled: "neutral",
};

export function MissionStatusBadge({ status }: { status: MissionStatus }) {
  return <Badge tone={statusToTone[status]}>{status}</Badge>;
}

const riskToTone: Record<RiskLevel, Tone> = {
  low: "success",
  medium: "warn",
  high: "danger",
  critical: "danger",
};

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  return <Badge tone={riskToTone[risk]}>{risk}</Badge>;
}
