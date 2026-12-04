import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Database, FileArchive, FileText, Film, HardDrive, Image, Music, Pause, Play, RotateCcw } from "lucide-react";

import { ConfidenceMeter } from "@/components/hud/ConfidenceMeter";
import { NeuralCore } from "@/components/hud/NeuralCore";
import { Meter, Panel } from "@/components/hud/Panel";
import { StatCard } from "@/components/hud/StatCard";
import type { FileKind } from "@/lib/aegis-data";
import { formatBytes, formatCount, hexByte, hexOffset } from "@/lib/aegis-engine";
import { SPARKS, useAegis, useElapsed } from "@/lib/aegis-store";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Deep Scan — AEGIS" },
    { name: "description", content: "AEGIS deep scan console connected to live laptop storage and sentinel." },
  ] }),
  component: DeepScan,
});

const KIND_ICON: Record<FileKind, typeof Image> = {
  document: FileText, image: Image, video: Film, database: Database, archive: FileArchive, audio: Music,
};

const LEVEL_TONE: Record<string, string> = {
  INFO: "text-primary", WARN: "text-warn", DEBUG: "text-muted-foreground", ERROR: "text-alert", NEURAL: "text-signal-cool",
};

function DeepScan() {
  const s = useAegis();
  const elapsed = useElapsed();
  const [scanningDrive, setScanningDrive] = useState<string | null>(null);

  const handleScanDrive = async (driveDevice: string) => {
    const drv = driveDevice.endsWith("\\") ? driveDevice : `${driveDevice}\\`;
    setScanningDrive(drv);
    try {
      await s.scanDrive(drv);
    } finally {
      setScanningDrive(null);
    }
  };

  return (
    <div className="grid min-h-[640px] grid-cols-[minmax(0,1fr)] gap-2 lg:h-full lg:grid-cols-[230px_minmax(0,1fr)_240px] lg:grid-rows-[auto_minmax(0,1fr)_190px]">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:col-span-3 lg:grid-cols-5">
        <StatCard label="Disk used" value={s.diskUsedPct.toFixed(1)} unit="%" sub={`${s.drives.length} local drive(s)`} values={SPARKS["progress"] ?? []} />
        <StatCard label="Files analyzed" value={formatCount(s.filesAnalyzed)} sub="real laptop index" values={SPARKS["analyzed"] ?? []} tone="cool" />
        <StatCard label="Files protected" value={formatCount(s.filesFound)} sub={`${formatBytes(s.protectedBytes)} in vault`} values={SPARKS["found"] ?? []} />
        <StatCard label="Throughput" value={String(Math.round(s.throughput))} unit="MB/s" sub={`${s.recoveredCount} restored`} values={SPARKS["speed"] ?? []} />
        <StatCard label="Elapsed" value={elapsed} sub={s.scanning ? "sentinel active" : "sentinel paused"} values={SPARKS["recoverable"] ?? []} tone="cool" />
      </div>

      <Panel
        label="Drives & volumes"
        right={
          <button
            type="button"
            disabled={scanningDrive !== null}
            onClick={() => void handleScanDrive(s.selectedDrive || "C:\\")}
            className="border border-hud-line bg-primary/10 px-2 py-0.5 text-[8.5px] uppercase tracking-[0.14em] text-primary hover:bg-primary/20 disabled:opacity-50"
          >
            {scanningDrive ? "Scanning..." : `Scan ${s.selectedDrive.replace("\\", "")}`}
          </button>
        }
        bodyClassName="space-y-1.5 overflow-auto p-2"
      >
        {s.drives.length === 0 ? (
          <p className="text-[10px] text-muted-foreground">Detecting local volumes...</p>
        ) : (
          s.drives.map((d) => {
            const drvRoot = d.device.endsWith("\\") ? d.device : `${d.device}\\`;
            const isSelected =
              s.selectedDrive.replace(/\\+$/, "").toUpperCase() ===
              d.device.replace(/\\+$/, "").toUpperCase();
            const isScanningThis = scanningDrive === drvRoot;
            return (
              <div
                key={d.id}
                onClick={() => void s.selectDrive(drvRoot)}
                className={`cursor-pointer border px-2 py-1.5 transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/10"
                    : "border-hud-line/50 bg-void/40 hover:border-hud-line"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-foreground">
                    <HardDrive className={`h-3 w-3 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                    <span className="truncate">{d.device} · {d.name}</span>
                  </span>
                  <span className={isSelected ? "text-primary font-bold" : "text-muted-foreground"}>
                    {isScanningThis ? "SCANNING" : isSelected ? "SELECTED" : d.status}
                  </span>
                </div>
                <Meter value={(d.usedBytes / Math.max(1, d.capacityBytes)) * 100} className="mt-1" />
                <div className="mt-1 flex items-center justify-between gap-1 text-[8.5px] text-muted-foreground">
                  <span>{d.filesystem} · {formatBytes(d.usedBytes)} / {formatBytes(d.capacityBytes)}</span>
                  <button
                    type="button"
                    disabled={scanningDrive !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleScanDrive(drvRoot);
                    }}
                    className="border border-hud-line/70 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.12em] text-signal-cool hover:bg-signal/15 disabled:opacity-50"
                  >
                    {isScanningThis ? "..." : "Scan"}
                  </button>
                </div>
              </div>
            );
          })
        )}

        <div className="mt-2 border-t border-hud-line/60 pt-2">
          <div className="mb-1.5 flex items-center justify-between text-[9px] uppercase tracking-[0.18em] text-primary">
            <span>Sentinel · Watched</span>
            <span className="text-signal-cool">{s.watchedFolders.filter((f) => f.armed).length}/{s.watchedFolders.length} armed</span>
          </div>
          <div className="space-y-1.5">
            {s.watchedFolders.map((f) => (
              <div key={f.id} className="border border-hud-line/50 bg-void/40 px-2 py-1.5">
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="truncate text-foreground" title={f.path}>{f.name}</span>
                  <span className={f.armed ? "text-signal-cool" : "text-muted-foreground"}>
                    {f.armed ? "ARMED" : "OFF"}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[8.5px] text-muted-foreground">
                  <span className="tabular">{formatCount(f.files)} files · {formatBytes(f.protectedBytes)}</span>
                </div>
                <div className="mt-1 flex gap-1">
                  <button
                    onClick={() => void s.scanFolder(f.path)}
                    className="flex-1 border border-hud-line/70 py-0.5 text-[8.5px] uppercase tracking-[0.14em] text-primary hover:bg-primary/10"
                  >
                    Scan
                  </button>
                  <button
                    onClick={() => void s.toggleFolderSentinel(f.path)}
                    className={`flex-1 border py-0.5 text-[8.5px] uppercase tracking-[0.14em] ${f.armed ? "border-signal/60 bg-signal/10 text-signal-cool" : "border-hud-line/70 text-muted-foreground hover:text-primary"}`}
                  >
                    {f.armed ? "Armed" : "Arm"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      <Panel
        label="Neural reconstruction"
        className="row-start-2 min-h-[360px] lg:row-start-auto lg:min-h-0"
        right={
          <div className="flex gap-1">
            <button onClick={s.toggleScan} className="flex items-center gap-1 border border-hud-line px-2 py-0.5 text-[9.5px] uppercase tracking-[0.16em] text-primary hover:bg-primary/10">
              {s.scanning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {s.scanning ? "Pause" : "Resume"}
            </button>
            <button onClick={s.resetScan} aria-label="Restart scan" title="Re-scan monitored folder" className="border border-hud-line px-1.5 text-muted-foreground hover:text-primary">
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        }
        bodyClassName="relative"
      >
        <NeuralCore files={s.recovered} active={s.scanning} />
        <div className="absolute inset-x-3 bottom-2">
          <Meter value={s.progress} />
        </div>
      </Panel>

      <Panel label="Recovery confidence" bodyClassName="space-y-1.5 overflow-auto p-2">
        {s.confidence.map((c) => {
          const Icon = KIND_ICON[c.kind] ?? FileText;
          return <ConfidenceMeter key={c.kind} label={c.label} value={c.value} hint={c.hint} icon={<Icon className="h-3 w-3" />} />;
        })}
      </Panel>

      <Panel label="Scan log" className="max-h-[190px] lg:col-span-2" bodyClassName="flex flex-col-reverse overflow-auto p-2">
        <div>
          {s.logs.length === 0 ? (
            <p className="text-[10px] text-muted-foreground">Waiting for backend scan events...</p>
          ) : (
            s.logs.slice(-50).map((l) => (
              <p key={l.id} className="truncate text-[10px]">
                <span className="text-muted-foreground">{l.clock}</span>{" "}
                <span className={LEVEL_TONE[l.level] ?? "text-primary"}>[{l.level}]</span>{" "}
                <span className="text-foreground/85">{l.message}</span>
              </p>
            ))
          )}
        </div>
      </Panel>

      <Panel
        label="Hex dump"
        right={
          s.hexDump[0]?.file ? (
            <span className="max-w-[125px] truncate text-[9px] tracking-[0.12em] text-signal-cool" title={s.hexDump[0].file}>
              {s.hexDump[0].file}
            </span>
          ) : null
        }
        bodyClassName="flex flex-col overflow-hidden p-0"
      >
        <div className="grid grid-cols-[52px_minmax(0,1fr)_54px] items-center gap-2 border-b border-hud-line/50 bg-void/60 px-2.5 py-1 text-[8.5px] uppercase tracking-[0.14em] text-muted-foreground">
          <span>Off</span>
          <span>00 01 02 03 04 05 06 07</span>
          <span className="text-right">ASCII</span>
        </div>
        <div className="flex-1 space-y-0.5 overflow-auto px-2.5 py-1.5">
          {s.hexDump.length === 0 ? (
            <p className="text-[9.5px] text-muted-foreground">Reading sector bytes...</p>
          ) : (
            s.hexDump.slice(0, 12).map((r) => (
              <div
                key={r.offset}
                className="grid grid-cols-[52px_minmax(0,1fr)_54px] items-center gap-2 text-[9.5px] leading-tight tabular hover:bg-primary/5"
              >
                <span className="text-primary">{hexOffset(r.offset)}</span>
                <span className="truncate tracking-[0.04em] text-foreground/80">
                  {r.bytes.slice(0, 8).map(hexByte).join(" ")}
                </span>
                <span className="text-right text-signal-cool">{r.ascii.slice(0, 8)}</span>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
