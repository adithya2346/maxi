import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, Clock, RotateCcw, Search, ShieldCheck, X } from "lucide-react";

import { Panel } from "@/components/hud/Panel";
import { formatBytes } from "@/lib/aegis-engine";
import { useAegis, type PendingDeletion } from "@/lib/aegis-store";

export const Route = createFileRoute("/recover")({
  head: () => ({ meta: [{ title: "Recover — AEGIS" }] }),
  component: RecoverPanel,
});

function RecoverPanel() {
  const { pendingDeletions, dismissDeletion } = useAegis();
  const [query, setQuery] = useState("");

  const queueItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pendingDeletions;
    return pendingDeletions.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.directory.toLowerCase().includes(q),
    );
  }, [pendingDeletions, query]);

  const recoverSingle = (item: PendingDeletion) => {
    window.dispatchEvent(
      new CustomEvent("aegis:recover", {
        detail: {
          id: item.id,
          name: item.name,
          directory: item.directory,
          size: item.size,
          detectedAt: item.detectedAt,
        },
      }),
    );
  };

  const recoverAll = () => {
    if (queueItems.length === 0) return;
    window.dispatchEvent(
      new CustomEvent("aegis:recover-batch", {
        detail: queueItems.map((item) => ({
          id: item.id,
          name: item.name,
          directory: item.directory,
          full_path: item.full_path || `${item.directory}\\${item.name}`,
          size: item.size,
          detectedAt: item.detectedAt,
        })),
      }),
    );
  };

  return (
    <Panel
      label="File recovery queue · deleted files"
      right={
        <div className="flex items-center gap-2">
          <span className="text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
            {queueItems.length} recoverable
          </span>
          {queueItems.length > 1 ? (
            <button
              type="button"
              onClick={recoverAll}
              className="flex items-center gap-1 border border-signal bg-signal/20 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-signal-cool hover:bg-signal/30"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Recover All ({queueItems.length})</span>
            </button>
          ) : null}
        </div>
      }
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hud-line/60 bg-void/50 px-3 py-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter deleted files by name or folder..."
            className="w-full border border-hud-line bg-background py-1 pr-2 pl-6 text-[10.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
        <span className="flex items-center gap-1.5 text-[9.5px] text-muted-foreground">
          <Clock className="h-3 w-3 text-primary" />
          <span>Deleted files stay queued here until restored or dismissed</span>
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {queueItems.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
            <ShieldCheck className="h-8 w-8 text-signal-cool opacity-75" />
            <p className="text-[12px] font-semibold text-foreground">No pending deleted files</p>
            <p className="max-w-md text-[10.5px] text-muted-foreground">
              When files are deleted on your monitored folders or drives (C:\, D:\), they will appear here ready for zero-loss recovery.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-hud-line/40 border border-hud-line/60 bg-void/40">
            {queueItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-[11px] transition-colors hover:bg-panel/40"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-alert" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-primary">{item.name}</span>
                      <span className="text-[9.5px] text-muted-foreground tabular">
                        {formatBytes(item.size)}
                      </span>
                      <span className="text-[9px] text-muted-foreground tabular">
                        · {item.detectedAt || "Queued"}
                      </span>
                    </div>
                    <p className="truncate text-[10px] text-muted-foreground">{item.directory}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => recoverSingle(item)}
                    className="flex items-center gap-1 border border-signal bg-signal/15 px-3 py-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-signal-cool transition-colors hover:bg-signal/30"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Recover</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void dismissDeletion(item.id)}
                    title="Remove from queue"
                    className="border border-hud-line px-1.5 py-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
