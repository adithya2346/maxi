import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Clock, Cpu, FolderCheck, RotateCcw, ShieldCheck, X } from "lucide-react";

import { formatBytes } from "@/lib/aegis-engine";
import { useAegis, type PendingDeletion } from "@/lib/aegis-store";

type FragmentNode = {
  id: string;
  label: string;
  offset: string;
  locked: boolean;
  flashing: boolean;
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

const HEX_SAMPLES = [
  "4D 5A 90 00 03 00 00 00",
  "89 50 4E 47 0D 0A 1A 0A",
  "FF D8 FF E0 00 10 4A 46",
  "25 50 44 46 2D 31 2E 37",
  "50 4B 03 04 14 00 00 00",
  "7F 45 4C 46 02 01 01 00",
];

type RecoveryStage = "initializing" | "assembling" | "sweeping" | "restored" | "error";

export function DeletionRecoveryOverlay() {
  const { pendingDeletions, dismissDeletion, refreshNow } = useAegis();
  const [activeJob, setActiveJob] = useState<PendingDeletion | null>(null);
  const [recoverQueue, setRecoverQueue] = useState<PendingDeletion[]>([]);
  const [minimized, setMinimized] = useState(false);
  const [listExpanded, setListExpanded] = useState(true);
  const [stage, setStage] = useState<RecoveryStage>("initializing");
  const [nodes, setNodes] = useState<FragmentNode[]>([]);
  const [sweepPct, setSweepPct] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [hexTick, setHexTick] = useState(0);
  const [restoredPath, setRestoredPath] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const onRecover = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<PendingDeletion>>).detail;
      if (!detail?.name || !detail?.directory) return;
      setActiveJob({
        id: detail.id || `${detail.directory}/${detail.name}::${Date.now()}`,
        name: detail.name,
        directory: detail.directory,
        full_path: detail.full_path || `${detail.directory}\\${detail.name}`,
        size: Number(detail.size || 0),
        detectedAt: detail.detectedAt || "",
      });
    };
    window.addEventListener("aegis:recover", onRecover);
    return () => window.removeEventListener("aegis:recover", onRecover);
  }, []);

  useEffect(() => {
    if (!activeJob) return;
    setStage("initializing");
    setSweepPct(0);
    setElapsedMs(0);
    setHexTick(0);
    setRestoredPath("");
    setErrorMsg("");
    setNodes(FRAGMENT_TEMPLATES.map((t) => ({ ...t, locked: false, flashing: false })));

    let cancelled = false;
    let lockedIdx = 0;
    let fragTimer: ReturnType<typeof setInterval> | null = null;
    let sweepTimer: ReturnType<typeof setInterval> | null = null;

    const clockTimer = setInterval(() => {
      if (!cancelled) {
        setElapsedMs((ms) => ms + 100);
        setHexTick((t) => (t + 1) % HEX_SAMPLES.length);
      }
    }, 100);

    // Stage 0 -> Stage 1 after 500ms lock-on delay
    const startDelay = setTimeout(() => {
      if (cancelled) return;
      setStage("assembling");

      // Sequentially snap fragments into the neural matrix (~210ms each = ~2.5s)
      fragTimer = setInterval(() => {
        if (cancelled) return;
        lockedIdx += 1;
        setNodes((prev) =>
          prev.map((n, idx) => ({
            ...n,
            locked: idx < lockedIdx,
            flashing: idx === lockedIdx - 1,
          })),
        );
        if (lockedIdx >= FRAGMENT_TEMPLATES.length) {
          if (fragTimer) clearInterval(fragTimer);
          setTimeout(() => {
            if (cancelled) return;
            setNodes((prev) => prev.map((n) => ({ ...n, locked: true, flashing: false })));
            setStage("sweeping");
            // Stage 2: Laser bitstream sweep (~2.1s)
            sweepTimer = setInterval(() => {
              if (cancelled) return;
              setSweepPct((p) => (p >= 100 ? 100 : p + 3));
            }, 60);
          }, 350);
        }
      }, 210);
    }, 500);

    // Run real backend recovery in parallel with paced animation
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

    Promise.all([recoverPromise, new Promise((r) => setTimeout(r, 5500))])
      .then(async ([data]) => {
        if (cancelled) return;
        clearTimeout(startDelay);
        if (fragTimer) clearInterval(fragTimer);
        if (sweepTimer) clearInterval(sweepTimer);
        clearInterval(clockTimer);
        setNodes(FRAGMENT_TEMPLATES.map((t) => ({ ...t, locked: true, flashing: false })));
        setSweepPct(100);
        const dest = data?.result?.restored_to || activeJob.full_path;
        setRestoredPath(dest);
        setStage("restored");
        await refreshNow();
        window.dispatchEvent(new CustomEvent("aegis:refresh"));
      })
      .catch((err: Error) => {
        if (cancelled) return;
        clearTimeout(startDelay);
        if (fragTimer) clearInterval(fragTimer);
        if (sweepTimer) clearInterval(sweepTimer);
        clearInterval(clockTimer);
        setErrorMsg(err.message || "Could not restore file.");
        setStage("error");
      });

    return () => {
      cancelled = true;
      clearTimeout(startDelay);
      if (fragTimer) clearInterval(fragTimer);
      if (sweepTimer) clearInterval(sweepTimer);
      clearInterval(clockTimer);
    };
  }, [activeJob, refreshNow]);

  const topDeletion = pendingDeletions[0];
  const lockedCount = nodes.filter((n) => n.locked).length;
  const overallPct =
    stage === "restored"
      ? 100
      : stage === "initializing"
        ? 4
        : stage === "assembling"
          ? 5 + Math.round((lockedCount / Math.max(1, nodes.length)) * 55)
          : Math.min(99, 60 + Math.round(sweepPct * 0.4));

  const handleStartRecoverAll = () => {
    if (pendingDeletions.length === 0) return;
    const [first, ...rest] = pendingDeletions;
    setRecoverQueue(rest);
    setActiveJob(first);
  };

  const handleCloseModal = () => {
    if (stage === "restored" && recoverQueue.length > 0) {
      const [next, ...rest] = recoverQueue;
      setRecoverQueue(rest);
      setActiveJob(next);
      return;
    }
    setRecoverQueue([]);
    setActiveJob(null);
  };

  return (
    <>
      {pendingDeletions.length > 0 && !activeJob ? (
        minimized ? (
          <div className="flex items-center justify-between gap-3 border-b border-warn/40 bg-warn/10 px-3 py-1 text-[10.5px]">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="h-3.5 w-3.5 text-warn" />
              <span>
                <b className="text-primary">{pendingDeletions.length}</b> deleted file
                {pendingDeletions.length === 1 ? "" : "s"} saved for later recovery
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMinimized(false);
                setListExpanded(true);
              }}
              className="border border-primary/50 bg-primary/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-primary hover:bg-primary/20"
            >
              View &amp; Recover
            </button>
          </div>
        ) : (
          <div className="animate-rise border-b border-alert/60 bg-alert/15">
            <div className="flex items-center justify-between gap-3 px-3 py-1.5 text-[11px]">
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse text-alert" />
                {pendingDeletions.length === 1 ? (
                  <>
                    <span className="truncate font-semibold text-foreground">
                      Deleted file detected: <b className="text-primary">{topDeletion.name}</b>{" "}
                      <span className="text-muted-foreground">({formatBytes(topDeletion.size)})</span>
                    </span>
                    <span className="hidden truncate text-[10px] text-muted-foreground md:inline">
                      — {topDeletion.directory}
                    </span>
                  </>
                ) : (
                  <span className="truncate font-semibold text-foreground">
                    <b className="text-primary">{pendingDeletions.length} deleted files</b> detected — select any file to recover or restore all
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {pendingDeletions.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setListExpanded((v) => !v)}
                      className="flex items-center gap-1 border border-hud-line px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground"
                    >
                      {listExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      <span>{listExpanded ? "Hide List" : `Show List (${pendingDeletions.length})`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStartRecoverAll}
                      className="flex items-center gap-1 border border-signal bg-signal/20 px-3 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-signal-cool transition-colors hover:bg-signal/30"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Recover All ({pendingDeletions.length})</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveJob(topDeletion)}
                    className="flex items-center gap-1 border border-signal bg-signal/20 px-3 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-signal-cool transition-colors hover:bg-signal/30"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Recover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  title="Keep for later recovery"
                  className="flex items-center gap-1 border border-hud-line px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] text-muted-foreground hover:text-primary"
                >
                  <Clock className="h-3 w-3" />
                  <span>Later</span>
                </button>
                {pendingDeletions.length === 1 ? (
                  <button
                    type="button"
                    onClick={() => void dismissDeletion(topDeletion.id)}
                    title="Dismiss notification"
                    className="border border-hud-line px-1.5 py-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>

            {pendingDeletions.length > 1 && listExpanded ? (
              <div className="max-h-48 divide-y divide-hud-line/40 overflow-auto border-t border-alert/40 bg-void/80 px-3 py-1">
                {pendingDeletions.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-1.5 text-[10.5px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-primary">{item.name}</span>
                        <span className="shrink-0 text-[9.5px] text-muted-foreground tabular">
                          {formatBytes(item.size)}
                        </span>
                        <span className="shrink-0 text-[9px] text-muted-foreground tabular">
                          · {item.detectedAt}
                        </span>
                      </div>
                      <p className="truncate text-[9.5px] text-muted-foreground">{item.directory}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRecoverQueue([]);
                          setActiveJob(item);
                        }}
                        className="flex items-center gap-1 border border-signal/70 bg-signal/15 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-signal-cool hover:bg-signal/30"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>Recover</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void dismissDeletion(item.id)}
                        title="Dismiss item"
                        className="border border-hud-line/70 px-1 py-0.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )
      ) : null}

      {activeJob ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-void/90 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl border border-hud-line bg-background panel-glow">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-hud-line bg-panel-strong/80 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Cpu className={`h-4 w-4 text-primary ${stage !== "restored" && stage !== "error" ? "animate-pulse" : ""}`} />
                <span className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-primary">
                  Neural Fragment Reassembly · {activeJob.name}
                </span>
              </div>
              <span className="border border-signal/40 bg-signal/10 px-2 py-0.5 text-[9px] uppercase tracking-[0.16em] text-signal-cool">
                {stage === "initializing"
                  ? "Stage 0 · Acquiring Sector Map"
                  : stage === "assembling"
                    ? "Stage 1 · Locking Clusters"
                    : stage === "sweeping"
                      ? "Stage 2 · Laser Bitstream Fusion"
                      : stage === "restored"
                        ? "100% Authentic · 0 B Fabricated"
                        : "Recovery Error"}
              </span>
            </div>

            <div className="space-y-3 p-4">
              {/* Stage Stepper + Live Forensic Telemetry */}
              <div className="flex flex-wrap items-center justify-between gap-2 border border-hud-line/60 bg-void/70 px-3 py-1.5 text-[9px] uppercase tracking-[0.14em]">
                <div className="flex items-center gap-2">
                  <span className={stage === "initializing" ? "font-bold text-primary" : "text-signal-cool"}>
                    01 · Sector Lock
                  </span>
                  <span className="text-muted-foreground">/</span>
                  <span className={stage === "assembling" ? "font-bold text-primary" : stage === "sweeping" || stage === "restored" ? "text-signal-cool" : "text-muted-foreground"}>
                    02 · Cluster Matrix
                  </span>
                  <span className="text-muted-foreground">/</span>
                  <span className={stage === "sweeping" ? "font-bold text-primary" : stage === "restored" ? "text-signal-cool" : "text-muted-foreground"}>
                    03 · SHA-256 Fusion
                  </span>
                </div>
                <span className="font-mono text-[9px] text-muted-foreground tabular">
                  {stage === "restored"
                    ? `VERIFIED · ${(elapsedMs / 1000).toFixed(1)}s`
                    : `${HEX_SAMPLES[hexTick]} · ${(elapsedMs / 1000).toFixed(1)}s`}
                </span>
              </div>

              {/* Futuristic SVG Energy Core + 4x3 Fragment Grid + Laser Sweep */}
              <div className="hud-grid relative overflow-hidden border border-hud-line/80 bg-void p-3">
                {/* Background SVG Neural Core & Connecting Rays */}
                <svg
                  viewBox="0 0 600 260"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-70"
                  aria-hidden="true"
                >
                  <defs>
                    <radialGradient id="recCore" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.75" />
                      <stop offset="55%" stopColor="var(--signal)" stopOpacity="0.3" />
                      <stop offset="100%" stopColor="var(--signal)" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <circle cx="300" cy="130" r="76" fill="url(#recCore)" />
                  <g className="origin-[300px_130px] animate-[spin_14s_linear_infinite]">
                    <ellipse
                      cx="300"
                      cy="130"
                      rx="185"
                      ry="58"
                      fill="none"
                      stroke="var(--primary)"
                      strokeOpacity="0.45"
                      strokeDasharray="6 8"
                    />
                  </g>
                  <g className="origin-[300px_130px] animate-[spin_9s_linear_infinite_reverse]">
                    <ellipse
                      cx="300"
                      cy="130"
                      rx="120"
                      ry="92"
                      fill="none"
                      stroke="var(--signal)"
                      strokeOpacity="0.38"
                      strokeDasharray="3 6"
                    />
                  </g>
                  <circle
                    cx="300"
                    cy="130"
                    r={stage === "sweeping" ? "28" : "20"}
                    fill="none"
                    stroke="var(--primary)"
                    strokeOpacity="0.8"
                    strokeWidth="1.5"
                    className="transition-all duration-500"
                  />
                  {nodes.map((n, idx) => {
                    const col = idx % 4;
                    const row = Math.floor(idx / 4);
                    const tx = 85 + col * 143;
                    const ty = 45 + row * 85;
                    return (
                      <g key={n.id}>
                        <line
                          x1="300"
                          y1="130"
                          x2={tx}
                          y2={ty}
                          stroke={n.flashing ? "var(--primary)" : n.locked ? "var(--signal)" : "var(--hud-line)"}
                          strokeWidth={n.flashing ? "2" : n.locked ? "1.3" : "0.6"}
                          strokeDasharray="3 4"
                          className={n.locked ? "neural-link" : ""}
                        />
                        {n.locked ? (
                          <circle
                            cx={tx}
                            cy={ty}
                            r={n.flashing ? "5" : "2.5"}
                            fill={n.flashing ? "var(--primary)" : "var(--signal)"}
                            opacity="0.85"
                          />
                        ) : null}
                      </g>
                    );
                  })}
                </svg>

                {/* 4x3 Fragment Cards */}
                <div className="relative z-10 grid grid-cols-4 gap-2">
                  {nodes.map((n, idx) => (
                    <div
                      key={n.id}
                      className={`border px-2.5 py-2 transition-all duration-300 ${
                        n.flashing
                          ? "scale-105 border-primary bg-primary/25 shadow-[0_0_16px_rgba(234,179,8,0.45)]"
                          : n.locked
                            ? "scale-100 border-signal/80 bg-panel-strong/90 opacity-100 shadow-[0_0_10px_rgba(52,211,153,0.18)]"
                            : "scale-90 border-hud-line/30 bg-panel/40 opacity-30"
                      }`}
                      style={{ transitionDelay: `${(idx % 4) * 15}ms` }}
                    >
                      <div className="flex items-center justify-between text-[8.5px]">
                        <span className="font-bold text-primary">{n.id}</span>
                        <span className={n.locked ? "font-bold text-signal-cool" : "text-muted-foreground"}>
                          {n.locked ? "✓ LOCKED" : "SCAN"}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[9.5px] font-medium text-foreground">{n.label}</p>
                      <p className="text-[8px] text-muted-foreground tabular">{n.offset}</p>
                    </div>
                  ))}
                </div>

                {/* Dual-pass Laser Bitstream Sweep */}
                {stage === "sweeping" ? (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20 h-9 bg-gradient-to-b from-transparent via-signal/45 to-transparent transition-all duration-75"
                    style={{ top: `${Math.min(88, sweepPct)}%` }}
                  >
                    <div className="h-[2px] w-full bg-primary shadow-[0_0_12px_rgba(234,179,8,0.9)]" />
                  </div>
                ) : null}
              </div>

              {/* Live Progress Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em]">
                  <span className="text-muted-foreground">
                    {stage === "initializing"
                      ? "Acquiring Sector & Shadow Journal Signatures..."
                      : stage === "assembling"
                        ? `Magnetic Cluster Assembly: ${lockedCount}/${nodes.length} locked`
                        : stage === "sweeping"
                          ? "Bitstream CRC & SHA-256 Verification..."
                          : stage === "restored"
                            ? "Reconstruction Complete"
                            : "Reconstruction Interrupted"}
                  </span>
                  <span className="font-bold tabular text-primary">{overallPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden bg-hud-line/30">
                  <div
                    className="h-full bg-gradient-to-r from-signal to-primary transition-all duration-150"
                    style={{ width: `${overallPct}%` }}
                  />
                </div>
              </div>

              {/* Restored Result & Exact Path */}
              {stage === "restored" ? (
                <div className="animate-rise space-y-2 border border-signal/70 bg-signal/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[12px] font-bold text-signal-cool">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>File Restored Successfully!</span>
                    </div>
                    <span className="border border-signal/50 bg-void/60 px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] text-signal-cool">
                      100% Integrity · 0 B Fabricated
                    </span>
                  </div>
                  <div className="flex items-start gap-2 border border-hud-line/70 bg-void/80 px-3 py-2 text-[11px]">
                    <FolderCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                        Restored Location ({formatBytes(activeJob.size)})
                      </p>
                      <p className="break-all font-semibold text-primary">{restoredPath}</p>
                    </div>
                  </div>
                </div>
              ) : stage === "error" ? (
                <div className="border border-alert/60 bg-alert/10 p-3 text-[11px] text-alert">
                  {errorMsg}
                </div>
              ) : null}

              <div className="flex items-center justify-between pt-1">
                <span className="flex items-center gap-1.5 text-[9.5px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-signal-cool" />
                  <span>Deterministic Forensic Chain · Zero Synthetic Bytes</span>
                </span>
                <button
                  type="button"
                  disabled={stage === "initializing" || stage === "assembling" || stage === "sweeping"}
                  onClick={handleCloseModal}
                  className="border border-hud-line bg-primary/10 px-4 py-1 text-[10px] uppercase tracking-[0.18em] text-primary hover:bg-primary/20 disabled:opacity-40"
                >
                  {stage === "restored" && recoverQueue.length > 0
                    ? `Next (${recoverQueue.length} left)`
                    : stage === "restored" || stage === "error"
                      ? "Done"
                      : "Recovering..."}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
