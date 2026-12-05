"""
Idempotent JSON-to-PostgreSQL Migration Utility for AEGIS Desktop Data.

Safely migrates:
  - recovery_workspace/vault/vault_index.json -> vault_entries + evidence_records
  - recovery_workspace/vault/pending_deletions.json -> pending_deletions

Preserves existing SHA-256 hashes, prevents duplicate records, never overwrites
existing database rows, and leaves original JSON files intact.
"""
import json
import os
import sys
from pathlib import Path
from typing import Dict, Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.config import settings
from backend.database.database import SessionLocal
from backend.database.models import VaultEntryRecord, PendingDeletionRecord, EvidenceRecord
from backend.database.repository import (
    VaultEntryRepository,
    PendingDeletionRepository,
    EvidenceRecordRepository,
)


def migrate_json_to_db(vault_dir: Path | None = None) -> Dict[str, int]:
    v_dir = vault_dir or (settings.workspace_dir / "vault")
    index_file = v_dir / "vault_index.json"
    pending_file = v_dir / "pending_deletions.json"

    stats = {
        "vault_inserted": 0,
        "vault_skipped": 0,
        "pending_inserted": 0,
        "pending_skipped": 0,
        "evidence_inserted": 0,
    }

    db = SessionLocal()
    try:
        # 1. Migrate vault_index.json
        if index_file.exists():
            with open(index_file, "r", encoding="utf-8") as f:
                raw_index = json.load(f)
            if isinstance(raw_index, dict):
                existing_keys = {
                    row[0] for row in db.query(VaultEntryRecord.full_path_key).all()
                }
                existing_ev_keys = {
                    row[0] for row in db.query(EvidenceRecord.entry_key).all()
                }
                for raw_key, entry in raw_index.items():
                    if not isinstance(entry, dict):
                        continue
                    full_path = os.path.normpath(
                        entry.get("full_path")
                        or os.path.join(entry.get("directory", ""), entry.get("name", ""))
                    )
                    norm_key = (raw_key or full_path).strip().lower()
                    if norm_key in existing_keys:
                        stats["vault_skipped"] += 1
                    else:
                        VaultEntryRepository.upsert(
                            db, entry, key=norm_key, overwrite_existing=False
                        )
                        existing_keys.add(norm_key)
                        stats["vault_inserted"] += 1

                    sha = (entry.get("sha256") or "").strip()
                    if sha and len(sha) >= 16 and sha != "oversized_skipped":
                        ev_key = f"vault::{norm_key}"
                        if ev_key not in existing_ev_keys:
                            EvidenceRecordRepository.upsert_record(
                                db,
                                entry_key=ev_key,
                                name=entry.get("name", ""),
                                directory=entry.get("directory", ""),
                                size=int(entry.get("size", 0) or 0),
                                sha256=sha,
                                acquired_at=entry.get("last_modified_str", "N/A"),
                                source="restore" if entry.get("status") == "restored" else "vault",
                                verified=True,
                                overwrite_existing=False,
                            )
                            existing_ev_keys.add(ev_key)
                            stats["evidence_inserted"] += 1

        # 2. Migrate pending_deletions.json
        if pending_file.exists():
            with open(pending_file, "r", encoding="utf-8") as f:
                raw_pending = json.load(f)
            if isinstance(raw_pending, list):
                existing_pend_keys = {
                    row[0] for row in db.query(PendingDeletionRecord.full_path_key).all()
                }
                for item in raw_pending:
                    if not isinstance(item, dict):
                        continue
                    full_path = os.path.normpath(
                        item.get("full_path")
                        or os.path.join(item.get("directory", ""), item.get("name", ""))
                    )
                    norm_key = full_path.lower()
                    if norm_key in existing_pend_keys:
                        stats["pending_skipped"] += 1
                    else:
                        PendingDeletionRepository.upsert_pending(
                            db, item, overwrite_existing=False
                        )
                        existing_pend_keys.add(norm_key)
                        stats["pending_inserted"] += 1

        return stats
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    result = migrate_json_to_db()
    print("[+] JSON -> PostgreSQL migration complete:", result)
