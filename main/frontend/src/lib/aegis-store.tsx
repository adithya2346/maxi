import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { Drive, FileKind, LogLevel, LogLine, RecoveredFile } from "./aegis-data";
import { formatClock } from "./aegis-engine";

export type WatchedFolder = {
  id: string;
  path: string;
  name: string;
  files: number;
  protectedBytes: number;
  armed: boolean;
  lastIntercept: string;
};

export type ConfidenceRow = {
  kind: FileKind;
  label: string;
  value: number;
  count: number;
  totalBytes?: number;
  intactCount?: number;
  deletedCount?: number;
  hint?: string;
};

export type HexRow = {
  offset: number;
  bytes: number[];
  ascii: string;
  file?: string;
};

export type PendingDeletion = {
  id: string;
  name: string;
  directory: string;
  full_path: string;
  size: number;
  detectedAt: string;
};

export type EngineState = {
  scanning: boolean;
  sentinelDir: string;
  selectedDrive: string;
  progress: number;
  diskUsedPct: number;
  filesAnalyzed: number;
  filesFound: number;
  deletedCount: number;
  recoveredCount: number;
  protectedBytes: number;
  throughput: number;
  elapsedSeconds: number;
  drives: Drive[];
  watchedFolders: WatchedFolder[];
  pendingDeletions: PendingDeletion[];
  confidence: ConfidenceRow[];
  logs: LogLine[];
  recovered: RecoveredFile[];
  hexDump: HexRow[];
};

const EMPTY_STATE: EngineState = {
  scanning: true,
  sentinelDir: "",
  selectedDrive: "C:\\",
  progress: 0,
  diskUsedPct: 0,
  filesAnalyzed: 0,
  filesFound: 0,
  deletedCount: 0,
  recoveredCount: 0,
  protectedBytes: 0,
  throughput: 0,
  elapsedSeconds: 0,
  drives: [],
  watchedFolders: [],
  pendingDeletions: [],
  confidence: [
    { kind: "document", label: "Documents", value: 0, count: 0 },
    { kind: "image", label: "Images", value: 0, count: 0 },
    { kind: "video", label: "Videos", value: 0, count: 0 },
    { kind: "database", label: "Databases", value: 0, count: 0 },
    { kind: "archive", label: "Archives", value: 0, count: 0 },
    { kind: "audio", label: "Audio", value: 0, count: 0 },
  ],
  logs: [],
  recovered: [],
  hexDump: [],
};

type EngineApi = EngineState & {
  toggleScan: () => void;
  resetScan: () => void;
  refreshNow: () => Promise<void>;
  scanFolder: (directory?: string) => Promise<void>;
  selectDrive: (drive: string) => Promise<void>;
  scanDrive: (drive?: string) => Promise<void>;
  toggleFolderSentinel: (directory: string) => Promise<void>;
  dismissDeletion: (id: string) => Promise<void>;
  addRecovered: (file: RecoveredFile) => void;
  pushLog: (level: LogLevel, message: string) => void;
};

const AegisContext = createContext<EngineApi | null>(null);

export const SPARKS: Record<string, number[]> = {
  progress: [20, 40, 60, 80, 92, 98, 100],
  analyzed: [10, 18, 25, 34, 42, 50, 58],
  found: [8, 14, 22, 30, 38, 44, 52],
  speed: [180, 240, 310, 290, 360, 405, 420],
  recoverable: [12, 16, 20, 24, 28, 32, 36],
  sentinel: [1, 1, 1, 1, 1, 1, 1],
  vault: [10, 15, 22, 28, 34, 40, 46],
  repair: [90, 92, 94, 95, 97, 98, 99],
};

export const CONFIDENCE: Array<{ kind: FileKind; label: string; value: number }> = [];

export function AegisProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EngineState>(EMPTY_STATE);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/system/overview");
      if (!res.ok) return;
      const data = await res.json();
      setState((prev) => ({
        ...prev,
        scanning: Boolean(data.scanning),
        sentinelDir: data.sentinelDir ?? prev.sentinelDir,
        selectedDrive: data.selectedDrive ?? prev.selectedDrive,
        progress: Number(data.stats?.progress ?? 0),
        diskUsedPct: Number(data.stats?.diskUsedPct ?? 0),
        filesAnalyzed: Number(data.stats?.filesAnalyzed ?? 0),
        filesFound: Number(data.stats?.filesFound ?? 0),
        deletedCount: Number(data.stats?.deletedCount ?? 0),
        recoveredCount: Number(data.stats?.recoveredCount ?? 0),
        protectedBytes: Number(data.stats?.protectedBytes ?? 0),
        throughput: Number(data.stats?.throughputMb ?? 0),
        drives: Array.isArray(data.drives) ? data.drives : prev.drives,
        watchedFolders: Array.isArray(data.watchedFolders) ? data.watchedFolders : prev.watchedFolders,
        pendingDeletions: Array.isArray(data.pendingDeletions) ? data.pendingDeletions : prev.pendingDeletions,
        confidence: Array.isArray(data.confidence) ? data.confidence : prev.confidence,
        logs: Array.isArray(data.logs) ? data.logs : prev.logs,
        recovered: Array.isArray(data.recentFiles) ? data.recentFiles : prev.recovered,
        hexDump: Array.isArray(data.hexDump) ? data.hexDump : prev.hexDump,
      }));
    } catch {
      // Backend starting or offline in Vitest
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
    const poll = setInterval(() => {
      void fetchOverview();
    }, 2500);
    const clock = setInterval(() => {
      setState((prev) => ({ ...prev, elapsedSeconds: prev.elapsedSeconds + 1 }));
    }, 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [fetchOverview]);

  const toggleScan = useCallback(() => {
    void fetch("/api/system/sentinel/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).then(() => fetchOverview());
  }, [fetchOverview]);

  const scanFolder = useCallback(
    async (directory?: string) => {
      await fetch("/api/system/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directory }),
      });
      await fetchOverview();
    },
    [fetchOverview],
  );

  const selectDrive = useCallback(
    async (drive: string) => {
      setState((prev) => ({ ...prev, selectedDrive: drive }));
      await fetch("/api/system/drive/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drive }),
      });
      await fetchOverview();
    },
    [fetchOverview],
  );

  const scanDrive = useCallback(
    async (drive?: string) => {
      const targetDrive = drive || state.selectedDrive || "C:\\";
      await fetch("/api/system/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drive: targetDrive }),
      });
      await fetchOverview();
    },
    [fetchOverview, state.selectedDrive],
  );

  const toggleFolderSentinel = useCallback(
    async (directory: string) => {
      await fetch("/api/system/sentinel/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directory }),
      });
      await fetchOverview();
    },
    [fetchOverview],
  );

  const dismissDeletion = useCallback(
    async (id: string) => {
      setState((prev) => ({
        ...prev,
        pendingDeletions: prev.pendingDeletions.filter((d) => d.id !== id),
      }));
      await fetch("/api/system/deletions/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      }).catch(() => {});
    },
    [],
  );

  const resetScan = useCallback(() => {
    void scanFolder();
  }, [scanFolder]);

  const addRecovered = useCallback((file: RecoveredFile) => {
    setState((prev) => ({
      ...prev,
      recovered: [file, ...prev.recovered],
      recoveredCount: prev.recoveredCount + 1,
    }));
  }, []);

  const pushLog = useCallback((level: LogLevel, message: string) => {
    const now = new Date();
    const clock = [
      String(now.getHours()).padStart(2, "0"),
      String(now.getMinutes()).padStart(2, "0"),
      String(now.getSeconds()).padStart(2, "0"),
    ].join(":");
    setState((prev) => ({
      ...prev,
      logs: [...prev.logs.slice(-79), { id: Date.now(), clock, level, message }],
    }));
  }, []);

  const value = useMemo<EngineApi>(
    () => ({
      ...state,
      toggleScan,
      resetScan,
      refreshNow: fetchOverview,
      scanFolder,
      selectDrive,
      scanDrive,
      toggleFolderSentinel,
      dismissDeletion,
      addRecovered,
      pushLog,
    }),
    [state, toggleScan, resetScan, fetchOverview, scanFolder, selectDrive, scanDrive, toggleFolderSentinel, dismissDeletion, addRecovered, pushLog],
  );

  return <AegisContext.Provider value={value}>{children}</AegisContext.Provider>;
}

export function useAegis() {
  const ctx = useContext(AegisContext);
  if (!ctx) throw new Error("useAegis must be used inside AegisProvider");
  return ctx;
}

export function useElapsed() {
  return formatClock(useAegis().elapsedSeconds);
}
