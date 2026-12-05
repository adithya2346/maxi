import { useMemo } from "react";

import type { RecoveredFile } from "@/lib/aegis-data";
import { KIND_LABEL } from "@/lib/aegis-data";
import { formatBytes } from "@/lib/aegis-engine";
import type { PendingDeletion } from "@/lib/aegis-store";

function getDeletedSlot(index: number, total: number): { x: number; y: number; w: number; h: number } {
  if (total <= 4) {
    const corners = [
      [24, 24],
      [440, 24],
      [24, 338],
      [440, 338],
    ] as const;
    const [x, y] = corners[index] ?? [24, 24];
    return { x, y, w: 136, h: 48 };
  }

  const isRight = index % 2 === 1;
  const colIndex = Math.floor(index / 2);
  const rowsInCol = isRight ? Math.floor(total / 2) : Math.ceil(total / 2);
  const w = total > 12 ? 124 : 134;
  const gap = total > 12 ? 4 : 8;
  const availH = 388;
  const h = Math.min(46, Math.max(22, Math.floor((availH - Math.max(0, rowsInCol - 1) * gap) / Math.max(1, rowsInCol))));
  const totalColH = rowsInCol * h + Math.max(0, rowsInCol - 1) * gap;
  const startY = Math.max(12, Math.floor((412 - totalColH) / 2));

  return {
    x: isRight ? 600 - 16 - w : 16,
    y: startY + colIndex * (h + gap),
    w,
    h,
  };
}

/**
 * Centerpiece: a gold neural core with emerald rays pulling file cards in,
 * framed by cream orbit rings. Deleted files pop out from the center core
 * connected by pulsing alert rays.
 */
export function NeuralCore({
  files,
  active,
  deletedFiles = [],
}: {
  files: RecoveredFile[];
  active: boolean;
  deletedFiles?: PendingDeletion[];
}) {
  const nodes = useMemo(() => {
    const out: Array<{ x: number; y: number; r: number }> = [];
    let s = 7;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 46; i += 1) {
      const a = rnd() * Math.PI * 2;
      const d = 40 + rnd() * 95;
      out.push({ x: 300 + Math.cos(a) * d * 1.25, y: 210 + Math.sin(a) * d, r: 1 + rnd() * 2.2 });
    }
    return out;
  }, []);
  const cards = files.slice(0, 6);
  const poppedDeleted = deletedFiles;
  const slots = [
    [70, 60], [480, 55], [30, 210], [500, 230], [90, 360], [450, 370],
  ] as const;

  return (
    <svg viewBox="0 0 600 420" className="neural-core absolute inset-0 h-full w-full" data-active={active} role="img" aria-label="Neural core reassembling files">
      <defs>
        <radialGradient id="core" cx="50%" cy="45%" r="50%">
          <stop offset="0%" stopColor="var(--foreground)" />
          <stop offset="30%" stopColor="var(--signal-cool)" />
          <stop offset="100%" stopColor="var(--signal-cool)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--signal-cool)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--signal-cool)" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* cream orbit rings */}
      {[150, 115, 80].map((r, i) => (
        <ellipse key={r} cx="300" cy="210" rx={r * 1.3} ry={r * 0.42} fill="none" stroke="var(--primary)"
          strokeOpacity={0.25 + i * 0.1} strokeWidth="0.8" strokeDasharray={i === 1 ? "3 6" : undefined}
          transform={`rotate(${-12 + i * 12} 300 210)`} />
      ))}
      <g className="neural-network">
      {/* rays to the network nodes */}
      {nodes.map((n, i) => (
        <line key={i} x1="300" y1="210" x2={n.x} y2={n.y} stroke="var(--signal)" strokeOpacity={0.18 + (i % 4) * 0.08} strokeWidth="0.7" />
      ))}
      {nodes.slice(0, 30).map((n, i) => {
        const m = nodes[(i * 7 + 3) % nodes.length];
        if (!m) return null;
        return <line key={`m${i}`} x1={n.x} y1={n.y} x2={m.x} y2={m.y} stroke="var(--signal)" strokeOpacity="0.12" strokeWidth="0.5" />;
      })}
      {nodes.map((n, i) => (
        <circle key={`n${i}`} cx={n.x} cy={n.y} r={n.r} fill={i % 5 === 0 ? "var(--primary)" : "var(--signal)"} />
      ))}
      </g>
      {/* rays to file cards */}
      {cards.map((f, i) => {
        const slot = slots[i];
        if (!slot) return null;
        const [x, y] = slot;
        return (
          <g key={f.id}>
            <line x1="300" y1="210" x2={x + 35} y2={y + 14} stroke="var(--signal)" strokeWidth="1.2"
              strokeDasharray="4 4" className="neural-link" />
            <line x1={x + 35} y1={y + 14} x2="300" y2="210" stroke="var(--signal)" strokeWidth="3" strokeLinecap="round"
              pathLength="100" strokeDasharray="3 97" className="neural-stream" style={{ animationDelay: `${i * -0.3}s` }} />
            <rect x={x} y={y} width="70" height="28" fill="var(--void)" stroke="var(--primary)" strokeOpacity="0.6" strokeWidth="0.8" />
            <text x={x + 5} y={y + 11} fontSize="7" fill="var(--primary)" fontFamily="var(--font-mono)">{KIND_LABEL[f.kind]} · {f.confidence.toFixed(1)}%</text>
            <text x={x + 5} y={y + 22} fontSize="7.5" fill="var(--foreground)" fontFamily="var(--font-mono)">{f.name.slice(0, 15)}</text>
          </g>
        );
      })}
      {/* gold core */}
      <circle cx="300" cy="210" r="95" fill="url(#halo)" />
      <circle cx="300" cy="210" r="42" fill="url(#core)" className="neural-glow" />
      <circle cx="300" cy="210" r="22" fill="none" stroke="var(--primary)" strokeWidth="1" />
      {[0, 1, 2].map((i) => (
        <circle key={`p${i}`} cx="300" cy="210" r="30" fill="none" stroke={poppedDeleted.length > 0 ? "var(--alert)" : "var(--signal-cool)"} strokeWidth="1"
          className="neural-wave" style={{ animationDelay: `${i * -1}s` }} />
      ))}

      {/* Popped-up deleted files connected directly to the center core */}
      {poppedDeleted.map((df, i) => {
        const { x: dx, y: dy, w, h } = getDeletedSlot(i, poppedDeleted.length);
        const cx = dx + w / 2;
        const cy = dy + h / 2;
        const compact = h < 34;
        return (
          <g
            key={df.id}
            className="core-pop-node cursor-pointer"
            style={{ animationDelay: `${Math.min(i, 12) * 80}ms` }}
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("aegis:recover", {
                  detail: {
                    id: df.id,
                    name: df.name,
                    directory: df.directory,
                    size: df.size,
                    detectedAt: df.detectedAt,
                  },
                }),
              )
            }
          >
            <line
              x1="300"
              y1="210"
              x2={cx}
              y2={cy}
              stroke="var(--alert)"
              strokeOpacity="0.9"
              strokeWidth="1.4"
              strokeDasharray="4 4"
              className="neural-link"
            />
            <line
              x1="300"
              y1="210"
              x2={cx}
              y2={cy}
              stroke="var(--primary)"
              strokeWidth="3"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="4 96"
              className="neural-stream"
              style={{ animationDelay: `${(i % 6) * -0.4}s` }}
            />
            <circle cx={cx} cy={cy} r="3.5" fill="var(--alert)" />
            <rect
              x={dx}
              y={dy}
              width={w}
              height={h}
              rx="2"
              fill="var(--void)"
              fillOpacity="0.95"
              stroke="var(--alert)"
              strokeWidth="1.3"
            />
            {compact ? (
              <text x={dx + 6} y={dy + h / 2 + 3} fontSize="7.5" fontWeight="bold" fill="var(--foreground)" fontFamily="var(--font-mono)">
                {df.name.slice(0, 19)}
              </text>
            ) : (
              <>
                <rect x={dx} y={dy} width={w} height="13" fill="var(--alert)" fillOpacity="0.24" />
                <text x={dx + 6} y={dy + 9.5} fontSize="6.8" fontWeight="bold" fill="var(--alert)" fontFamily="var(--font-mono)">
                  DELETED · {formatBytes(df.size)}
                </text>
                <text x={dx + 6} y={dy + (h >= 44 ? 26 : 24)} fontSize="8" fontWeight="bold" fill="var(--foreground)" fontFamily="var(--font-mono)">
                  {df.name.slice(0, 20)}
                </text>
                {h >= 40 ? (
                  <text x={dx + 6} y={dy + h - 7} fontSize="6.5" fill="var(--primary)" fontFamily="var(--font-mono)">
                    CLICK TO RECOVER
                  </text>
                ) : null}
              </>
            )}
          </g>
        );
      })}

      <text x="300" y="300" textAnchor="middle" fontSize="8" letterSpacing="3" fill="var(--primary)" fontFamily="var(--font-mono)">NEURAL CORE</text>
    </svg>
  );
}
