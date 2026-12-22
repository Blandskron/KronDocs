from contextlib import contextmanager
from typing import Iterator

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker


class Database:
    def __init__(self, database_url: str, *, pool_size: int, max_connections: int, timeout: int) -> None:
        if pool_size > max_connections:
            raise ValueError("DB_POOL_MIN_SIZE exceeds DB_POOL_MAX_SIZE")
        self._database_url = database_url
        self._options = dict(
            pool_size=pool_size,
            max_overflow=max_connections - pool_size,
            pool_timeout=timeout,
            hide_parameters=True,
            connect_args={"connect_timeout": timeout, "options": f"-c statement_timeout={timeout * 1000}"},
        )
        self._engine: Engine | None = None
        self._session_factory: sessionmaker[Session] | None = None

    def open(self) -> None:
        if self._engine is None:
            self._engine = create_engine(self._database_url, pool_pre_ping=True, **self._options)
            self._session_factory = sessionmaker(bind=self._engine, autoflush=False, expire_on_commit=False)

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
