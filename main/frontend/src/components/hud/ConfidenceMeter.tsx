import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { Meter } from "./Panel";

/** Per-file-type reconstruction confidence: readout plus a segmented mix bar. */
export function ConfidenceMeter({
  label,
  value,
  icon,
  hint,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex items-center gap-2 border border-hud-line/50 bg-void/40 px-2 py-1.5">
      <span
        className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center border border-hud-line/70",
          value >= 90 ? "text-signal-cool" : value >= 80 ? "text-signal-cool" : "text-warn",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[10px] uppercase tracking-[0.14em] text-foreground/85">
            {label}
          </span>
          <span className="tabular text-[10px] font-medium text-signal-cool">{value.toFixed(1)}%</span>
        </div>
        <Meter value={value} className="mt-1" />
        {hint ? <span className="mt-0.5 block truncate text-[8.5px] text-muted-foreground">{hint}</span> : null}
      </div>
    </div>
  );
}
