from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app.config.readiness import check_dependencies
from app.infrastructure.database.connection import Database
from app.main import create_app


def test_readiness_does_not_touch_legacy_storage(settings):
    session = Mock()
    check_dependencies(settings, session, prepare=True)
    session.scalar.assert_called_once()
    assert not settings.export_storage_base_path.exists()
    settings.export_storage_base_path.write_text("synthetic legacy obstruction")
    check_dependencies(settings, session)

def test_lifespan_failure_always_closes_and_masks(settings, monkeypatch):
    def fail(*args, **kwargs):
        raise RuntimeError("synthetic-private-detail")
    monkeypatch.setattr("app.main.check_dependencies", fail)
    app = create_app(settings)
    with pytest.raises(RuntimeError, match="^Export dependencies are unavailable.$"):
        with TestClient(app):
            pass
    assert app.state.database._engine is None
    assert app.state.database._session_factory is None


def test_shutdown_after_body_failure_closes(settings, monkeypatch):
    monkeypatch.setattr("app.main.check_dependencies", lambda *args, **kwargs: None)
    app = create_app(settings)
    with pytest.raises(RuntimeError, match="synthetic body"):
        with TestClient(app):
            raise RuntimeError("synthetic body")
    assert app.state.database._engine is None


def test_database_pool_configuration_without_open_connection(settings):
    database = Database(settings.database_url, 2, 4, 7)
    database.open()
    try:
        assert database._engine.pool.size() == 2
        assert database._engine.pool._max_overflow == 2
        assert database._engine.pool.timeout() == 7
        assert database._engine.hide_parameters is True
    finally:
        database.close()
