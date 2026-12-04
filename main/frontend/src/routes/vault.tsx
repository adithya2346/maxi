import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, RefreshCw, Search, Trash2 } from "lucide-react";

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
  const [deleting, setDeleting] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [banner, setBanner] = useState<{ text: string; tone: "restored" | "deleted" } | null>(null);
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

  const visibleItems = useMemo(() => filtered.slice(0, 250), [filtered]);
  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((v) => selectedIds.has(v.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleItems.forEach((v) => next.delete(v.id));
      } else {
        visibleItems.forEach((v) => next.add(v.id));
      }
      return next;
    });
  };

  const showBanner = (text: string, tone: "restored" | "deleted") => {
    setBanner({ text, tone });
    setTimeout(() => setBanner((cur) => (cur?.text === text ? null : cur)), 4500);
  };

  const restoreItem = async (v: VaultEntry) => {
    setBusy(v.id);
    try {
      const [res] = await Promise.all([
        fetch("/api/system/vault/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: v.name, directory: v.directory }),
        }),
        new Promise((r) => setTimeout(r, 450)),
      ]);
      if (res.ok) {
        setItems((p) =>
          p.map((x) => (x.id === v.id ? { ...x, restored: true, status: "restored" } : x)),
        );
        showBanner(`Restored ${v.name} to ${v.directory}`, "restored");
        await refreshNow();
      }
    } finally {
      setBusy(null);
    }
  };

  const deleteItem = async (v: VaultEntry) => {
    setDeleting(v.id);
    try {
      const [res] = await Promise.all([
        fetch("/api/system/vault/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: v.id, name: v.name, directory: v.directory }),
        }),
        new Promise((r) => setTimeout(r, 300)),
      ]);
      if (res.ok) {
        setItems((p) => p.filter((x) => x.id !== v.id));
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(v.id);
          return next;
        });
        showBanner(`Removed ${v.name} from Shadow Vault`, "deleted");
        await refreshNow();
      }
    } finally {
      setDeleting(null);
    }
  };

  const deleteSelected = async () => {
    const targets = items.filter((v) => selectedIds.has(v.id));
    if (targets.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/system/vault/delete-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: targets.map((t) => ({ id: t.id, name: t.name, directory: t.directory })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const removedSet = new Set(targets.map((t) => t.id));
        setItems((p) => p.filter((x) => !removedSet.has(x.id)));
        setSelectedIds(new Set());
        showBanner(`Removed ${data.deletedCount ?? targets.length} selected file(s) from Shadow Vault`, "deleted");
        await refreshNow();
      }
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <Panel
      label="Shadow vault · latest to oldest"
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

      <div className="flex items-center justify-between gap-2 border-b border-hud-line/50 bg-void/30 px-3 py-1.5 text-[10px]">
        <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none hover:text-foreground">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={toggleSelectAll}
            className="h-3.5 w-3.5 accent-primary"
          />
          <span className="uppercase tracking-[0.14em]">
            Select All ({visibleItems.length})
          </span>
        </label>
        <div className="flex items-center gap-2">
          {selectedIds.size > 0 ? (
            <>
              <span className="text-primary">{selectedIds.size} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="border border-hud-line px-2 py-0.5 text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => void deleteSelected()}
                className="flex items-center gap-1 border border-alert/60 bg-alert/15 px-2.5 py-0.5 text-[9.5px] uppercase tracking-[0.14em] text-alert hover:bg-alert/25 disabled:opacity-50"
              >
                <Trash2 className={`h-3 w-3 ${bulkDeleting ? "animate-pulse" : ""}`} />
                <span>{bulkDeleting ? "Deleting..." : `Delete Selected (${selectedIds.size})`}</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {banner ? (
        <div
          className={`flex animate-rise items-center gap-2 border-b px-3 py-1.5 text-[10.5px] ${
            banner.tone === "deleted"
              ? "border-alert/50 bg-alert/10 text-alert"
              : "border-signal/50 bg-signal/10 text-signal-cool"
          }`}
        >
          {banner.tone === "deleted" ? (
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">{banner.text}</span>
        </div>
      ) : null}

      <div className="flex-1 divide-y divide-hud-line/50 overflow-auto">
        {visibleItems.length === 0 ? (
          <p className="px-3 py-4 text-[11px] text-muted-foreground">
            {items.length === 0
              ? "No sealed files in Shadow Vault yet."
              : "No vault files match your current filter."}
          </p>
        ) : (
          visibleItems.map((v) => {
            const isBusy = busy === v.id;
            const isDeleting = deleting === v.id;
            const isRestored = v.restored || v.status === "restored";
            const isSelected = selectedIds.has(v.id);
            return (
              <div
                key={v.id}
                className={`relative grid grid-cols-[24px_46px_minmax(0,1fr)_80px_130px_80px_76px_auto_auto] items-center gap-2 px-3 py-2 text-[11px] transition-colors ${
                  isSelected
                    ? "bg-primary/10"
                    : isBusy
                      ? "bg-primary/10"
                      : isDeleting
                        ? "bg-alert/10"
                        : isRestored
                          ? "bg-signal/5"
                          : ""
                }`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleSelect(v.id)}
                  aria-label={`Select ${v.name}`}
                  className="h-3.5 w-3.5 cursor-pointer accent-primary"
                />
                <span className="text-signal-cool">{KIND_LABEL[v.kind] ?? "FILE"}</span>
                <span className="truncate text-foreground" title={v.directory}>{v.name}</span>
                <span className="tabular text-primary">{formatBytes(v.bytes)}</span>
                <span className="tabular text-muted-foreground">{v.sealedAt}</span>
                <span className="tabular text-signal-cool">#{v.hash}</span>
                <span
                  className={`text-center text-[9px] uppercase tracking-[0.14em] ${
                    isRestored
                      ? "border border-signal/50 bg-signal/15 px-1.5 py-0.5 text-signal-cool"
                      : v.status === "deleted"
                        ? "border border-alert/50 bg-alert/15 px-1.5 py-0.5 text-alert"
                        : "text-muted-foreground"
                  }`}
                >
                  {isRestored ? "Restored" : v.status}
                </span>
                <button
                  disabled={isRestored || isBusy || isDeleting || bulkDeleting}
                  onClick={() => void restoreItem(v)}
                  className={`flex w-24 items-center justify-center gap-1 border px-2 py-0.5 text-[9.5px] uppercase tracking-[0.16em] transition-all ${
                    isBusy
                      ? "border-primary bg-primary/20 text-primary"
                      : isRestored
                        ? "border-signal/40 bg-signal/10 text-signal-cool"
                        : "border-hud-line text-primary hover:bg-primary/10"
                  }`}
                >
                  {isBusy ? (
                    <>
                      <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                      <span>Restoring</span>
                    </>
                  ) : isRestored ? (
                    <>
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      <span>Restored</span>
                    </>
                  ) : (
                    <span>Restore</span>
                  )}
                </button>
                <button
                  disabled={isBusy || isDeleting || bulkDeleting}
                  onClick={() => void deleteItem(v)}
                  title="Remove from Shadow Vault"
                  className="flex w-20 items-center justify-center gap-1 border border-alert/50 px-2 py-0.5 text-[9.5px] uppercase tracking-[0.14em] text-alert transition-colors hover:bg-alert/15 disabled:opacity-50"
                >
                  <Trash2 className={`h-2.5 w-2.5 ${isDeleting ? "animate-pulse" : ""}`} />
                  <span>{isDeleting ? "..." : "Delete"}</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </Panel>
  );
}
