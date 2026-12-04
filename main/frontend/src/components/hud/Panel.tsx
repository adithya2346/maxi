import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type PanelProps = {
  label: string;
  children: ReactNode;
  right?: ReactNode;
  className?: string;
  bodyClassName?: string;
};

/** Hairline instrument bezel: label rail on top, content below, amber/cyan corner ticks. */
export function Panel({ label, children, right, className, bodyClassName }: PanelProps) {
  return (
    <section
      className={cn(
        "relative flex min-h-0 flex-col border border-hud-line bg-panel/55 corner-ticks",
        className,
      )}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-hud-line/70 bg-panel-strong/45 px-2.5 py-1">
        <h2 className="truncate text-[9.5px] font-medium uppercase tracking-[0.24em] text-primary/90">
          {label}
        </h2>
        {right ?? null}
      </header>
      <div className={cn("min-h-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Small uppercase readout used inside panel headers and status rails. */
export function Readout({
  label,
  value,
  tone = "cool",
}: {
  label: string;
  value: string;
  tone?: "warm" | "cool" | "muted";
}) {
  return (
    <span className="flex items-baseline gap-1.5 text-[9.5px] uppercase tracking-[0.16em]">
      <span className="text-muted-foreground/70">{label}</span>
      <span
        className={cn(
          "tabular font-medium",
          tone === "warm" && "text-signal-cool",
          tone === "cool" && "text-signal-cool",
          tone === "muted" && "text-muted-foreground",
        )}
      >
        {value}
      </span>
    </span>
  );
}

/** Thin segmented track that reads as a HUD meter rather than a progress bar. */
export function Meter({
  value,
  tone = "mix",
  className,
}: {
  value: number;
  tone?: "mix" | "warm" | "cool" | "alert";
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("relative h-1.5 w-full overflow-hidden border border-hud-line/60 bg-void/70", className)}>
      <div
        className={cn(
          "h-full transition-[width] duration-700 ease-out",
          tone === "mix" && "mix-bar",
          tone === "warm" && "bg-signal",
          tone === "cool" && "bg-signal-cool",
          tone === "alert" && "bg-alert",
        )}
        style={{ width: `${pct}%` }}
      />
      <div className="pointer-events-none absolute inset-0 flex">
        {Array.from({ length: 12 }).map((_, i) => (
          <span key={i} className="h-full w-full border-r border-void/70 last:border-r-0" />
        ))}
      </div>
    </div>
  );
}
