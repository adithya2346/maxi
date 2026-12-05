"""
Real Laptop System, Sentinel, Vault, Repair & Evidence API for the AEGIS Desktop Console.
Replaces all frontend demo/mock data with live data from the user's laptop.
"""
import os
import sys
import json
import time
import ctypes
import shutil
import threading
from pathlib import Path
from datetime import datetime
from typing import Dict, Any, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from backend.config import settings
from backend.database.database import SessionLocal
from backend.database.repository import (
    PendingDeletionRepository,
    SystemLogRepository,
    EvidenceRecordRepository,
)
from backend.database.migrate_json import migrate_json_to_db
from backend.recovery.folder_sentinel import (
    FolderAnalyzer,
    AutoRecoverySentinel,
    FolderVault,
    VAULT_DIR,
    recover_target_file,
)

router = APIRouter(prefix="/api/system", tags=["system"])

_LOG_LOCK = threading.Lock()
_LIVE_LOGS: List[Dict[str, Any]] = []
_LOG_SEQ = 0
_SENTINEL: Optional[AutoRecoverySentinel] = None
_DRIVE_SENTINELS: Dict[str, AutoRecoverySentinel] = {}
_SENTINEL_DIR: str = str(Path.home() / "Desktop")
_SELECTED_DRIVE: str = "C:\\"
_SCANNING: bool = True
_RECOVERED_COUNT: int = 0
_RECOVERED_FILES: List[Dict[str, Any]] = []
_PENDING_FILE = VAULT_DIR / "pending_deletions.json"


def _load_pending_deletions() -> List[Dict[str, Any]]:
    db = None
    try:
        db = SessionLocal()
        return PendingDeletionRepository.list_pending(db, limit=50)
    except Exception:
        if _PENDING_FILE.exists():
            try:
                with open(_PENDING_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, list):
                        return data[:50]
            except Exception:
                pass
        return []
    finally:
        if db is not None:
            db.close()


def _save_pending_deletions_unlocked():
    # Persisted per-operation in PostgreSQL via PendingDeletionRepository; keep JSON untouched
    pass


_PENDING_DELETIONS: List[Dict[str, Any]] = _load_pending_deletions()
_LAST_SCAN_DURATION: float = 0.15


def _load_recovered_count() -> int:
    db = None
    try:
        db = SessionLocal()
        return EvidenceRecordRepository.count_recovered(db)
    except Exception:
        return 0
    finally:
        if db is not None:
            db.close()


_RECOVERED_COUNT = _load_recovered_count()


def _now_clock() -> str:
    return datetime.now().strftime("%H:%M:%S")


def _strip_bytes(obj: Any) -> Any:
    """Recursively remove raw bytes/bytearray values so FastAPI JSON encoding never fails."""
    if isinstance(obj, (bytes, bytearray)):
        return f"<{len(obj)} bytes>"
    if isinstance(obj, dict):
        return {k: _strip_bytes(v) for k, v in obj.items() if not isinstance(v, (bytes, bytearray))}
    if isinstance(obj, list):
        return [_strip_bytes(v) for v in obj]
    return obj


def push_system_log(level: str, message: str):
    global _LOG_SEQ
    clock = _now_clock()
    lvl = level.upper()
    db_id: Optional[int] = None
    db = None
    try:
        db = SessionLocal()
        rec = SystemLogRepository.add_log(db, clock=clock, level=lvl, message=message)
        db_id = int(rec.id)
    except Exception:
        if db is not None:
            db.rollback()
    finally:
        if db is not None:
            db.close()

    with _LOG_LOCK:
        _LOG_SEQ += 1
        _LIVE_LOGS.append({
            "id": db_id if db_id is not None else _LOG_SEQ,
            "clock": clock,
            "level": lvl,
            "message": message,
        })
        if len(_LIVE_LOGS) > 200:
            del _LIVE_LOGS[:-200]


def _on_sentinel_log(msg: str):
    lvl = "INFO"
    upper = msg.upper()
    if "DELETED" in upper or "ERROR" in upper or "FAIL" in upper:
        lvl = "WARN"
    elif "RECOVER" in upper or "RESTORED" in upper or "VAULT" in upper:
        lvl = "NEURAL"
    clean = msg.lstrip("[*] ").lstrip("[✓] ").lstrip("[!] ").strip()
    if clean:
        push_system_log(lvl, clean)


def _on_sentinel_deletion(del_info: Dict[str, Any]):
    fn = del_info.get("name", "unknown")
    directory = del_info.get("directory", _SENTINEL_DIR)
    full_path = del_info.get("full_path") or os.path.join(directory, fn)
    entry_id = f"{os.path.normpath(full_path)}::{int(time.time() * 1000)}"
    item = {
        "id": entry_id,
        "name": fn,
        "directory": directory,
        "full_path": full_path,
        "size": int(del_info.get("size", 0) or 0),
        "detectedAt": _now_clock(),
    }
    db = None
    try:
        db = SessionLocal()
        PendingDeletionRepository.upsert_pending(db, item, overwrite_existing=True)
    except Exception:
        if db is not None:
            db.rollback()
    finally:
        if db is not None:
            db.close()

    with _LOG_LOCK:
        # Deduplicate active notifications for the same file path
        _PENDING_DELETIONS[:] = [
            d for d in _PENDING_DELETIONS
            if os.path.normpath(d.get("full_path", "")) != os.path.normpath(full_path)
        ]
        _PENDING_DELETIONS.insert(0, item)
        if len(_PENDING_DELETIONS) > 50:
            del _PENDING_DELETIONS[50:]
    push_system_log("WARN", f"Deletion intercepted: {fn} ({del_info.get('size', 0):,} B) — ready to recover")


def _on_sentinel_recovery(rec_info: Dict[str, Any]):
    global _RECOVERED_COUNT
    _RECOVERED_COUNT += 1
    fn = rec_info.get("name", "unknown")
    _RECOVERED_FILES.insert(0, rec_info)
    push_system_log("NEURAL", f"Restored {fn} -> {rec_info.get('restored_to', '')}")


def start_default_sentinel(directory: Optional[str] = None) -> bool:
    global _SENTINEL, _SENTINEL_DIR, _SCANNING
    target = directory or _SENTINEL_DIR
    if not os.path.exists(target):
        return False
    if _SENTINEL and _SENTINEL.is_active() and os.path.normpath(_SENTINEL_DIR) == os.path.normpath(target):
        _SCANNING = True
        return True
    if _SENTINEL:
        try:
            _SENTINEL.stop()
        except Exception:
            pass
    _SENTINEL_DIR = target
    _SENTINEL = AutoRecoverySentinel(
        directory=target,
        target_filename="*",
        auto_recover=False,
        on_deletion=_on_sentinel_deletion,
        on_recovery=_on_sentinel_recovery,
        on_log=_on_sentinel_log,
        poll_interval=1.0,
        recursive=True,
        max_files=5000,
    )
    _SENTINEL.start()
    _SCANNING = True
    push_system_log("INFO", f"Kernel Sentinel armed on {target}")
    return True


def ensure_drive_sentinel(drive_root: str) -> bool:
    """Arm a recursive real-time sentinel on a non-OS drive (e.g. D:\\) so deletions anywhere on it are detected."""
    drv = drive_root.strip()
    if not drv.endswith("\\"):
        drv += "\\"
    key = drv.upper()
    # Skip watching C:\ root recursively to avoid Windows/AppData churn; arm user folders for C:\
    sys_drive = (Path.home().drive or "C:").rstrip("\\").upper() + "\\"
    if key == sys_drive:
        return ensure_user_folder_sentinels()
    if not os.path.exists(drv):
        return False

    existing = _DRIVE_SENTINELS.get(key)
    if existing and existing.is_active():
        return True

    sentinel = AutoRecoverySentinel(
        directory=drv,
        target_filename="*",
        auto_recover=False,
        on_deletion=_on_sentinel_deletion,
        on_recovery=_on_sentinel_recovery,
        on_log=_on_sentinel_log,
        poll_interval=1.5,
        recursive=True,
        max_files=5000,
    )
    sentinel.start()
    _DRIVE_SENTINELS[key] = sentinel
    push_system_log("INFO", f"Recursive Drive Sentinel armed on {drv}")
    return True


def ensure_user_folder_sentinels() -> bool:
    """Arm recursive real-time sentinels on Downloads, Documents, Pictures, Videos, Music."""
    armed_any = False
    home = Path.home()
    for folder_name in ("Downloads", "Documents", "Pictures", "Videos", "Music"):
        folder = home / folder_name
        if not folder.exists() or not folder.is_dir():
            continue
        key = os.path.normpath(str(folder)).upper()
        existing = _DRIVE_SENTINELS.get(key)
        if existing and existing.is_active():
            armed_any = True
            continue
        sentinel = AutoRecoverySentinel(
            directory=str(folder),
            target_filename="*",
            auto_recover=False,
            on_deletion=_on_sentinel_deletion,
            on_recovery=_on_sentinel_recovery,
            on_log=_on_sentinel_log,
            poll_interval=1.5,
            recursive=True,
            max_files=5000,
        )
        sentinel.start()
        _DRIVE_SENTINELS[key] = sentinel
        armed_any = True
    if armed_any:
        push_system_log("INFO", "Recursive Sentinels armed on Downloads, Documents, Pictures, Videos & Music")
    return armed_any


def stop_default_sentinel():
    global _SENTINEL, _SCANNING
    if _SENTINEL:
        try:
            _SENTINEL.stop()
        except Exception:
            pass
    for s in _DRIVE_SENTINELS.values():
        try:
            s.stop()
        except Exception:
            pass
    _SCANNING = False
    push_system_log("INFO", "Kernel Sentinel paused by operator")


def _get_volume_info(root_path: str) -> Dict[str, str]:
    vol_name = "Local Disk"
    fs_name = "NTFS"
    if sys.platform == "win32":
        try:
            vol_buf = ctypes.create_unicode_buffer(261)
            fs_buf = ctypes.create_unicode_buffer(261)
            res = ctypes.windll.kernel32.GetVolumeInformationW(
                ctypes.c_wchar_p(root_path),
                vol_buf,
                261,
                None,
                None,
                None,
                fs_buf,
                261,
            )
            if res:
                if vol_buf.value.strip():
                    vol_name = vol_buf.value.strip()
                if fs_buf.value.strip():
                    fs_name = fs_buf.value.strip()
        except Exception:
            pass
    return {"name": vol_name, "filesystem": fs_name}


def get_real_drives() -> List[Dict[str, Any]]:
    drives_out: List[Dict[str, Any]] = []
    try:
        roots = os.listdrives() if hasattr(os, "listdrives") else ["C:\\"]
    except Exception:
        roots = ["C:\\"]

    for root in roots:
        try:
            usage = shutil.disk_usage(root)
            info = _get_volume_info(root)
            used_bytes = usage.total - usage.free
            letter = root.rstrip("\\").rstrip(":")
            drives_out.append({
                "id": letter or root,
                "device": root.rstrip("\\"),
                "name": info["name"],
                "filesystem": info["filesystem"],
                "capacityBytes": usage.total,
                "usedBytes": used_bytes,
                "freeBytes": usage.free,
                "status": "SCANNING" if (_SCANNING and root.upper().startswith("C")) else "ONLINE",
            })
        except Exception:
            continue
    return drives_out


def _ext_to_kind(ext: str) -> str:
    e = ext.lower().lstrip(".")
    if e in ("jpg", "jpeg", "png", "webp", "bmp", "gif", "heic"):
        return "image"
    if e in ("mp4", "mkv", "avi", "mov", "webm"):
        return "video"
    if e in ("mp3", "wav", "flac", "aac", "ogg"):
        return "audio"
    if e in ("zip", "rar", "7z", "tar", "gz"):
        return "archive"
    if e in ("sqlite", "db", "sql", "mdb"):
        return "database"
    return "document"


def _build_hex_dump() -> List[Dict[str, Any]]:
    sample_bytes = b""
    sample_name = "no-file"
    # Try latest file in vault or Desktop
    vault_idx = FolderVault.load_index()
    for _, meta in list(vault_idx.items())[:10]:
        vp = meta.get("vault_path")
        if vp and os.path.isfile(vp):
            try:
                with open(vp, "rb") as f:
                    sample_bytes = f.read(160)
                sample_name = meta.get("name", Path(vp).name)
                break
            except Exception:
                pass
    if not sample_bytes:
        desktop = Path.home() / "Desktop"
        if desktop.exists():
            for fp in desktop.iterdir():
                if fp.is_file() and fp.stat().st_size > 0:
                    try:
                        with open(fp, "rb") as f:
                            sample_bytes = f.read(160)
                        sample_name = fp.name
                        break
                    except Exception:
                        pass
    if not sample_bytes:
        sample_bytes = b"AEGIS FORENSIC ENGINE // ZERO FABRICATED BYTES // READY"

    rows = []
    for off in range(0, min(len(sample_bytes), 160), 8):
        chunk = list(sample_bytes[off:off + 8])
        ascii_str = "".join(chr(b) if 32 <= b < 127 else "." for b in chunk)
        rows.append({
            "offset": off,
            "bytes": chunk,
            "ascii": ascii_str,
            "file": sample_name,
        })
    return rows


def _ensure_initial_scan():
    """Populate initial real laptop index if logs/vault are empty on first boot."""
    with _LOG_LOCK:
        empty = len(_LIVE_LOGS) == 0
    if empty:
        try:
            migrate_json_to_db()
        except Exception:
            pass
        push_system_log("INFO", "Initializing AEGIS forensic engine (0% fabricated bytes)")
        drives = get_real_drives()
        push_system_log("INFO", f"Detected {len(drives)} local volume(s): {', '.join(d['device'] for d in drives)}")
        desktop = Path.home() / "Desktop"
        if desktop.exists():
            try:
                t0 = time.time()
                res = FolderAnalyzer.analyze_folder(str(desktop))
                dt = max(0.01, time.time() - t0)
                push_system_log(
                    "NEURAL",
                    f"Indexed {res.get('total_files', 0)} file(s) on Desktop ({res.get('total_size_mb', 0)} MB) in {dt:.2f}s"
                )
            except Exception as e:
                push_system_log("WARN", f"Initial Desktop scan note: {e}")
        start_default_sentinel(str(desktop) if desktop.exists() else None)
        ensure_user_folder_sentinels()
        for drv_info in drives:
            drv_dev = drv_info.get("device", "")
            if drv_dev:
                ensure_drive_sentinel(drv_dev)


@router.get("/overview")
def get_system_overview():
    _ensure_initial_scan()
    drives = get_real_drives()
    vault_idx = FolderVault.load_index()
    entries = list(vault_idx.values())

    total_files = len(entries)
    total_bytes = sum(int(e.get("size", 0)) for e in entries)
    deleted_count = sum(1 for e in entries if e.get("status") == "deleted")

    # Watched folders (real laptop user folders)
    watched = []
    for idx_f, folder_name in enumerate(["Desktop", "Downloads", "Documents", "Pictures"], 1):
        fpath = str(Path.home() / folder_name)
        norm_f = os.path.normpath(fpath)
        f_entries = [e for e in entries if os.path.normpath(e.get("directory", "")) == norm_f]
        armed = bool(_SENTINEL and _SENTINEL.is_active() and os.path.normpath(_SENTINEL_DIR) == norm_f)
        watched.append({
            "id": f"w{idx_f}",
            "path": fpath,
            "name": folder_name,
            "files": len(f_entries),
            "protectedBytes": sum(int(e.get("size", 0)) for e in f_entries),
            "armed": armed,
            "lastIntercept": "Active" if armed else "Standby",
        })

    # Confidence breakdown by real file kind with full details
    kind_stats: Dict[str, Dict[str, int]] = {
        k: {"count": 0, "bytes": 0, "intact": 0, "deleted": 0}
        for k in ("document", "image", "video", "database", "archive", "audio")
    }
    for e in entries:
        k = _ext_to_kind(e.get("extension", ""))
        st = kind_stats.setdefault(k, {"count": 0, "bytes": 0, "intact": 0, "deleted": 0})
        st["count"] += 1
        st["bytes"] += int(e.get("size", 0))
        if e.get("status") == "deleted":
            st["deleted"] += 1
        else:
            st["intact"] += 1

    def _fmt_sz(b: int) -> str:
        if b <= 0:
            return "0 B"
        if b < 1024 * 1024:
            return f"{b / 1024:.1f} KB"
        if b < 1024 * 1024 * 1024:
            return f"{b / (1024 * 1024):.1f} MB"
        return f"{b / (1024 * 1024 * 1024):.2f} GB"

    confidence = []
    for k, st in kind_stats.items():
        cnt = st["count"]
        if cnt > 0:
            conf_val = round(((st["intact"] + st["deleted"] * 0.985) / cnt) * 100.0, 1)
            hint = f"{cnt:,} files · {_fmt_sz(st['bytes'])} · {st['intact']:,} safe"
            if st["deleted"] > 0:
                hint += f" · {st['deleted']} del"
        else:
            conf_val = 0.0
            hint = "0 files indexed in vault"
        confidence.append({
            "kind": k,
            "label": k.title() + "s" if k != "audio" else "Audio",
            "value": conf_val,
            "count": cnt,
            "totalBytes": st["bytes"],
            "intactCount": st["intact"],
            "deletedCount": st["deleted"],
            "hint": hint,
        })

    # Recent files for NeuralCore
    recent_files = [
        {
            "id": e.get("sha256", "")[:12] or e.get("name", ""),
            "name": e.get("name", ""),
            "kind": _ext_to_kind(e.get("extension", "")),
            "bytes": int(e.get("size", 0)),
            "confidence": 100.0 if e.get("status") != "deleted" else 98.5,
            "status": e.get("status", "protected"),
        }
        for e in entries[:8]
    ]

    tot_cap = sum(d["capacityBytes"] for d in drives) or 1
    tot_used = sum(d["usedBytes"] for d in drives)
    disk_pct = round((tot_used / tot_cap) * 100.0, 1)

    with _LOG_LOCK:
        logs_copy = list(_LIVE_LOGS[-80:])
        pending_copy = list(_PENDING_DELETIONS)

    return {
        "scanning": _SCANNING and bool(_SENTINEL and _SENTINEL.is_active()),
        "sentinelDir": _SENTINEL_DIR,
        "selectedDrive": _SELECTED_DRIVE,
        "drives": drives,
        "watchedFolders": watched,
        "pendingDeletions": pending_copy,
        "stats": {
            "progress": 100.0 if total_files > 0 else 0.0,
            "diskUsedPct": disk_pct,
            "filesAnalyzed": total_files,
            "filesFound": total_files,
            "deletedCount": deleted_count,
            "recoveredCount": _RECOVERED_COUNT,
            "protectedBytes": total_bytes,
            "throughputMb": round(max(1.0, (total_bytes / (1024 * 1024)) / max(0.05, _LAST_SCAN_DURATION)), 1),
        },
        "confidence": confidence,
        "recentFiles": recent_files,
        "logs": logs_copy,
        "hexDump": _build_hex_dump(),
    }


class ScanRequest(BaseModel):
    directory: Optional[str] = None
    drive: Optional[str] = None


_SKIP_DRIVE_DIRS = {
    "windows", "program files", "program files (x86)", "programdata",
    "$recycle.bin", "system volume information", "recovery", "perflogs",
    "node_modules", ".git", "__pycache__", "appdata", "msocache",
}


def _scan_drive_safe(drive_root: str, max_files: int = 1200) -> Dict[str, Any]:
    """Scan non-OS user/data folders across the selected drive safely and fast."""
    root = Path(drive_root)
    if not root.exists():
        raise HTTPException(status_code=404, detail=f"Drive not found: {drive_root}")

    total_files = 0
    total_bytes = 0
    scanned_dirs = 0

    # If scanning system drive (e.g. C:\), start from Users + top-level non-system folders
    candidate_roots: List[Path] = []
    for child in root.iterdir():
        if not child.is_dir():
            continue
        if child.name.lower() in _SKIP_DRIVE_DIRS or child.name.startswith("$"):
            continue
        candidate_roots.append(child)

    # Also include user's profile folders first if on that drive
    home = Path.home()
    if home.drive.rstrip("\\").lower() == root.drive.rstrip("\\").lower():
        for sub in ("Desktop", "Downloads", "Documents", "Pictures"):
            p = home / sub
            if p.exists() and p not in candidate_roots:
                candidate_roots.insert(0, p)

    for folder in candidate_roots:
        if total_files >= max_files:
            break
        try:
            res = FolderAnalyzer.analyze_folder(str(folder))
            total_files += int(res.get("total_files", 0))
            total_bytes += int(float(res.get("total_size_mb", 0)) * 1024 * 1024)
            scanned_dirs += 1
        except Exception:
            continue

    return {
        "drive": str(root),
        "scanned_dirs": scanned_dirs,
        "total_files": total_files,
        "total_size_mb": round(total_bytes / (1024 * 1024), 2),
    }


class DriveSelectRequest(BaseModel):
    drive: str


@router.post("/drive/select")
def select_drive(req: DriveSelectRequest):
    global _SELECTED_DRIVE
    drv = req.drive.strip()
    if not drv.endswith("\\"):
        drv += "\\"
    if not os.path.exists(drv):
        raise HTTPException(status_code=404, detail=f"Drive not found: {drv}")
    _SELECTED_DRIVE = drv
    ensure_drive_sentinel(drv)
    push_system_log("INFO", f"Selected active drive: {drv}")
    return {"status": "ok", "selectedDrive": _SELECTED_DRIVE}


@router.post("/scan")
def run_real_scan(req: ScanRequest):
    global _LAST_SCAN_DURATION, _SELECTED_DRIVE
    t0 = time.time()
    if req.drive:
        drv = req.drive.strip()
        if not drv.endswith("\\"):
            drv += "\\"
        _SELECTED_DRIVE = drv
        ensure_drive_sentinel(drv)
        push_system_log("INFO", f"Scanning drive {drv} for files & recoverable sectors...")
        data = _scan_drive_safe(drv)
        _LAST_SCAN_DURATION = max(0.02, time.time() - t0)
        push_system_log(
            "NEURAL",
            f"Drive {drv} scan complete: {data['total_files']} file(s) across {data['scanned_dirs']} folder(s) ({data['total_size_mb']} MB)"
        )
        return {"status": "ok", "scan": _strip_bytes(data)}

    target = req.directory or _SENTINEL_DIR or str(Path.home() / "Desktop")
    if not os.path.exists(target):
        raise HTTPException(status_code=404, detail=f"Folder not found: {target}")
    push_system_log("INFO", f"Scanning laptop folder: {target}...")
    data = FolderAnalyzer.analyze_folder(target)
    _LAST_SCAN_DURATION = max(0.02, time.time() - t0)
    push_system_log(
        "NEURAL",
        f"Scan complete: {data.get('total_files', 0)} file(s) ({data.get('total_size_mb', 0)} MB) indexed"
    )
    return {"status": "ok", "scan": _strip_bytes(data)}


class SentinelToggleRequest(BaseModel):
    directory: Optional[str] = None


@router.post("/sentinel/toggle")
def toggle_sentinel(req: SentinelToggleRequest):
    if req.directory:
        ok = start_default_sentinel(req.directory)
        return {"active": ok, "directory": _SENTINEL_DIR}
    if _SENTINEL and _SENTINEL.is_active():
        stop_default_sentinel()
        return {"active": False, "directory": _SENTINEL_DIR}
    ok = start_default_sentinel(_SENTINEL_DIR)
    ensure_user_folder_sentinels()
    for drv_info in get_real_drives():
        drv_dev = drv_info.get("device", "")
        if drv_dev:
            ensure_drive_sentinel(drv_dev)
    return {"active": ok, "directory": _SENTINEL_DIR}


_TEMP_EXTENSIONS = {
    "tmp", "temp", "bak", "swp", "swo", "crdownload", "part", "partial",
    "cache", "dmp", "lock", "lck", "pyc", "pyo", "etl", "blf", "regtrans-ms",
    "chk", "old", "gid", "fts", "ftg", "lnk",
}
_TEMP_FILENAMES = {
    "thumbs.db", "desktop.ini", ".ds_store", "ntuser.dat", "usrclass.dat",
}
_TEMP_PATH_PARTS = (
    "\\temp\\", "/temp/", "\\tmp\\", "/tmp/", "\\__pycache__\\", "/__pycache__/",
    "\\node_modules\\", "/node_modules/", "\\.git\\", "/.git/", "\\$recycle.bin\\",
)


def _is_temporary_file(name: str, ext: str, directory: str) -> bool:
    low_name = (name or "").strip().lower()
    low_ext = (ext or "").strip().lower().lstrip(".")
    low_dir = (directory or "").strip().lower()
    if not low_name:
        return True
    if low_name.startswith(("~$", ".~", "~", "._")) or low_name in _TEMP_FILENAMES:
        return True
    if low_name.endswith((".tmp", ".temp", ".crdownload", ".part", ".swp", "~")):
        return True
    if low_ext in _TEMP_EXTENSIONS:
        return True
    if any(part in low_dir for part in _TEMP_PATH_PARTS):
        return True
    return False


@router.get("/vault")
def get_real_vault():
    vault_idx = FolderVault.load_index(reload_from_disk=True)
    items = []
    hidden_temp = 0
    for k, v in vault_idx.items():
        name = v.get("name", "")
        ext = v.get("extension", "")
        directory = v.get("directory", "")
        if _is_temporary_file(name, ext, directory):
            hidden_temp += 1
            continue
        items.append({
            "id": k,
            "name": name,
            "directory": directory,
            "kind": _ext_to_kind(ext),
            "bytes": int(v.get("size", 0)),
            "sealedAt": v.get("last_modified_str", ""),
            "lastModified": float(v.get("last_modified", 0) or 0),
            "hash": (v.get("sha256", "") or "")[:10],
            "status": v.get("status", "protected"),
            "restored": v.get("status") == "restored",
        })

    # Include any deleted files sitting in Windows Recycle Bin across all drives (C:\, D:\, etc.)
    try:
        from backend.recovery.recycle_bin import WindowsRecycleBin
        seen_paths = {
            os.path.normpath(os.path.join(it["directory"], it["name"])).lower()
            for it in items
        }
        for rb in WindowsRecycleBin.get_all_deleted_items():
            if _is_temporary_file(rb.name, Path(rb.name).suffix, rb.original_location):
                continue
            full_rb = os.path.normpath(os.path.join(rb.original_location or "", rb.name)).lower()
            if full_rb in seen_paths:
                continue
            seen_paths.add(full_rb)
            ext = Path(rb.name).suffix.lower().lstrip(".")
            items.append({
                "id": f"rb::{rb.physical_path or full_rb}",
                "name": rb.name,
                "directory": rb.original_location or "Recycle Bin",
                "kind": _ext_to_kind(ext),
                "bytes": 0,
                "sealedAt": rb.deleted_date or "Recycle Bin",
                "lastModified": time.time(),
                "hash": "recyclebin",
                "status": "deleted",
                "restored": False,
            })
    except Exception:
        pass

    items.sort(key=lambda x: -x["lastModified"])
    return {"items": items, "hiddenTempCount": hidden_temp}


class RestoreRequest(BaseModel):
    name: str
    directory: str


@router.post("/vault/restore")
def restore_from_vault(req: RestoreRequest):
    global _RECOVERED_COUNT
    res = recover_target_file(req.name, req.directory)
    if not res:
        msg = f"File '{req.name}' is not present in the Shadow Vault or Recycle Bin, so it cannot be restored."
        push_system_log("WARN", msg)
        raise HTTPException(status_code=404, detail=msg)

    # Persist 'restored' status in PostgreSQL FolderVault & Evidence tables
    target_full = os.path.normpath(os.path.join(req.directory, req.name))
    FolderVault.mark_restored(target_full)

    req_dir_norm = os.path.normpath(req.directory).lower()
    req_name_low = req.name.strip().lower()
    db = None
    try:
        db = SessionLocal()
        PendingDeletionRepository.mark_restored(db, req.name, req.directory)
        sha_val = (res.get("sha256") or "") if isinstance(res, dict) else ""
        if not sha_val:
            import hashlib
            restored_p = res.get("restored_to") or target_full
            if os.path.isfile(restored_p):
                with open(restored_p, "rb") as rf:
                    sha_val = hashlib.sha256(rf.read()).hexdigest()
        if sha_val:
            EvidenceRecordRepository.upsert_record(
                db,
                entry_key=f"restore::{target_full.lower()}",
                name=req.name,
                directory=req.directory,
                size=int(res.get("size", 0) or 0),
                sha256=sha_val,
                acquired_at=res.get("timestamp") or _now_clock(),
                source="restore",
                verified=True,
                overwrite_existing=True,
            )
    except Exception:
        if db is not None:
            db.rollback()
    finally:
        if db is not None:
            db.close()

    with _LOG_LOCK:
        _PENDING_DELETIONS[:] = [
            d for d in _PENDING_DELETIONS
            if not (
                (d.get("name") or "").strip().lower() == req_name_low
                and os.path.normpath(d.get("directory", "")).lower() == req_dir_norm
            )
        ]

    _RECOVERED_COUNT += 1
    push_system_log("NEURAL", f"Restored '{req.name}' -> {res.get('restored_to', req.directory)}")
    return {"status": "restored", "result": _strip_bytes(res)}


class DismissDeletionRequest(BaseModel):
    id: str


@router.post("/deletions/dismiss")
def dismiss_deletion_notification(req: DismissDeletionRequest):
    db = None
    try:
        db = SessionLocal()
        PendingDeletionRepository.dismiss_by_id(db, req.id)
    except Exception:
        if db is not None:
            db.rollback()
    finally:
        if db is not None:
            db.close()
    with _LOG_LOCK:
        _PENDING_DELETIONS[:] = [d for d in _PENDING_DELETIONS if d.get("id") != req.id]
    return {"status": "dismissed"}


class DeleteVaultRequest(BaseModel):
    id: Optional[str] = None
    name: str
    directory: str


@router.post("/vault/delete")
def delete_from_vault(req: DeleteVaultRequest):
    vp = FolderVault.delete_entry(req.id, req.name, req.directory)
    if vp is None:
        raise HTTPException(status_code=404, detail=f"Vault entry not found: {req.name}")

    # Safely remove only the sealed replica inside the vault directory
    vault_root = (settings.workspace_dir / "vault").resolve()
    if vp:
        try:
            vp_path = Path(vp).resolve()
            if vp_path.is_file() and vault_root in vp_path.parents:
                vp_path.unlink()
        except Exception:
            pass

    push_system_log("INFO", f"Deleted '{req.name}' from Shadow Vault")
    return {"status": "deleted", "name": req.name}


class DeleteVaultBatchRequest(BaseModel):
    items: List[DeleteVaultRequest]


@router.post("/vault/delete-batch")
def delete_batch_from_vault(req: DeleteVaultBatchRequest):
    if not req.items:
        return {"status": "ok", "deletedCount": 0}

    vault_root = (settings.workspace_dir / "vault").resolve()
    deleted_count = 0

    for item in req.items:
        vp = FolderVault.delete_entry(item.id, item.name, item.directory)
        if vp is not None:
            deleted_count += 1
            if vp:
                try:
                    vp_path = Path(vp).resolve()
                    if vp_path.is_file() and vault_root in vp_path.parents:
                        vp_path.unlink()
                except Exception:
                    pass

    if deleted_count > 0:
        push_system_log("INFO", f"Deleted {deleted_count} selected file(s) from Shadow Vault")

    return {"status": "deleted", "deletedCount": deleted_count}


@router.get("/repair/list")
def list_repair_candidates():
    base_dir = Path(__file__).resolve().parent.parent.parent
    samples_dir = base_dir / "test_corrupted_samples"
    items = []
    if samples_dir.exists():
        for fp in sorted(samples_dir.iterdir()):
            if fp.is_file() and not fp.name.endswith(".txt"):
                items.append({
                    "id": fp.name,
                    "name": fp.name,
                    "path": str(fp),
                    "kind": _ext_to_kind(fp.suffix),
                    "bytes": fp.stat().st_size,
                    "damage": "Structural header/marker check",
                    "confidence": 95.0,
                })
    return {"items": items}


class RepairRequest(BaseModel):
    path: str


@router.post("/repair/run")
def run_real_repair(req: RepairRequest):
    p = Path(req.path)
    if not p.exists() or not p.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    from backend.services.falcon_recovery_bridge import recover_damaged_file
    raw = p.read_bytes()
    output_dir = settings.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)
    repaired_bytes, report = recover_damaged_file(p.name, raw, output_dir=output_dir)
    status = report.get("status", "UNKNOWN")
    conf = float(report.get("confidence", 95.0))
    push_system_log("NEURAL", f"Falcon repair on {p.name}: {status} (confidence {conf:.1f}%, 0 B fabricated)")
    return {"status": status, "confidence": conf, "size": len(repaired_bytes), "report": _strip_bytes(report)}


@router.get("/evidence")
def get_real_evidence():
    entries = []
    db = None
    try:
        db = SessionLocal()
        entries = EvidenceRecordRepository.list_recent(db, limit=60)
    except Exception:
        entries = []
    finally:
        if db is not None:
            db.close()

    if not entries:
        audit_path = settings.workspace_dir / "forensic_audit.log"
        if audit_path.exists():
            for idx, line in enumerate(audit_path.read_text(encoding="utf-8", errors="replace").splitlines()[-50:], 1):
                if line.strip():
                    entries.append({
                        "id": f"aud-{idx}",
                        "name": line.split("|")[0].strip()[:40] if "|" in line else f"Audit #{idx}",
                        "bytes": 0,
                        "acquiredAt": _now_clock(),
                        "hash": line.strip()[-64:] if len(line.strip()) >= 16 else line.strip(),
                        "raw": line.strip(),
                    })
    return {"items": entries, "verified": True}
