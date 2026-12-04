import { useState, type ReactNode } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Activity, Archive, FileCheck2, Minus, RefreshCw, RotateCcw, ScanSearch, Shield, Square, Wrench, X } from "lucide-react";

import { useAegis, useElapsed } from "@/lib/aegis-store";
import { DeletionRecoveryOverlay } from "./DeletionRecoveryOverlay";

const NAV = [
  { to: "/", label: "Deep Scan", icon: ScanSearch },
  { to: "/recover", label: "Recover", icon: RotateCcw },
  { to: "/vault", label: "Vault", icon: Archive },
  { to: "/repair", label: "Repair", icon: Wrench },
  { to: "/evidence", label: "Evidence", icon: FileCheck2 },
] as const;

/** Desktop window chrome: title bar, icon rail, status bar. Gold on black. */
export function WindowFrame({ children }: { children: ReactNode }) {
  const { scanning, progress, throughput, pendingDeletions, scanFolder, refreshNow } = useAegis();
  const elapsed = useElapsed();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      try {
        await scanFolder();
      } catch {
        // continue refreshing UI even if scanFolder fails
      }
      await refreshNow();
      window.dispatchEvent(new CustomEvent("aegis:refresh"));
      await router.invalidate();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="hud-grid flex h-screen w-screen items-center justify-center bg-void p-3">
      <div className="relative flex h-full w-full flex-col overflow-hidden border border-hud-line bg-background panel-glow">
        <header className="flex h-8 shrink-0 items-center justify-between border-b border-hud-line bg-panel-strong/60 pl-3 select-none">
          <div className="pywebview-drag-region flex min-w-0 flex-1 items-center gap-2 h-full">
            <Shield className="h-4 w-4 shrink-0 text-primary" />
            <span className="truncate font-display text-[11px] font-bold tracking-[0.3em] text-primary text-glow">
              AEGIS
            </span>
            <span className="truncate text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Neural Recovery Engine
            </span>
          </div>
          <div className="flex h-full items-center" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              title="Re-scan laptop & refresh all data"
              className="mr-1 flex h-5 cursor-pointer items-center gap-1.5 border border-hud-line bg-primary/10 px-2.5 text-[9.5px] uppercase tracking-[0.16em] text-primary transition-colors hover:bg-primary/20 disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
              <span>{refreshing ? "Refreshing" : "Refresh"}</span>
            </button>
            {[
              { Icon: Minus, action: "minimize", label: "Minimize" },
              { Icon: Square, action: "toggle_maximize", label: "Maximize" },
              { Icon: X, action: "close", label: "Close" },
            ].map(({ Icon, action, label }, i) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                onClick={() => (window as unknown as { pywebview?: { api?: Record<string, () => void> } }).pywebview?.api?.[action]?.()}
                className={`flex h-full w-10 cursor-pointer items-center justify-center text-muted-foreground transition-colors ${i === 2 ? "hover:bg-destructive hover:text-destructive-foreground" : "hover:bg-primary/10 hover:text-primary"}`}
              >
                <Icon className="h-3 w-3" />
              </button>
            ))}
          </div>
        </header>
        <div className="flex min-h-0 flex-1">
          <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-hud-line bg-sidebar py-2">
            {NAV.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-label={label}
                title={label}
                activeOptions={{ exact: true }}
                className="relative flex h-10 w-10 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:text-primary"
                activeProps={{ className: "!border-hud-line bg-primary/10 !text-primary" }}
              >
                <Icon className="h-4 w-4" />
                {to === "/recover" && pendingDeletions.length > 0 ? (
                  <span className="absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center bg-alert px-0.5 text-[8px] font-bold text-void">
                    {pendingDeletions.length}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <DeletionRecoveryOverlay />
            <div className="min-h-0 flex-1 overflow-auto p-2">{children}</div>
          </main>
        </div>
        <footer className="flex h-6 shrink-0 items-center gap-4 border-t border-hud-line bg-panel-strong/60 px-3 text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Activity className={`h-3 w-3 ${scanning ? "text-signal-cool animate-pulse-soft" : "text-muted-foreground"}`} />
            {scanning ? "Scanning" : "Idle"}
          </span>
          <span>Progress <b className="tabular text-primary">{progress.toFixed(1)}%</b></span>
          <span>Speed <b className="tabular text-signal-cool">{Math.round(throughput)} MB/s</b></span>
          <span>Elapsed <b className="tabular text-primary">{elapsed}</b></span>
          <span className="ml-auto">Core <b className="text-signal-cool">Online</b> · Fabricated bytes <b className="text-primary">0</b></span>
        </footer>
      </div>
    </div>
  );
}
