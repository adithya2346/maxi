import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import { Panel } from "@/components/hud/Panel";
import { KIND_LABEL, type FileKind } from "@/lib/aegis-data";
import { formatBytes } from "@/lib/aegis-engine";
import { useAegis } from "@/lib/aegis-store";

type VaultEntry = {
  id: string;
  name: string;
  directory: string;
  kind: FileKind;
  bytes: number;
  sealedAt: string;
  hash: string;
  status: string;
  restored: boolean;
};

export const Route = createFileRoute("/vault")({
  head: () => ({ meta: [{ title: "Shadow Vault — AEGIS" }] }),
  component: Vault,
});

function Vault() {
  const { refreshNow } = useAegis();
  const [items, setItems] = useState<VaultEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const loadVault = useCallback(async () => {
    try {
      const res = await fetch("/api/system/vault");
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
      }
    } catch {
      // ignore in offline test
    }
  }, []);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const restoreItem = async (v: VaultEntry) => {
    setBusy(v.id);
    try {
      const res = await fetch("/api/system/vault/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: v.name, directory: v.directory }),
      });
      if (res.ok) {
        setItems((p) => p.map((x) => (x.id === v.id ? { ...x, restored: true } : x)));
        await refreshNow();
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel label="Shadow vault · sealed laptop files" bodyClassName="divide-y divide-hud-line/50">
      {items.length === 0 ? (
        <p className="px-3 py-4 text-[11px] text-muted-foreground">No sealed files in Shadow Vault yet. Scan a folder in Sentinel to index files.</p>
      ) : (
        items.map((v) => (
          <div key={v.id} className="grid grid-cols-[50px_minmax(0,1fr)_90px_140px_90px_auto] items-center gap-3 px-3 py-2 text-[11px]">
            <span className="text-signal-cool">{KIND_LABEL[v.kind] ?? "FILE"}</span>
            <span className="truncate text-foreground" title={v.directory}>{v.name}</span>
            <span className="tabular text-primary">{formatBytes(v.bytes)}</span>
            <span className="tabular text-muted-foreground">{v.sealedAt}</span>
            <span className="tabular text-signal-cool">#{v.hash}</span>
            <button
              disabled={v.restored || busy === v.id}
              onClick={() => void restoreItem(v)}
              className="w-24 border border-hud-line px-2 py-0.5 text-[9.5px] uppercase tracking-[0.18em] text-primary hover:bg-primary/10 disabled:text-muted-foreground"
            >
              {busy === v.id ? "..." : v.restored ? "Restored" : "Restore"}
            </button>
          </div>
        ))
      )}
    </Panel>
  );
}
