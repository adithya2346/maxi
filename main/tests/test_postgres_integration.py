"""
Comprehensive PostgreSQL Integration Tests for AEGIS Desktop & Forensic System.
Covers connectivity, CRUD repositories, idempotent JSON migration, Vault/PendingDeletion/
Evidence/SystemLog persistence, FastAPI endpoints, and desktop startup compatibility.
"""
import json
import os
import sys
import tempfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.config import settings
from backend.database.database import SessionLocal, check_db_connection, engine
from backend.database.models import (
    VaultEntryRecord,
    PendingDeletionRecord,
    SystemLogRecord,
    EvidenceRecord,
)
from backend.database.repository import (
    VaultEntryRepository,
    PendingDeletionRepository,
    SystemLogRepository,
    EvidenceRecordRepository,
)
from backend.database.migrate_json import migrate_json_to_db
from backend.recovery.folder_sentinel import FolderVault
from backend.main import app


def test_postgres_connectivity():
    status = check_db_connection()
    assert status["connected"] is True
    assert status["dialect"] == "postgresql"


def test_vault_repository_crud_and_dedup():
    db = SessionLocal()
    unique_tag = uuid.uuid4().hex[:8]
    test_dir = f"C:\\__test_pg_{unique_tag}"
    test_name = f"sample_{unique_tag}.txt"
    full_path = os.path.join(test_dir, test_name)
    try:
        rec = VaultEntryRepository.upsert(
            db,
            {
                "name": test_name,
                "directory": test_dir,
                "full_path": full_path,
                "size": 128,
                "sha256": "a" * 64,
                "extension": "txt",
                "last_modified": 1700000000.0,
                "last_modified_str": "2026-12-05 12:00:00",
                "vault_path": "",
                "status": "protected",
            },
        )
        assert rec.sha256 == "a" * 64

        # Duplicate upsert with overwrite_existing=False must preserve existing row
        rec2 = VaultEntryRepository.upsert(
            db,
            {
                "name": test_name,
                "directory": test_dir,
                "full_path": full_path,
                "size": 999,
                "sha256": "b" * 64,
                "status": "deleted",
            },
            overwrite_existing=False,
        )
        assert rec2.id == rec.id
        assert rec2.size == 128
        assert rec2.sha256 == "a" * 64

        # Mark deleted & restored
        assert VaultEntryRepository.mark_status(db, full_path, "deleted") is True
        assert VaultEntryRepository.mark_status(db, full_path, "restored") is True

        # Delete entry
        v_path = VaultEntryRepository.delete_entry(db, None, test_name, test_dir)
        assert v_path is not None
    finally:
        db.close()


def test_pending_deletion_and_logs_and_evidence_crud():
    db = SessionLocal()
    tag = uuid.uuid4().hex[:8]
    test_dir = f"D:\\__test_pg_{tag}"
    test_name = f"doc_{tag}.pdf"
    full_path = os.path.join(test_dir, test_name)
    entry_id = f"{full_path}::123456"
    try:
        p = PendingDeletionRepository.upsert_pending(
            db,
            {
                "id": entry_id,
                "name": test_name,
                "directory": test_dir,
                "full_path": full_path,
                "size": 2048,
                "detectedAt": "12:00:00",
            },
        )
        assert p.status == "pending"
        pending_list = PendingDeletionRepository.list_pending(db, limit=50)
        assert any(item["id"] == entry_id for item in pending_list)

        # Mark restored removes from pending list
        updated = PendingDeletionRepository.mark_restored(db, test_name, test_dir)
        assert updated == 1
        pending_after = PendingDeletionRepository.list_pending(db, limit=50)
        assert not any(item["id"] == entry_id for item in pending_after)

        # SystemLog persistence
        log_rec = SystemLogRepository.add_log(db, "12:00:01", "INFO", f"PG log test {tag}")
        logs = SystemLogRepository.list_recent(db, limit=20)
        assert any(l["id"] == int(log_rec.id) for l in logs)

        # Evidence persistence
        ev = EvidenceRecordRepository.upsert_record(
            db,
            entry_key=f"test::{tag}",
            name=test_name,
            directory=test_dir,
            size=2048,
            sha256="c" * 64,
            acquired_at="12:00:02",
            source="restore",
            verified=True,
        )
        assert ev.sha256 == "c" * 64
        ev_list = EvidenceRecordRepository.list_recent(db, limit=50)
        assert any(e["hash"] == "c" * 64 and e["name"] == test_name for e in ev_list)
    finally:
        # Clean up test records
        db.query(PendingDeletionRecord).filter(PendingDeletionRecord.entry_id == entry_id).delete()
        db.query(SystemLogRecord).filter(SystemLogRecord.message == f"PG log test {tag}").delete()
        db.query(EvidenceRecord).filter(EvidenceRecord.entry_key == f"test::{tag}").delete()
        db.commit()
        db.close()


def test_idempotent_json_migration_preserves_files():
    tag = uuid.uuid4().hex[:8]
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        idx_file = tmp_path / "vault_index.json"
        pend_file = tmp_path / "pending_deletions.json"

        sample_path = f"C:\\__mig_{tag}\\file.txt"
        idx_file.write_text(
            json.dumps(
                {
                    sample_path.lower(): {
                        "name": "file.txt",
                        "directory": f"C:\\__mig_{tag}",
                        "full_path": sample_path,
                        "size": 42,
                        "sha256": "d" * 64,
                        "extension": "txt",
                        "last_modified": 1700000100.0,
                        "last_modified_str": "2026-12-05 12:01:00",
                        "vault_path": "",
                        "status": "protected",
                    }
                }
            ),
            encoding="utf-8",
        )
        pend_file.write_text(
            json.dumps(
                [
                    {
                        "id": f"{sample_path}::999",
                        "name": "file.txt",
                        "directory": f"C:\\__mig_{tag}",
                        "full_path": sample_path,
                        "size": 42,
                        "detectedAt": "12:01:00",
                    }
                ]
            ),
            encoding="utf-8",
        )

        res1 = migrate_json_to_db(vault_dir=tmp_path)
        assert res1["vault_inserted"] == 1
        assert res1["pending_inserted"] == 1
        assert res1["evidence_inserted"] == 1

        # Second run must be idempotent (0 inserts, 1 skipped)
        res2 = migrate_json_to_db(vault_dir=tmp_path)
        assert res2["vault_inserted"] == 0
        assert res2["vault_skipped"] == 1
        assert res2["pending_inserted"] == 0
        assert res2["pending_skipped"] == 1

        # Original JSON files must remain intact
        assert idx_file.exists()
        assert pend_file.exists()

        # Cleanup
        db = SessionLocal()
        try:
            db.query(VaultEntryRecord).filter(VaultEntryRecord.full_path_key == sample_path.lower()).delete()
            db.query(PendingDeletionRecord).filter(PendingDeletionRecord.full_path_key == sample_path.lower()).delete()
            db.query(EvidenceRecord).filter(EvidenceRecord.entry_key == f"vault::{sample_path.lower()}").delete()
            db.commit()
        finally:
            db.close()


def test_fastapi_system_endpoints_and_folder_vault():
    client = TestClient(app)

    ov = client.get("/api/system/overview")
    assert ov.status_code == 200
    data = ov.json()
    assert "drives" in data
    assert "pendingDeletions" in data
    assert "stats" in data

    vlt = client.get("/api/system/vault")
    assert vlt.status_code == 200
    assert "items" in vlt.json()

    ev = client.get("/api/system/evidence")
    assert ev.status_code == 200
    assert ev.json()["verified"] is True

    # Test desktop_app importability
    import desktop_app  # noqa: F401
