import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Panel } from "@/components/hud/Panel";
import { formatBytes } from "@/lib/aegis-engine";

type EvidenceRow = {
  id: string;
  name: string;
  bytes: number;
  acquiredAt: string;
  hash: string;
};

export const Route = createFileRoute("/evidence")({
  head: () => ({ meta: [{ title: "Chain of Custody — AEGIS" }] }),
  component: Evidence,
});

function Evidence() {
  const [items, setItems] = useState<EvidenceRow[]>([]);
  const [verified, setVerified] = useState(true);

  useEffect(() => {
    const loadEvidence = () => {
      void fetch("/api/system/evidence")
        .then((r) => (r.ok ? r.json() : { items: [], verified: true }))
        .then((d) => {
          setItems(d.items ?? []);
          setVerified(Boolean(d.verified ?? true));
        })
        .catch(() => {});
    };
    loadEvidence();
    window.addEventListener("aegis:refresh", loadEvidence);
    return () => window.removeEventListener("aegis:refresh", loadEvidence);
  }, []);

  return (
    <Panel
      label="Chain of custody · SHA-256 (Real Laptop Audit)"
      right={<span className={`text-[9.5px] uppercase tracking-[0.18em] ${verified ? "text-primary" : "text-alert"}`}>{verified ? "Chain verified" : "Chain broken"}</span>}
      bodyClassName="divide-y divide-hud-line/50"
    >
      {items.length === 0 ? (
        <p className="px-3 py-4 text-[11px] text-muted-foreground">No SHA-256 audit entries recorded yet.</p>
      ) : (
        items.map((e, i) => (
          <div key={e.id} className="grid grid-cols-[30px_180px_80px_145px_minmax(0,1fr)] items-center gap-3 px-3 py-2 text-[11px]">
            <span className="text-signal-cool">{String(i + 1).padStart(2, "0")}</span>
            <span className="truncate text-foreground">{e.name}</span>
            <span className="tabular text-primary">{formatBytes(e.bytes)}</span>
            <span className="tabular text-muted-foreground">{e.acquiredAt}</span>
            <span className="truncate tabular text-signal-cool">{e.hash}</span>
          </div>
        ))
      )}
    </Panel>
  );
}
