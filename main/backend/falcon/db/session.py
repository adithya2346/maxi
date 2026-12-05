"""Async database session factory and engine configuration."""

from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from backend.falcon.config import get_settings

settings = get_settings()

_async_db_url = settings.database_url
if _async_db_url.startswith("postgres://"):
    _async_db_url = _async_db_url.replace("postgres://", "postgresql+asyncpg://", 1)
elif _async_db_url.startswith("postgresql://"):
    _async_db_url = _async_db_url.replace("postgresql://", "postgresql+asyncpg://", 1)
# asyncpg does not accept libpq's sslmode/connect_timeout query params directly
if "postgresql+asyncpg://" in _async_db_url and "?" in _async_db_url:
    from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
    parts = urlsplit(_async_db_url)
    qs = [(k, v) for k, v in parse_qsl(parts.query) if k.lower() not in ("sslmode", "connect_timeout")]
    _async_db_url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(qs), parts.fragment))

engine_kwargs: dict = {"echo": settings.debug, "pool_pre_ping": True}
# SQLite uses NullPool and rejects pool_size / max_overflow.
if not _async_db_url.startswith("sqlite"):
    engine_kwargs["pool_size"] = 20
    engine_kwargs["max_overflow"] = 10

engine = create_async_engine(
    _async_db_url,
    **engine_kwargs,
)

async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency — yields an async DB session, auto-commits/rolls-back."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
