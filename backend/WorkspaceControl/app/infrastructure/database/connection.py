from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker


class Database:
    def __init__(
        self,
        url: str,
        pool_min_size: int = 1,
        pool_max_size: int = 10,
        timeout_seconds: int = 30,
    ) -> None:
        self._url = url
        self._pool_min_size = pool_min_size
        self._pool_max_size = pool_max_size
        self._timeout_seconds = timeout_seconds
        self._engine: Engine | None = None
        self._session_factory: sessionmaker[Session] | None = None

    def open(self) -> None:
        if self._engine is not None:
            return
        max_overflow = max(self._pool_max_size - self._pool_min_size, 0)
        self._engine = create_engine(
            self._url,
            pool_pre_ping=True,
            pool_size=self._pool_min_size,
            max_overflow=max_overflow,
            pool_timeout=self._timeout_seconds,
            connect_args={"connect_timeout": min(self._timeout_seconds, 30)},
        )
        self._session_factory = sessionmaker(
            bind=self._engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )

    def close(self) -> None:
        if self._engine is not None:
            self._engine.dispose()
            self._engine = None
            self._session_factory = None

    @contextmanager
    def session(self) -> Iterator[Session]:
        if self._session_factory is None:
            self.open()
        assert self._session_factory is not None
        session = self._session_factory()
        try:
            yield session
        finally:
            session.close()
