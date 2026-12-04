import {
  buildEvidenceChain,
  makeSectorGrid,
  type EvidenceEntry,
  type SectorState,
} from "./aegis-engine";

export type Drive = {
  id: string;
  device: string;
  name: string;
  filesystem: string;
  capacityBytes: number;
  usedBytes: number;
  status: "SCANNING" | "QUEUED" | "ANALYZING" | "PENDING" | "COMPLETE";
};

export type FileKind = "document" | "image" | "video" | "database" | "archive" | "audio";

export type RecoveredFile = {
  id: string;
  name: string;
  kind: FileKind;
  bytes: number;
  fragments: number;
  confidence: number;
  source: string;
};

export type LogLevel = "INFO" | "WARN" | "DEBUG" | "ERROR" | "NEURAL";

export type LogLine = {
  id: number;
  clock: string;
  level: LogLevel;
  message: string;
};

export type WatchedFolder = {
  id: string;
  path: string;
  files: number;
  protectedBytes: number;
  lastIntercept: string;
  armed: boolean;
};

export type VaultItem = {
  id: string;
  name: string;
  kind: FileKind;
  bytes: number;
  version: number;
  sealedAt: string;
  hash: string;
  restored: boolean;
};

export type RepairJob = {
  id: string;
  name: string;
  kind: FileKind;
  bytes: number;
  damage: string;
  confidence: number;
};

export const HEATMAP_COLS = 42;
export const HEATMAP_ROWS = 13;

export const INITIAL_HEATMAP: SectorState[][] = makeSectorGrid(HEATMAP_COLS, HEATMAP_ROWS);

export const DRIVES: Drive[] = [
  {
    id: "d0",
    device: "NVMe0",
    name: "Samsung SSD 990 PRO",
    filesystem: "NTFS",
    capacityBytes: 2 * 1024 ** 4,
    usedBytes: 1.82 * 1024 ** 4,
    status: "SCANNING",
  },
  {
    id: "d1",
    device: "NVMe1",
    name: "WD_BLACK SN850X",
    filesystem: "NTFS",
    capacityBytes: 2 * 1024 ** 4,
    usedBytes: 1.12 * 1024 ** 4,
    status: "SCANNING",
  },
  {
    id: "d2",
    device: "SATA0",
    name: "Seagate Barracuda 4TB",
    filesystem: "NTFS",
    capacityBytes: 4 * 1024 ** 4,
    usedBytes: 2.31 * 1024 ** 4,
    status: "QUEUED",
  },
  {
    id: "d3",
    device: "USB0",
    name: "SanDisk Extreme Pro",
    filesystem: "exFAT",
    capacityBytes: 1 * 1024 ** 4,
    usedBytes: 0.54 * 1024 ** 4,
    status: "ANALYZING",
  },
  {
    id: "d4",
    device: "RAW0",
    name: "Unallocated Image — disk.dd",
    filesystem: "RAW",
    capacityBytes: 128 * 1024 ** 3,
    usedBytes: 128 * 1024 ** 3,
    status: "PENDING",
  },
];

export const CONFIDENCE_KINDS: Array<{ kind: FileKind; label: string; value: number }> = [
  { kind: "document", label: "Documents", value: 96.8 },
  { kind: "image", label: "Images", value: 94.2 },
  { kind: "video", label: "Videos", value: 91.7 },
  { kind: "database", label: "Databases", value: 88.6 },
  { kind: "archive", label: "Archives", value: 83.4 },
  { kind: "audio", label: "Audio", value: 76.9 },
];

export const SEED_LOGS: LogLine[] = [
  { id: 1, clock: "14:27:16", level: "INFO", message: "Initializing neural recovery engine v2.8.4" },
  { id: 2, clock: "14:27:17", level: "INFO", message: "Loading device descriptors... 6 drives found" },
  { id: 3, clock: "14:27:18", level: "NEURAL", message: "Pattern model loaded: 412 signatures, 9.4M weights" },
  { id: 4, clock: "14:27:22", level: "INFO", message: "Starting deep scan on NVMe0 (Samsung SSD 990 PRO)" },
  { id: 5, clock: "14:27:31", level: "DEBUG", message: "Reading sector 1,532,448 / 2,240,000 [68.4%]" },
  { id: 6, clock: "14:27:42", level: "INFO", message: "Found file signature: JPEG (0xFFD8FE0) at offset 0x2C4F8A0" },
  { id: 7, clock: "14:27:55", level: "WARN", message: "Partial header detected - attempting neural reconstruction" },
  { id: 8, clock: "14:28:03", level: "NEURAL", message: "Reconstructing file structures with neural network..." },
  { id: 9, clock: "14:28:12", level: "INFO", message: "Matched 8,742 fragments (66.8%) across 12 sources" },
  { id: 10, clock: "14:28:24", level: "ERROR", message: "Corrupt segment at LBA 0x8C3F2A0 - attempting repair" },
  { id: 11, clock: "14:28:37", level: "INFO", message: "Recovered file: IMG_4823.jpg (6.8 MB) [confidence 98.7%]" },
  { id: 12, clock: "14:28:51", level: "NEURAL", message: "Fragment adjacency scored: 7 active threads" },
];

export const LOG_TEMPLATES: Array<{ level: LogLevel; text: string }> = [
  { level: "DEBUG", text: "Reading sector {sector} / {total} [{pct}%]" },
  { level: "INFO", text: "Found file signature: {sig} at offset {hex}" },
  { level: "NEURAL", text: "Scoring fragment continuation {hex} -> {hex2} (confidence {conf}%)" },
  { level: "INFO", text: "Reassembling {kind} chain: {frag}/{fragTotal} chunks complete" },
  { level: "WARN", text: "Decoder rejected {hex} - retrying with structural repair" },
  { level: "INFO", text: "Recovered file: {file} [{size}] [confidence {conf}%]" },
  { level: "NEURAL", text: "Pattern lock: {sig} matched against {frag} orphaned clusters" },
  { level: "DEBUG", text: "Carving pass {n}: {hex} bytes read, 0 fabricated" },
  { level: "INFO", text: "Chain-of-custody hash sealed for {file}" },
  { level: "ERROR", text: "Bad cluster at LBA {hex} - marking sector corrupted" },
];

export const SIGNATURES = ["JPEG", "PNG", "PDF", "ZIP", "SQLite", "MP4", "MP3", "DOCX", "XLSX"];

export const RECOVERED_FILES: RecoveredFile[] = [
  { id: "f1", name: "IMG_4827.jpg", kind: "image", bytes: 8.7 * 1024 ** 2, fragments: 24, confidence: 92.3, source: "NVMe0" },
  { id: "f2", name: "Project_Report.docx", kind: "document", bytes: 4.2 * 1024 ** 2, fragments: 11, confidence: 94.6, source: "NVMe0" },
  { id: "f3", name: "holiday.mov", kind: "video", bytes: 1.2 * 1024 ** 3, fragments: 48, confidence: 88.7, source: "SATA0" },
  { id: "f4", name: "customer_db.sqlite", kind: "database", bytes: 12.4 * 1024 ** 2, fragments: 37, confidence: 90.1, source: "NVMe1" },
  { id: "f5", name: "invoice_2023.pdf", kind: "document", bytes: 3.1 * 1024 ** 2, fragments: 8, confidence: 86.4, source: "USB0" },
  { id: "f6", name: "family.jpg", kind: "image", bytes: 6.8 * 1024 ** 2, fragments: 19, confidence: 91.7, source: "NVMe0" },
  { id: "f7", name: "archive.db", kind: "database", bytes: 48.7 * 1024 ** 2, fragments: 122, confidence: 78.9, source: "RAW0" },
  { id: "f8", name: "notes.pdf", kind: "document", bytes: 1.8 * 1024 ** 2, fragments: 5, confidence: 97.2, source: "NVMe1" },
];

export const WATCHED_FOLDERS: WatchedFolder[] = [
  { id: "w1", path: "C:\\Users\\adith\\Desktop\\Maxi\\clients", files: 1284, protectedBytes: 8.4 * 1024 ** 3, lastIntercept: "14:31:02", armed: true },
  { id: "w2", path: "D:\\Projects\\archive-2019", files: 462, protectedBytes: 2.1 * 1024 ** 3, lastIntercept: "14:29:44", armed: true },
  { id: "w3", path: "C:\\Users\\adith\\Documents\\tax", files: 96, protectedBytes: 340 * 1024 ** 2, lastIntercept: "14:22:18", armed: true },
  { id: "w4", path: "E:\\Photo Library", files: 8211, protectedBytes: 41.6 * 1024 ** 3, lastIntercept: "14:18:07", armed: false },
  { id: "w5", path: "D:\\Maxi\\evidence-out", files: 57, protectedBytes: 1.2 * 1024 ** 3, lastIntercept: "14:02:55", armed: true },
];

export const VAULT_ITEMS: VaultItem[] = [
  { id: "v1", name: "contract_final.docx", kind: "document", bytes: 2.4 * 1024 ** 2, version: 4, sealedAt: "2026-12-01 09:14:22", hash: "a3f1c9", restored: false },
  { id: "v2", name: "studio_master.psd", kind: "image", bytes: 214 * 1024 ** 2, version: 2, sealedAt: "2026-12-01 11:02:41", hash: "7de4b0", restored: false },
  { id: "v3", name: "ledger.sqlite", kind: "database", bytes: 38.6 * 1024 ** 2, version: 9, sealedAt: "2026-12-02 08:47:03", hash: "c02a18", restored: false },
  { id: "v4", name: "launch_cut.mp4", kind: "video", bytes: 1.4 * 1024 ** 3, version: 1, sealedAt: "2026-12-02 16:20:55", hash: "55f9e1", restored: false },
  { id: "v5", name: "keys.tar.gz", kind: "archive", bytes: 4.7 * 1024 ** 2, version: 3, sealedAt: "2026-12-03 07:11:19", hash: "e17d33", restored: false },
  { id: "v6", name: "voice_memo.mp3", kind: "audio", bytes: 18.2 * 1024 ** 2, version: 1, sealedAt: "2026-12-03 19:55:02", hash: "9b440a", restored: false },
  { id: "v7", name: "brand_board.png", kind: "image", bytes: 6.1 * 1024 ** 2, version: 6, sealedAt: "2026-12-04 08:03:37", hash: "2ac7f5", restored: false },
  { id: "v8", name: "quarterly.xlsx", kind: "document", bytes: 880 * 1024, version: 5, sealedAt: "2026-12-04 10:41:26", hash: "f8301c", restored: false },
];

export const REPAIR_JOBS: RepairJob[] = [
  { id: "r1", name: "IMG_4827.jpg", kind: "image", bytes: 8.7 * 1024 ** 2, damage: "Truncated Huffman table", confidence: 92.3 },
  { id: "r2", name: "holiday.mov", kind: "video", bytes: 1.2 * 1024 ** 3, damage: "Missing moov atom", confidence: 88.7 },
  { id: "r3", name: "customer_db.sqlite", kind: "database", bytes: 12.4 * 1024 ** 2, damage: "Broken B-tree page 0x1F", confidence: 90.1 },
  { id: "r4", name: "invoice_2023.pdf", kind: "document", bytes: 3.1 * 1024 ** 2, damage: "xref table overwrite", confidence: 86.4 },
];

export const EVIDENCE_CHAIN: EvidenceEntry[] = buildEvidenceChain([
  { id: "e1", name: "disk.dd", bytes: 128 * 1024 ** 3, acquiredAt: "2026-12-04T09:02:11Z", examiner: "adith" },
  { id: "e2", name: "mft_index.bin", bytes: 412 * 1024 ** 2, acquiredAt: "2026-12-04T09:06:48Z", examiner: "adith" },
  { id: "e3", name: "recycle_bin.bin", bytes: 88 * 1024 ** 2, acquiredAt: "2026-12-04T09:11:02Z", examiner: "adith" },
  { id: "e4", name: "shadow_vault.snap", bytes: 2.4 * 1024 ** 3, acquiredAt: "2026-12-04T09:18:40Z", examiner: "adith" },
  { id: "e5", name: "recovered_set.zip", bytes: 247 * 1024 ** 3, acquiredAt: "2026-12-04T10:02:57Z", examiner: "adith" },
]);

export const SPARK_SERIES: Record<string, number[]> = {
  progress: [12, 18, 24, 29, 38, 44, 51, 57, 61, 66, 68, 71],
  analyzed: [4, 9, 14, 22, 31, 38, 47, 58, 66, 74, 81, 88],
  found: [2, 5, 8, 11, 18, 24, 29, 36, 41, 47, 52, 58],
  recoverable: [30, 34, 33, 41, 46, 52, 55, 61, 64, 69, 73, 78],
  speed: [22, 41, 38, 55, 62, 48, 71, 66, 82, 77, 91, 86],
  sentinel: [8, 12, 7, 18, 24, 16, 28, 34, 22, 38, 44, 31],
  vault: [10, 14, 19, 17, 26, 31, 28, 38, 42, 47, 44, 52],
  repair: [4, 8, 12, 9, 16, 21, 18, 26, 31, 28, 36, 42],
  evidence: [2, 4, 6, 9, 11, 14, 17, 19, 23, 26, 29, 33],
};

export const KIND_LABEL: Record<FileKind, string> = {
  document: "DOC",
  image: "IMG",
  video: "VID",
  database: "DB",
  archive: "ZIP",
  audio: "AUD",
};
