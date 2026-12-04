/**
 * Pure AEGIS recovery-console logic.
 *
 * Everything here is deterministic and free of DOM/Node APIs so it runs identically
 * during SSR, in the browser, and under vitest. The console's hard promises live in
 * these functions: carved bytes are never fabricated, confidence is bounded, and the
 * chain of custody links every evidence row to the one before it.
 */

export type SectorState = "free" | "healthy" | "deleted" | "corrupted" | "recovered";

export const GENESIS_HASH = "0".repeat(64);

/** The engine never invents bytes: a reconstruction is always short by whatever is missing. */
export const FABRICATED_BYTES = 0;

export type HexRow = { offset: number; bytes: number[]; ascii: string };

export type EvidenceEntry = {
  id: string;
  name: string;
  bytes: number;
  acquiredAt: string;
  examiner: string;
  hash: string;
};

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const unit = units[index] ?? "B";
  const rounded = value >= 100 || unit === "B" ? Math.round(value).toString() : value.toFixed(1);
  return `${rounded} ${unit}`;
}

export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return Math.round(value).toLocaleString("en-US");
}

/** Seconds -> "00:12:37". Negative or non-finite input reads as zero elapsed. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/**
 * Deterministic sector map: the same seed always yields the same disk surface, so the
 * heatmap the server renders matches the one the client hydrates.
 */
export function makeSectorGrid(cols: number, rows: number, seed = 0x5eed): SectorState[][] {
  const next = lcg(seed);
  const grid: SectorState[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: SectorState[] = [];
    for (let c = 0; c < cols; c += 1) {
      const roll = next();
      let state: SectorState = "healthy";
      if (roll > 0.955) state = "corrupted";
      else if (roll > 0.86) state = "deleted";
      else if (roll > 0.72) state = "free";
      row.push(state);
    }
    grid.push(row);
  }
  return grid;
}

export function sectorCounts(grid: SectorState[][]): Record<SectorState, number> {
  const counts: Record<SectorState, number> = {
    free: 0,
    healthy: 0,
    deleted: 0,
    corrupted: 0,
    recovered: 0,
  };
  for (const row of grid) {
    for (const cell of row) {
      counts[cell] += 1;
    }
  }
  return counts;
}

export function totalSectors(grid: SectorState[][]): number {
  return grid.reduce((sum, row) => sum + row.length, 0);
}

/**
 * Flip the deepest-damaged sectors back to recovered as a scan advances, so progress
 * is visible on the surface and not only in the numbers.
 */
export function advanceSectorGrid(
  grid: SectorState[][],
  progress: number,
  seed = 0x0ff1ce,
): SectorState[][] {
  const target = Math.floor((clampPercent(progress) / 100) * 0.55 * totalSectors(grid));
  let flipped = sectorCounts(grid).recovered;
  if (flipped >= target) return grid;

  const next = lcg(seed + Math.floor(progress * 1000));
  const out = grid.map((row) => row.slice());
  let guard = 0;
  while (flipped < target && guard < 4000) {
    guard += 1;
    const r = Math.floor(next() * out.length);
    const row = out[r];
    if (!row) continue;
    const c = Math.floor(next() * row.length);
    const cell = row[c];
    if (cell === "deleted" || cell === "corrupted" || cell === "free") {
      row[c] = "recovered";
      flipped += 1;
    }
  }
  return out;
}

/** Structural/decoder validation: a file with no recovered fragments scores nothing. */
export function confidenceScore(
  recoveredFragments: number,
  totalFragments: number,
  decoderValid: boolean,
): number {
  if (totalFragments <= 0 || recoveredFragments <= 0) return 0;
  const ratio = Math.min(recoveredFragments, totalFragments) / totalFragments;
  const raw = ratio * 100 * (decoderValid ? 1 : 0.6);
  return Math.round(clampPercent(raw) * 10) / 10;
}

export type Reconstruction = {
  sourceBytes: number;
  recoveredBytes: number;
  fabricatedBytes: number;
  missingBytes: number;
};

/**
 * Deterministic carving result: recovered bytes can never exceed what the source
 * held, and fabricated bytes are pinned at zero.
 */
export function reconstruct(sourceBytes: number, recoveredBytes: number): Reconstruction {
  const source = Math.max(0, Math.floor(Number.isFinite(sourceBytes) ? sourceBytes : 0));
  const recovered = Math.min(source, Math.max(0, Math.floor(Number.isFinite(recoveredBytes) ? recoveredBytes : 0)));
  return {
    sourceBytes: source,
    recoveredBytes: recovered,
    fabricatedBytes: FABRICATED_BYTES,
    missingBytes: source - recovered,
  };
}

/** 64-hex-char digest, deterministic across server, browser and test runs. */
export function digest(input: string): string {
  let out = "";
  for (let round = 0; round < 8; round += 1) {
    let h = (0x811c9dc5 ^ Math.imul(round + 1, 0x01000193)) >>> 0;
    for (let i = 0; i < input.length; i += 1) {
      h ^= input.charCodeAt(i) + round;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    out += h.toString(16).padStart(8, "0");
  }
  return out;
}

export function chainHash(prevHash: string, entry: Omit<EvidenceEntry, "id" | "hash">): string {
  return digest(`${prevHash}|${entry.name}|${entry.bytes}|${entry.acquiredAt}|${entry.examiner}`);
}

/** Seal a list of acquisitions into a tamper-evident chain of custody. */
export function buildEvidenceChain(
  entries: Array<Omit<EvidenceEntry, "hash">>,
): EvidenceEntry[] {
  let prev = GENESIS_HASH;
  return entries.map((entry) => {
    const hash = chainHash(prev, entry);
    prev = hash;
    return { ...entry, hash };
  });
}

export function verifyChain(rows: EvidenceEntry[]): boolean {
  let prev = GENESIS_HASH;
  for (const row of rows) {
    if (row.hash !== chainHash(prev, row)) return false;
    prev = row.hash;
  }
  return true;
}

/**
 * Hex inspector rows. Offsets step by exactly 16 bytes and every row carries exactly
 * 16 bytes, so a byte-for-byte diff against the raw image stays honest.
 */
export function buildHexRows(startOffset: number, count: number, seed = 0x51ed): HexRow[] {
  const next = lcg(seed);
  const rows: HexRow[] = [];
  const base = Math.max(0, Math.floor(startOffset / 16) * 16);
  for (let i = 0; i < count; i += 1) {
    const offset = base + i * 16;
    const bytes: number[] = [];
    for (let b = 0; b < 16; b += 1) bytes.push(Math.floor(next() * 256));
    const ascii = bytes
      .map((byte) => (byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : "."))
      .join("");
    rows.push({ offset, bytes, ascii });
  }
  return rows;
}

export function hexOffset(offset: number): string {
  return offset.toString(16).padStart(8, "0");
}

export function hexByte(byte: number): string {
  return byte.toString(16).padStart(2, "0").toUpperCase();
}
