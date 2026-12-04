import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";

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

const KIND_FILTERS: Array<{ key: "all" | FileKind; label: string }> = [
  { key: "all", label: "All" },
  { key: "document", label: "Doc" },
  { key: "image", label: "Img" },
  { key: "video", label: "Vid" },
  { key: "database", label: "Db" },
  { key: "archive", label: "Arc" },
  { key: "audio", label: "Aud" },
];

const STATUS_FILTERS: Array<{ key: "all" | "protected" | "deleted" | "restored"; label: string }> = [
  { key: "all", label: "All Status" },
  { key: "protected", label: "Protected" },
  { key: "deleted", label: "Deleted" },
  { key: "restored", label: "Restored" },
];

export const Route = createFileRoute("/vault")({
  head: () => ({ meta: [{ title: "Shadow Vault — AEGIS" }] }),
  component: Vault,
});

function Vault() {
  const { refreshNow } = useAegis();
  const [items, setItems] = useState<VaultEntry[]>([]);
  const [hiddenTempCount, setHiddenTempCount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | FileKind>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "protected" | "deleted" | "restored">("all");

  const loadVault = useCallback(async () => {
    try {
      const res = await fetch("/api/system/vault");
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
        setHiddenTempCount(Number(data.hiddenTempCount ?? 0));
      }
    } catch {
      // ignore in offline test
    }
  }, []);

  useEffect(() => {
    void loadVault();
    const onRefresh = () => {
      void loadVault();
    };
    window.addEventListener("aegis:refresh", onRefresh);
    return () => window.removeEventListener("aegis:refresh", onRefresh);
  }, [loadVault]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((v) => {
      if (kindFilter !== "all" && v.kind !== kindFilter) return false;
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (q && !v.name.toLowerCase().includes(q) && !v.directory.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, query, kindFilter, statusFilter]);

  const restoreItem = async (v: VaultEntry) => {
    setBusy(v.id);
    try {
      const res = await fetch("/api/system/vault/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: v.name, directory: v.directory }),
      });
      if (res.ok) {
        setItems((p) => p.map((x) => (x.id === v.id ? { ...x, restored: true, status: "restored" } : x)));
        await refreshNow();
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel
      label="Shadow vault · sealed laptop files"
      right={
        <span className="text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
          {filtered.length} shown · {hiddenTempCount} temp hidden
        </span>
      }
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-hud-line/60 bg-void/50 px-3 py-2">
        <div className="relative min-w-[190px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by file name or folder..."
            className="w-full border border-hud-line bg-background py-1 pr-2 pl-6 text-[10.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1">
          {KIND_FILTERS.map((k) => (
            <button
              key={k.key}
              onClick={() => setKindFilter(k.key)}
              className={`border px-2 py-0.5 text-[9.5px] uppercase tracking-[0.14em] ${
                kindFilter === k.key
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-hud-line/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st.key}
              onClick={() => setStatusFilter(st.key)}
              className={`border px-2 py-0.5 text-[9.5px] uppercase tracking-[0.14em] ${
                statusFilter === st.key
                  ? "border-signal/60 bg-signal/10 text-signal-cool"
                  : "border-hud-line/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 divide-y divide-hud-line/50 overflow-auto">
        {filtered.length === 0 ? (
          <p className="px-3 py-4 text-[11px] text-muted-foreground">
            {items.length === 0
              ? "No sealed files in Shadow Vault yet."
              : "No vault files match your current filter."}
          </p>
        ) : (
          filtered.slice(0, 250).map((v) => (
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
      </div>
    </Panel>
  );
}
