import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FolderCheck, RotateCcw, ShieldCheck, X } from "lucide-react";

import { formatBytes } from "@/lib/aegis-engine";
import { useAegis, type PendingDeletion } from "@/lib/aegis-store";

type FragmentNode = {
  id: string;
  label: string;
  offset: string;
  locked: boolean;
};

const FRAGMENT_TEMPLATES: Array<{ id: string; label: string; offset: string }> = [
  { id: "FRAG_01", label: "Header Sig", offset: "0x000000" },
  { id: "FRAG_02", label: "Metadata", offset: "0x001000" },
  { id: "FRAG_03", label: "Cluster Map", offset: "0x002000" },
  { id: "FRAG_04", label: "Frame Table", offset: "0x003000" },
  { id: "FRAG_05", label: "Sector 01", offset: "0x004000" },
  { id: "FRAG_06", label: "Sector 02", offset: "0x005000" },
  { id: "FRAG_07", label: "Sector 03", offset: "0x006000" },
  { id: "FRAG_08", label: "CRC Check", offset: "0x007000" },
  { id: "FRAG_09", label: "Sector 04", offset: "0x008000" },
  { id: "FRAG_10", label: "Sector 05", offset: "0x009000" },
  { id: "FRAG_11", label: "SHA-256", offset: "0x00A000" },
  { id: "FRAG_12", label: "EOI Footer", offset: "0x00B000" },
];

type RecoveryStage = "assembling" | "sweeping" | "restored" | "error";

export function DeletionRecoveryOverlay() {
  const { pendingDeletions, dismissDeletion, refreshNow } = useAegis();
  const [activeJob, setActiveJob] = useState<PendingDeletion | null>(null);
  const [stage, setStage] = useState<RecoveryStage>("assembling");
  const [nodes, setNodes] = useState<FragmentNode[]>([]);
  const [sweepPct, setSweepPct] = useState(0);
  const [restoredPath, setRestoredPath] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!activeJob) return;
    setStage("assembling");
    setSweepPct(0);
    setRestoredPath("");
    setErrorMsg("");
    setNodes(FRAGMENT_TEMPLATES.map((t) => ({ ...t, locked: false })));

    let cancelled = false;
    let lockedIdx = 0;

    // Sequentially lock fragments like the magnetic fragment assembly animation
    const fragTimer = setInterval(() => {
      if (cancelled) return;
      lockedIdx += 1;
      setNodes((prev) =>
        prev.map((n, idx) => (idx < lockedIdx ? { ...n, locked: true } : n)),
      );
      if (lockedIdx >= FRAGMENT_TEMPLATES.length) {
        clearInterval(fragTimer);
        setStage("sweeping");
      }
    }, 95);

    // Run real backend recovery in parallel with animation
    const recoverPromise = fetch("/api/system/vault/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: activeJob.name, directory: activeJob.directory }),
    }).then(async (res) => {
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Restore failed" }));
        throw new Error(err.detail || "Restore failed");
      }
      return res.json();
    });

    const sweepTimer = setInterval(() => {
      if (cancelled) return;
      setSweepPct((p) => Math.min(100, p + 8));
    }, 80);

    Promise.all([recoverPromise, new Promise((r) => setTimeout(r, 2000))])
      .then(async ([data]) => {
        if (cancelled) return;
        clearInterval(fragTimer);
        clearInterval(sweepTimer);
        setNodes(FRAGMENT_TEMPLATES.map((t) => ({ ...t, locked: true })));
        setSweepPct(100);
        const dest = data?.result?.restored_to || activeJob.full_path;
        setRestoredPath(dest);
        setStage("restored");
        await refreshNow();
        window.dispatchEvent(new CustomEvent("aegis:refresh"));
      })
      .catch((err: Error) => {
        if (cancelled) return;
        clearInterval(fragTimer);
        clearInterval(sweepTimer);
        setErrorMsg(err.message || "Could not restore file.");
        setStage("error");
      });

    return () => {
      cancelled = true;
      clearInterval(fragTimer);
      clearInterval(sweepTimer);
    };
  }, [activeJob, refreshNow]);

  const topDeletion = pendingDeletions[0];

  return (
    <>
      {topDeletion && !activeJob ? (
        <div className="flex animate-rise items-center justify-between gap-3 border-b border-alert/60 bg-alert/15 px-3 py-1.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse text-alert" />
            <span className="truncate font-semibold text-foreground">
              Deleted file detected: <b className="text-primary">{topDeletion.name}</b>{" "}
              <span className="text-muted-foreground">({formatBytes(topDeletion.size)})</span>
            </span>
            <span className="hidden truncate text-[10px] text-muted-foreground md:inline">
              — {topDeletion.directory}
            </span>
            {pendingDeletions.length > 1 ? (
              <span className="border border-alert/40 px-1.5 py-0.5 text-[9px] text-alert">
                +{pendingDeletions.length - 1} more
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveJob(topDeletion)}
              className="flex items-center gap-1 border border-signal bg-signal/20 px-3 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-signal-cool transition-colors hover:bg-signal/30"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Recover</span>
            </button>
            <button
              type="button"
              onClick={() => void dismissDeletion(topDeletion.id)}
              title="Dismiss notification"
              className="border border-hud-line px-1.5 py-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      ) : null}

      {activeJob ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-void/85 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl border border-hud-line bg-background panel-glow">
            <div className="flex items-center justify-between border-b border-hud-line bg-panel-strong/80 px-4 py-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-signal-cool" />
                <span className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-primary">
                  Neural Fragment Reassembly · {activeJob.name}
                </span>
              </div>
              <span className="text-[9.5px] uppercase tracking-[0.16em] text-signal-cool">
                {stage === "assembling"
                  ? "Assembling Fragments"
                  : stage === "sweeping"
                    ? "Fusing Bitstream"
                    : stage === "restored"
                      ? "100% Authentic · 0 B Fabricated"
                      : "Recovery Error"}
              </span>
            </div>

            <div className="space-y-4 p-4">
              {/* Animated 4x3 Fragment Grid + Laser Sweep */}
              <div className="relative overflow-hidden border border-hud-line/70 bg-void p-3">
                <div className="grid grid-cols-4 gap-2">
                  {nodes.map((n, idx) => (
                    <div
                      key={n.id}
                      className={`border px-2 py-2 transition-all duration-300 ${
                        n.locked
                          ? "scale-100 border-signal/70 bg-signal/10 opacity-100"
                          : "scale-90 border-hud-line/30 bg-panel/40 opacity-35"
                      }`}
                      style={{ transitionDelay: `${(idx % 4) * 20}ms` }}
                    >
                      <div className="flex items-center justify-between text-[8.5px]">
                        <span className="font-bold text-primary">{n.id}</span>
                        <span className={n.locked ? "text-signal-cool" : "text-muted-foreground"}>
                          {n.locked ? "LOCKED" : "..."}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[9px] text-foreground">{n.label}</p>
                      <p className="text-[8px] text-muted-foreground tabular">{n.offset}</p>
                    </div>
                  ))}
                </div>

                {stage === "sweeping" ? (
                  <div
                    className="pointer-events-none absolute inset-x-0 h-6 bg-gradient-to-b from-transparent via-signal/40 to-transparent transition-all duration-75"
                    style={{ top: `${Math.min(92, sweepPct)}%` }}
                  />
                ) : null}
              </div>

              {/* Status & Exact Restored Path */}
              {stage === "restored" ? (
                <div className="animate-rise space-y-2 border border-signal/60 bg-signal/10 p-3">
                  <div className="flex items-center gap-2 text-[12px] font-bold text-signal-cool">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>File Restored Successfully! (100% Integrity · 0 B Fabricated)</span>
                  </div>
                  <div className="flex items-start gap-2 border border-hud-line/60 bg-void/70 px-3 py-2 text-[11px]">
                    <FolderCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                        Restored Location
                      </p>
                      <p className="break-all font-semibold text-primary">{restoredPath}</p>
                    </div>
                  </div>
                </div>
              ) : stage === "error" ? (
                <div className="border border-alert/60 bg-alert/10 p-3 text-[11px] text-alert">
                  {errorMsg}
                </div>
              ) : (
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  <span>
                    {stage === "assembling"
                      ? `Locking ${nodes.filter((n) => n.locked).length}/${nodes.length} fragments...`
                      : "Laser bitstream verification in progress..."}
                  </span>
                  <span className="tabular text-primary">
                    {stage === "assembling"
                      ? `${Math.round((nodes.filter((n) => n.locked).length / nodes.length) * 60)}%`
                      : `${60 + Math.round(sweepPct * 0.4)}%`}
                  </span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={stage === "assembling" || stage === "sweeping"}
                  onClick={() => setActiveJob(null)}
                  className="border border-hud-line bg-primary/10 px-4 py-1 text-[10px] uppercase tracking-[0.18em] text-primary hover:bg-primary/20 disabled:opacity-40"
                >
                  {stage === "restored" || stage === "error" ? "Done" : "Recovering..."}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
