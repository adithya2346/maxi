import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { Panel } from "@/components/hud/Panel";
import { KIND_LABEL, VAULT_ITEMS } from "@/lib/aegis-data";
import { formatBytes } from "@/lib/aegis-engine";

export const Route = createFileRoute("/vault")({
  head: () => ({ meta: [{ title: "Shadow Vault — AEGIS" }, { name: "description", content: "AEGIS Shadow Vault sealed file versions and restore status." }, { property: "og:title", content: "Shadow Vault — AEGIS" }, { property: "og:description", content: "Review sealed versions in the AEGIS Shadow Vault." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Vault,
});

function Vault() {
  const [items, setItems] = useState(VAULT_ITEMS);
  return (
    <Panel label="Shadow vault · sealed versions" bodyClassName="divide-y divide-hud-line/50">
      {items.map((v) => (
        <div key={v.id} className="grid grid-cols-[50px_minmax(0,1fr)_70px_90px_150px_80px_auto] items-center gap-3 px-3 py-2 text-[11px]">
          <span className="text-signal-cool">{KIND_LABEL[v.kind]}</span>
          <span className="truncate text-foreground">{v.name}</span>
          <span className="text-muted-foreground">v{v.version}</span>
          <span className="tabular text-primary">{formatBytes(v.bytes)}</span>
          <span className="tabular text-muted-foreground">{v.sealedAt}</span>
          <span className="tabular text-signal-cool">#{v.hash}</span>
          <button
            disabled={v.restored}
            onClick={() => setItems((p) => p.map((x) => (x.id === v.id ? { ...x, restored: true } : x)))}
            className="w-24 border border-hud-line px-2 py-0.5 text-[9.5px] uppercase tracking-[0.18em] text-primary hover:bg-primary/10 disabled:text-muted-foreground"
          >
            {v.restored ? "Restored" : "Restore"}
          </button>
        </div>
      ))}
    </Panel>
  );
}
