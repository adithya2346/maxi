import { describe, expect, it } from "vitest";

import {
  buildEvidenceChain,
  clampPercent,
  confidenceScore,
  reconstruct,
  verifyChain,
  type EvidenceEntry,
} from "@/lib/aegis-engine";

/**
 * The console's hard promises, asserted on concrete numbers taken from the spec:
 * nothing is invented, confidence never oversells, and the evidence chain breaks
 * loudly if a row is touched.
 */
describe("recovery rules", () => {
  it("never fabricates bytes, even when asked to recover more than the source held", () => {
    const r = reconstruct(1000, 2500);
    expect(r.recoveredBytes).toBe(1000);
    expect(r.fabricatedBytes).toBe(0);
    expect(r.missingBytes).toBe(0);

    const partial = reconstruct(1000, 620);
    expect(partial.recoveredBytes).toBe(620);
    expect(partial.fabricatedBytes).toBe(0);
    expect(partial.missingBytes).toBe(380);
  });

  it("keeps confidence between 0 and 100 and penalises a failed decoder", () => {
    expect(confidenceScore(50, 50, true)).toBe(100);
    expect(confidenceScore(999, 10, true)).toBe(100);
    expect(confidenceScore(0, 10, true)).toBe(0);
    expect(confidenceScore(5, 10, false)).toBe(30);
    expect(clampPercent(Number.NaN)).toBe(0);
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(150)).toBe(100);
  });

  it("verifies an untouched chain of custody and rejects a tampered row", () => {
    const rows = buildEvidenceChain([
      { id: "e1", name: "samsung_nvme0.img", bytes: 2048, acquiredAt: "2026-12-04T10:00:00Z", examiner: "kura" },
      { id: "e2", name: "wd_black_nvme1.img", bytes: 4096, acquiredAt: "2026-12-04T10:05:00Z", examiner: "kura" },
    ]);
    expect(verifyChain(rows)).toBe(true);

    const tampered: EvidenceEntry[] = rows.map((row) =>
      row.id === "e2" ? { ...row, bytes: 9999 } : row,
    );
    expect(verifyChain(tampered)).toBe(false);
  });
});
