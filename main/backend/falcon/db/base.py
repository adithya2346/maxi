"""SQLAlchemy declarative base and shared model utilities."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, func
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID, JSONB

# Reuse the single application-wide declarative Base so the core recovery
# models and the Falcon forensic models share one metadata and, therefore,
# one merged schema / database file.
from backend.database.database import Base


@compiles(JSONB, "sqlite")
def _compile_jsonb_for_sqlite(type_, compiler, **kw):
    """Render PostgreSQL JSONB as JSON so the default SQLite database works.

    JSONB keeps its generic JSON bind/result handling, so reads/writes are
    unaffected; only the DDL type name needs the SQLite equivalent.
    """
    return "JSON"


class TimestampMixin:
    """Adds created_at / updated_at columns to any model."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class UUIDPrimaryKeyMixin:
    """Adds a UUID primary key column."""

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
