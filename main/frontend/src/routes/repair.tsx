import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Meter, Panel } from "@/components/hud/Panel";
import { KIND_LABEL, type FileKind } from "@/lib/aegis-data";
import { formatBytes } from "@/lib/aegis-engine";
import { useAegis } from "@/lib/aegis-store";

type RepairCandidate = {
  id: string;
  name: string;
  path: string;
  kind: FileKind;
  bytes: number;
  damage: string;
  confidence: number;
};

export const Route = createFileRoute("/repair")({
  head: () => ({ meta: [{ title: "Repair — AEGIS" }] }),
  component: Repair,
});

function Repair() {
  const { refreshNow } = useAegis();
  const [jobs, setJobs] = useState<RepairCandidate[]>([]);
  const [results, setResults] = useState<Record<string, { status: string; confidence: number }>>({});
  const [running, setRunning] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/system/repair/list")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setJobs(d.items ?? []))
      .catch(() => {});
  }, []);

  const runRepair = async (j: RepairCandidate) => {
    setRunning(j.id);
    try {
      const res = await fetch("/api/system/repair/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: j.path }),
      });
      if (res.ok) {
        const data = await res.json();
        setResults((p) => ({ ...p, [j.id]: { status: data.status, confidence: data.confidence } }));
        await refreshNow();
      }
    } finally {
      setRunning(null);
    }
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      {jobs.length === 0 ? (
        <Panel label="Falcon structural repair" className="col-span-2" bodyClassName="p-4 text-[11px] text-muted-foreground">
          No repair candidates found in workspace.
        </Panel>
      ) : (
        jobs.map((j) => {
          const done = results[j.id];
          const conf = done?.confidence ?? j.confidence;
          return (
            <Panel key={j.id} label={`${KIND_LABEL[j.kind] ?? "FILE"} · ${j.name}`} bodyClassName="space-y-2 p-3 text-[11px]">
              <p className="text-muted-foreground">Damage: <span className="text-signal-cool">{done ? done.status : j.damage}</span></p>
              <p className="text-muted-foreground">Size: <span className="text-foreground">{formatBytes(j.bytes)}</span></p>
              <div className="flex items-center gap-2">
                <Meter value={conf} />
                <span className="tabular text-signal-cool">{conf.toFixed(1)}%</span>
              </div>
              <button
                disabled={running === j.id}
                onClick={() => void runRepair(j)}
                className="border border-hud-line px-3 py-1 text-[9.5px] uppercase tracking-[0.18em] text-primary hover:bg-primary/10"
              >
                {running === j.id ? "Repairing..." : done ? `${done.status} (0 B fabricated)` : "Run neural repair"}
              </button>
            </Panel>
          );
        })
      )}
    </div>
  );
}
