#!/usr/bin/env python3
"""
Unified Application Launcher for the merged
AI Data Recovery + FalconDataRescue forensic platform.

Usage:
    python run.py              → Interactive menu
    python run.py desktop      → Launch Desktop GUI App
    python run.py cli          → Launch CLI Recovery Tool
    python run.py server       → Start merged FastAPI Web Server (API + SPA)
    python run.py falcon       → FalconDataRescue File Repair
    python run.py ntfs         → NTFS Direct Volume Scanner
    python run.py benchmark    → Run Synthetic Benchmark
    python run.py test         → Run Automated Test Suite
"""
import sys
import os
import subprocess
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
# The merged project now lives in a single directory: ./main
MAIN_DIR = BASE_DIR / "main"

# The merged backend is imported as the top-level `backend` package, so the
# project root (main/) must be importable.
if str(MAIN_DIR) not in sys.path:
    sys.path.insert(0, str(MAIN_DIR))


def print_menu():
    print("=" * 75)
    print("      AI DATA RECOVERY & EVIDENCE RECONSTRUCTION SYSTEM (MERGED)")
    print("=" * 75)
    print(" [0] Launch Desktop App (Real-Time Deleted File & Photo Monitor GUI)")
    print(" [1] AEGIS Forensic CLI Tool (Interactive Recovery)")
    print(" [2] FalconDataRescue: Reconstruct Corrupted File or Folder")
    print(" [3] FalconDataRescue: Scan NTFS Volume for Deleted Files ($MFT)")
    print(" [4] Run Benchmark on Corrupted Test Samples")
    print(" [5] Run Automated Pytest Test Suite")
    print(" [6] Start Merged FastAPI Server (http://localhost:8000)")
    print(" [7] Exit")
    print("=" * 75)


def run_falcon_repair():
    print("\n--- FalconDataRescue File & Folder Reconstruction ---")
    sample_dir = MAIN_DIR / "test_corrupted_samples"
    samples = []
    if sample_dir.exists():
        samples = [f.name for f in sample_dir.iterdir() if f.is_file() and not f.name.endswith(".txt")]
        print("Available corrupted test samples:")
        for idx, s in enumerate(samples, 1):
            print(f"  [{idx}] {s}")

    target = input("\nEnter file path or sample number: ").strip()
    if target.isdigit() and sample_dir.exists():
        idx = int(target) - 1
        if 0 <= idx < len(samples):
            target_path = str(sample_dir / samples[idx])
        else:
            print("Invalid sample number.")
            return
    else:
        target_path = target

    if not target_path or not os.path.exists(target_path):
        print(f"File not found: {target_path}")
        return

    out_dir = str(BASE_DIR / "recovered_output")
    script = str(MAIN_DIR / "recover_file.py")
    subprocess.run([sys.executable, script, target_path, out_dir])


def run_falcon_ntfs():
    print("\n--- FalconDataRescue Direct NTFS Volume Scanner ---")
    from backend.falcon.services import ntfs_deleted_recovery as ndr
    drives = ndr.list_drives()
    print("Available Drives:")
    for d in drives:
        print(f"  [{d['letter']}] {d['path']} ({d['kind']})")

    letter = input("Enter drive letter to scan (e.g. C or D): ").strip().upper()[:1]
    if not letter:
        return
    print(f"\nScanning drive {letter}: for deleted records in $MFT (may require Administrator)...")
    try:
        res = ndr.scan_drive_for_deleted(letter, max_items=50)
        items = res.get("items", [])
        print(f"Discovered {len(items)} deleted records on volume {letter}:")
        for it in items[:15]:
            print(f"  - {it['name']} ({it.get('size', 0):,} bytes) [{it.get('type', 'Unknown')}]")
        if len(items) > 15:
            print(f"  ... and {len(items) - 15} more records.")
    except Exception as e:
        print(f"Scan failed: {e}")


def launch(choice: str):
    os.chdir(MAIN_DIR)

    if choice in ("0", "desktop"):
        from desktop_app import main as app_main
        app_main()
    elif choice in ("1", "cli"):
        from recovery_tool import interactive_menu
        interactive_menu()
    elif choice in ("2", "falcon"):
        run_falcon_repair()
    elif choice in ("3", "ntfs"):
        run_falcon_ntfs()
    elif choice in ("4", "benchmark"):
        from recovery_tool import cmd_benchmark
        cmd_benchmark(None)
    elif choice in ("5", "test"):
        subprocess.run([sys.executable, "-m", "pytest", "tests/", "-v"])
    elif choice in ("6", "server"):
        print("\nStarting merged FastAPI server on http://127.0.0.1:8000 ...")
        subprocess.run([sys.executable, "-m", "backend.main"])
    else:
        print("Exiting.")


def main():
    # Direct subcommand from CLI args
    if len(sys.argv) > 1:
        launch(sys.argv[1].lower())
        return

    # Interactive menu
    os.chdir(MAIN_DIR)
    print_menu()
    choice = input("Enter choice [0-7] (default 0): ").strip() or "0"
    launch(choice)


if __name__ == "__main__":
    main()
