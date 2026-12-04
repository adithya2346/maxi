import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  advanceSectorGrid,
  clampPercent,
  formatBytes,
  formatClock,
  hexOffset,
  confidenceScore,
} from "./aegis-engine";
import {
  CONFIDENCE_KINDS,
  INITIAL_HEATMAP,
  LOG_TEMPLATES,
  RECOVERED_FILES,
  SIGNATURES,
  SPARK_SERIES,
  type LogLine,
  type LogLevel,
  type RecoveredFile,
} from "./aegis-data";
import type { SectorState } from "./aegis-engine";

type EngineState = {
  scanning: boolean;
  progress: number;
  sectorsScanned: number;
  totalSectors: number;
  filesAnalyzed: number;
  filesFound: number;
  fragments: number;
  throughput: number;
  elapsedSeconds: number;
  logs: LogLine[];
  recovered: RecoveredFile[];
  heatmap: SectorState[][];
};

const TOTAL_SECTORS = 1_953_525_376;

const INITIAL: EngineState = {
  scanning: true,
  progress: 68.4,
  sectorsScanned: 1_336_211_340,
  totalSectors: TOTAL_SECTORS,
  filesAnalyzed: 1_482_771,
  filesFound: 423_617,
  fragments: 3_421_908,
  throughput: 412,
  elapsedSeconds: 742,
  logs: [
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
  ],
  recovered: RECOVERED_FILES,
  heatmap: INITIAL_HEATMAP,
};

type EngineApi = EngineState & {
  toggleScan: () => void;
  resetScan: () => void;
  addRecovered: (file: RecoveredFile) => void;
  pushLog: (level: LogLevel, message: string) => void;
};

const AegisContext = createContext<EngineApi | null>(null);

const FILE_NAMES = [
  "vacation_04.jpg",
  "thesis_final.docx",
  "site_backup.zip",
  "payroll.sqlite",
  "demo_take_2.mp4",
  "passport_scan.png",
  "mixdown_v9.mp3",
  "client_notes.pdf",
  "vm_snapshot.vmdk",
  "keynotes.key",
];

function pick<T>(list: T[]): T {
  const index = Math.floor(Math.random() * list.length);
  return (list[index] ?? list[0]) as T;
}

function hex(): string {
  return "0x" + Math.floor(Math.random() * 0xffffff).toString(16).toUpperCase().padStart(6, "0");
}

function stamp(): string {
  const now = new Date();
  return [
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join(":");
}

function renderTemplate(
  template: { level: LogLevel; text: string },
  state: EngineState,
): string {
  const sig = pick(SIGNATURES);
  const kind = pick(["DOCX", "JPEG", "MP4", "SQLite", "ZIP"]);
  const frags = 5 + Math.floor(Math.random() * 60);
  const conf = 60 + Math.random() * 39;
  const size = formatBytes(0.4 * 1024 ** 2 + Math.random() * 90 * 1024 ** 2);
  return template.text
    .replace("{sector}", (state.sectorsScanned + 4096).toLocaleString("en-US"))
    .replace("{total}", state.totalSectors.toLocaleString("en-US"))
    .replace("{pct}", state.progress.toFixed(1))
    .replace("{sig}", sig)
    .replace("{hex2}", hex())
    .replace("{hex}", hex())
    .replace("{kind}", kind)
    .replace("{fragTotal}", String(frags + 6))
    .replace("{frag}", String(frags))
    .replace("{file}", pick(FILE_NAMES))
    .replace("{size}", size)
    .replace("{conf}", conf.toFixed(1))
    .replace("{n}", String(1 + Math.floor(Math.random() * 8)));
}

export function AegisProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EngineState>(INITIAL);
  const logId = useRef(INITIAL.logs.length + 1);
  const fileSeq = useRef(0);

  const pushLog = useCallback((level: LogLevel, message: string) => {
    setState((prev) => {
      const id = logId.current;
      logId.current += 1;
      const line: LogLine = { id, clock: stamp(), level, message };
      return { ...prev, logs: [...prev.logs.slice(-59), line] };
    });
  }, []);

  const addRecovered = useCallback((file: RecoveredFile) => {
    setState((prev) => ({
      ...prev,
      recovered: [file, ...prev.recovered].slice(0, 24),
      filesFound: prev.filesFound + 1,
    }));
  }, []);

  const toggleScan = useCallback(() => {
    setState((prev) => ({ ...prev, scanning: !prev.scanning }));
  }, []);

  const resetScan = useCallback(() => {
    setState((prev) => ({
      ...prev,
      scanning: true,
      progress: 0,
      sectorsScanned: 0,
      filesAnalyzed: 0,
      filesFound: 0,
      fragments: 0,
      elapsedSeconds: 0,
      heatmap: INITIAL_HEATMAP,
    }));
    pushLog("INFO", "Deep scan reset - re-reading sector 0");
  }, [pushLog]);

  useEffect(() => {
    if (!state.scanning) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        if (!prev.scanning) return prev;
        const progress = clampPercent(prev.progress + Math.random() * 0.42 + 0.08);
        const done = progress >= 100;
        const sectorsScanned = Math.min(
          prev.totalSectors,
          Math.floor(prev.totalSectors * (progress / 100)),
        );
        const nextLogs = [...prev.logs];
        const burst = 1 + Math.floor(Math.random() * 2);
        for (let i = 0; i < burst; i += 1) {
          const template = pick(LOG_TEMPLATES);
          const id = logId.current;
          logId.current += 1;
          nextLogs.push({ id, clock: stamp(), level: template.level, message: renderTemplate(template, prev) });
        }
        while (nextLogs.length > 60) nextLogs.shift();

        const recovered = [...prev.recovered];
        if (Math.random() > 0.82) {
          fileSeq.current += 1;
          const kind = pick(["document", "image", "video", "database", "archive", "audio"]) as RecoveredFile["kind"];
          const fragments = 4 + Math.floor(Math.random() * 40);
          recovered.unshift({
            id: `live-${fileSeq.current}`,
            name: pick(FILE_NAMES),
            kind,
            bytes: 0.4 * 1024 ** 2 + Math.random() * 60 * 1024 ** 2,
            fragments,
            confidence: confidenceScore(
              Math.floor(fragments * (0.7 + Math.random() * 0.3)),
              fragments,
              Math.random() > 0.15,
            ),
            source: pick(["NVMe0", "NVMe1", "SATA0", "USB0", "RAW0"]),
          });
          if (recovered.length > 24) recovered.pop();
        }

        return {
          ...prev,
          progress: done ? 100 : progress,
          scanning: !done,
          sectorsScanned,
          filesAnalyzed: prev.filesAnalyzed + Math.floor(Math.random() * 900),
          filesFound: prev.filesFound + Math.floor(Math.random() * 60),
          fragments: prev.fragments + Math.floor(Math.random() * 4200),
          throughput: Math.max(120, Math.min(980, prev.throughput + (Math.random() - 0.5) * 60)),
          elapsedSeconds: prev.elapsedSeconds + 1,
          logs: nextLogs,
          recovered,
          heatmap: advanceSectorGrid(prev.heatmap, progress),
        };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state.scanning]);

  const api = useMemo<EngineApi>(
    () => ({ ...state, toggleScan, resetScan, addRecovered, pushLog }),
    [state, toggleScan, resetScan, addRecovered, pushLog],
  );

  return <AegisContext.Provider value={api}>{children}</AegisContext.Provider>;
}

export function useAegis(): EngineApi {
  const ctx = useContext(AegisContext);
  if (!ctx) throw new Error("useAegis must be used inside <AegisProvider>");
  return ctx;
}

export function useElapsed(): string {
  const { elapsedSeconds } = useAegis();
  return formatClock(elapsedSeconds);
}

export function useOffsetLabel(): string {
  const { sectorsScanned } = useAegis();
  return hexOffset(sectorsScanned % 0xfffffff);
}

export const SPARKS = SPARK_SERIES;
export const CONFIDENCE = CONFIDENCE_KINDS;
