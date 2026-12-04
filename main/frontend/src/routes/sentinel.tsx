import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { Panel } from "@/components/hud/Panel";
import { StatCard } from "@/components/hud/StatCard";
import { WATCHED_FOLDERS } from "@/lib/aegis-data";
import { formatBytes, formatCount } from "@/lib/aegis-engine";
import { SPARKS } from "@/lib/aegis-store";

export const Route = createFileRoute("/sentinel")({
  head: () => ({ meta: [{ title: "Sentinel — AEGIS" }, { name: "description", content: "AEGIS Sentinel watched folders and protection status." }, { property: "og:title", content: "Sentinel — AEGIS" }, { property: "og:description", content: "Review watched folders and protection status in AEGIS Sentinel." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Sentinel,
});

function Sentinel() {
  const [folders, setFolders] = useState(WATCHED_FOLDERS);
  const armed = folders.filter((f) => f.armed);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Folders armed" value={`${armed.length}/${folders.length}`} sub="zero-CPU kernel hooks" values={SPARKS["sentinel"] ?? []} />
        <StatCard label="Files guarded" value={formatCount(armed.reduce((a, f) => a + f.files, 0))} sub="delete intercepts on" values={SPARKS["vault"] ?? []} tone="cool" />
        <StatCard label="Protected" value={formatBytes(armed.reduce((a, f) => a + f.protectedBytes, 0))} sub="mirrored to shadow vault" values={SPARKS["repair"] ?? []} />
      </div>
      <Panel label="Watched folders" bodyClassName="divide-y divide-hud-line/50">
        {folders.map((f) => (
          <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_90px_90px_90px_auto] items-center gap-3 px-3 py-2 text-[11px]">
            <span className="truncate text-foreground">{f.path}</span>
            <span className="tabular text-muted-foreground">{formatCount(f.files)} files</span>
            <span className="tabular text-primary">{formatBytes(f.protectedBytes)}</span>
            <span className="tabular text-muted-foreground">{f.lastIntercept}</span>
            <button
              onClick={() => setFolders((p) => p.map((x) => (x.id === f.id ? { ...x, armed: !x.armed } : x)))}
              className={`w-20 border px-2 py-0.5 text-[9.5px] uppercase tracking-[0.18em] ${f.armed ? "border-signal/60 bg-signal/10 text-signal-cool" : "border-hud-line text-muted-foreground"}`}
            >
              {f.armed ? "Armed" : "Off"}
            </button>
          </div>
        ))}
      </Panel>
    </div>
  );
}
