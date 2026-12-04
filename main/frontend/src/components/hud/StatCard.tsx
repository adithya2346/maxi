import { cn } from "@/lib/utils";
import { Sparkline } from "./Sparkline";

/** Top stat strip cell: label, big readout, sub-line and a live trend trace. */
export function StatCard({
  label,
  value,
  unit,
  sub,
  values,
  tone = "warm",
}: {
  label: string;
  value: string;
  unit?: string;
  sub: string;
  values: number[];
  tone?: "warm" | "cool";
}) {
  return (
    <div className="relative flex min-w-0 flex-col justify-between border border-hud-line bg-panel/55 px-2.5 py-1.5">
      <div className="flex items-start justify-between gap-2">
        <span className="truncate text-[9px] uppercase tracking-[0.22em] text-muted-foreground">
          {label}
        </span>
        <span
          className={cn(
            "mt-0.5 h-1 w-1 shrink-0 rounded-full animate-pulse-soft",
            tone === "warm" ? "bg-signal" : "bg-signal-cool",
          )}
        />
      </div>
      <div className="flex items-end justify-between gap-2">
        <p className="min-w-0">
          <span
            className={cn(
              "font-display text-[19px] leading-none font-bold tabular",
              tone === "warm" ? "text-signal-cool text-glow" : "text-signal-cool text-glow-cool",
            )}
          >
            {value}
          </span>
          {unit ? <span className="ml-1 text-[10px] text-muted-foreground">{unit}</span> : null}
          <span className="block truncate text-[9px] tracking-[0.08em] text-muted-foreground/80">
            {sub}
          </span>
        </p>
        <Sparkline
          values={values}
          className={cn("h-6 w-16 shrink-0", tone === "warm" ? "text-signal-cool/70" : "text-signal-cool/70")}
        />
      </div>
    </div>
  );
}
