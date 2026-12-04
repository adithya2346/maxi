import { createFileRoute } from "@tanstack/react-router";

import { Panel } from "@/components/hud/Panel";
import { StatCard } from "@/components/hud/StatCard";
import { formatBytes, formatCount } from "@/lib/aegis-engine";
import { SPARKS, useAegis } from "@/lib/aegis-store";

export const Route = createFileRoute("/sentinel")({
  head: () => ({ meta: [{ title: "Sentinel — AEGIS" }] }),
  component: Sentinel,
});

function Sentinel() {
  const s = useAegis();
  const folders = s.watchedFolders;
  const armed = folders.filter((f) => f.armed);

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Folders armed" value={`${armed.length}/${folders.length}`} sub="zero-CPU kernel hooks" values={SPARKS["sentinel"] ?? []} />
        <StatCard label="Files guarded" value={formatCount(s.filesFound)} sub="delete intercepts on" values={SPARKS["vault"] ?? []} tone="cool" />
        <StatCard label="Protected" value={formatBytes(s.protectedBytes)} sub="mirrored to shadow vault" values={SPARKS["repair"] ?? []} />
      </div>
      <Panel label="Watched laptop folders" bodyClassName="divide-y divide-hud-line/50">
        {folders.length === 0 ? (
          <p className="px-3 py-4 text-[11px] text-muted-foreground">Loading laptop folders...</p>
        ) : (
          folders.map((f) => (
            <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_90px_90px_90px_auto_auto] items-center gap-2 px-3 py-2 text-[11px]">
              <span className="truncate text-foreground">{f.path}</span>
              <span className="tabular text-muted-foreground">{formatCount(f.files)} files</span>
              <span className="tabular text-primary">{formatBytes(f.protectedBytes)}</span>
              <span className="tabular text-muted-foreground">{f.lastIntercept}</span>
              <button
                onClick={() => void s.scanFolder(f.path)}
                className="border border-hud-line px-2 py-0.5 text-[9.5px] uppercase tracking-[0.16em] text-primary hover:bg-primary/10"
              >
                Scan
              </button>
              <button
                onClick={() => void s.toggleFolderSentinel(f.path)}
                className={`w-20 border px-2 py-0.5 text-[9.5px] uppercase tracking-[0.18em] ${f.armed ? "border-signal/60 bg-signal/10 text-signal-cool" : "border-hud-line text-muted-foreground"}`}
              >
                {f.armed ? "Armed" : "Arm"}
              </button>
            </div>
          ))
        )}
      </Panel>
    </div>
  );
}
