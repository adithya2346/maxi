import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { Meter, Panel } from "@/components/hud/Panel";
import { KIND_LABEL, REPAIR_JOBS } from "@/lib/aegis-data";
import { formatBytes } from "@/lib/aegis-engine";

export const Route = createFileRoute("/repair")({
  head: () => ({ meta: [{ title: "Repair — AEGIS" }, { name: "description", content: "AEGIS neural repair jobs, file damage, and reconstruction confidence." }, { property: "og:title", content: "Repair — AEGIS" }, { property: "og:description", content: "Review file damage and neural repair jobs in AEGIS." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Repair,
});

function Repair() {
  const [done, setDone] = useState<Record<string, boolean>>({});
  return (
    <div className="grid grid-cols-2 gap-2">
      {REPAIR_JOBS.map((j) => (
        <Panel key={j.id} label={`${KIND_LABEL[j.kind]} · ${j.name}`} bodyClassName="space-y-2 p-3 text-[11px]">
          <p className="text-muted-foreground">Damage: <span className="text-signal-cool">{j.damage}</span></p>
          <p className="text-muted-foreground">Size: <span className="text-foreground">{formatBytes(j.bytes)}</span></p>
          <div className="flex items-center gap-2">
            <Meter value={j.confidence} />
            <span className="tabular text-signal-cool">{j.confidence.toFixed(1)}%</span>
          </div>
          <button
            onClick={() => setDone((p) => ({ ...p, [j.id]: true }))}
            className="border border-hud-line px-3 py-1 text-[9.5px] uppercase tracking-[0.18em] text-primary hover:bg-primary/10"
          >
            {done[j.id] ? "Repaired from real fragments" : "Run neural repair"}
          </button>
        </Panel>
      ))}
    </div>
  );
}
