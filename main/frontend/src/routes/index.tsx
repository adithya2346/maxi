import { createFileRoute } from "@tanstack/react-router";
import { Database, FileArchive, FileText, Film, Image, Music, Pause, Play, RotateCcw } from "lucide-react";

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

  return (
    <div className="grid min-h-[640px] grid-cols-[minmax(0,1fr)] gap-2 lg:h-full lg:grid-cols-[230px_minmax(0,1fr)_240px] lg:grid-rows-[auto_minmax(0,1fr)_190px]">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:col-span-3 lg:grid-cols-5">
        <StatCard label="Disk used" value={s.diskUsedPct.toFixed(1)} unit="%" sub={`${s.drives.length} local drive(s)`} values={SPARKS["progress"] ?? []} />
        <StatCard label="Files analyzed" value={formatCount(s.filesAnalyzed)} sub="real laptop index" values={SPARKS["analyzed"] ?? []} tone="cool" />
        <StatCard label="Files protected" value={formatCount(s.filesFound)} sub={`${formatBytes(s.protectedBytes)} in vault`} values={SPARKS["found"] ?? []} />
        <StatCard label="Throughput" value={String(Math.round(s.throughput))} unit="MB/s" sub={`${s.recoveredCount} restored`} values={SPARKS["speed"] ?? []} />
        <StatCard label="Elapsed" value={elapsed} sub={s.scanning ? "sentinel active" : "sentinel paused"} values={SPARKS["recoverable"] ?? []} tone="cool" />
      </div>

      <Panel label="Drives & volumes" bodyClassName="space-y-1.5 overflow-auto p-2">
        {s.drives.length === 0 ? (
          <p className="text-[10px] text-muted-foreground">Detecting local volumes...</p>
        ) : (
          s.drives.map((d) => (
            <div key={d.id} className="border border-hud-line/50 bg-void/40 px-2 py-1.5">
              <div className="flex justify-between gap-2 text-[10px]">
                <span className="truncate text-foreground">{d.device} · {d.name}</span>
                <span className={d.status === "SCANNING" ? "text-signal-cool" : "text-muted-foreground"}>{d.status}</span>
              </div>
              <Meter value={(d.usedBytes / Math.max(1, d.capacityBytes)) * 100} className="mt-1" />
              <span className="text-[9px] text-muted-foreground">{d.filesystem} · {formatBytes(d.usedBytes)} / {formatBytes(d.capacityBytes)}</span>
            </div>
          ))
        )}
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
          return <ConfidenceMeter key={c.kind} label={`${c.label} (${c.count})`} value={c.value} icon={<Icon className="h-3 w-3" />} />;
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

      <Panel label="Hex dump" bodyClassName="overflow-hidden p-2">
        {s.hexDump.length === 0 ? (
          <p className="text-[9.5px] text-muted-foreground">Reading sector bytes...</p>
        ) : (
          s.hexDump.slice(0, 10).map((r) => (
            <p key={r.offset} className="truncate text-[9.5px] tabular">
              <span className="text-primary">{hexOffset(r.offset)}</span>{" "}
              <span className="text-foreground/70">{r.bytes.slice(0, 8).map(hexByte).join(" ")}</span>{" "}
              <span className="text-signal-cool">{r.ascii.slice(0, 8)}</span>
            </p>
          ))
        )}
      </Panel>
    </div>
  );
}
