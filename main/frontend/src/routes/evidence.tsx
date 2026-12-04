import { createFileRoute } from "@tanstack/react-router";

import { Panel } from "@/components/hud/Panel";
import { EVIDENCE_CHAIN } from "@/lib/aegis-data";
import { formatBytes, verifyChain } from "@/lib/aegis-engine";

export const Route = createFileRoute("/evidence")({
  head: () => ({ meta: [{ title: "Chain of Custody — AEGIS" }, { name: "description", content: "AEGIS evidence chain, file hashes, and chain-of-custody verification." }, { property: "og:title", content: "Chain of Custody — AEGIS" }, { property: "og:description", content: "Review evidence hashes and chain-of-custody verification in AEGIS." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Evidence,
});

function Evidence() {
  const ok = verifyChain(EVIDENCE_CHAIN);
  return (
    <Panel
      label="Chain of custody · SHA-256"
      right={<span className={`text-[9.5px] uppercase tracking-[0.18em] ${ok ? "text-primary" : "text-alert"}`}>{ok ? "Chain verified" : "Chain broken"}</span>}
      bodyClassName="divide-y divide-hud-line/50"
    >
      {EVIDENCE_CHAIN.map((e, i) => (
        <div key={e.id} className="grid grid-cols-[30px_160px_90px_170px_minmax(0,1fr)] items-center gap-3 px-3 py-2 text-[11px]">
          <span className="text-signal-cool">{String(i + 1).padStart(2, "0")}</span>
          <span className="truncate text-foreground">{e.name}</span>
          <span className="tabular text-primary">{formatBytes(e.bytes)}</span>
          <span className="tabular text-muted-foreground">{e.acquiredAt}</span>
          <span className="truncate tabular text-signal-cool">{e.hash}</span>
        </div>
      ))}
    </Panel>
  );
}
