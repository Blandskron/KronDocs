"""The E5 weights load once, in the background, before the first upload needs them."""

import logging
import time
from functools import lru_cache
from threading import Thread

from app import main
from app.infrastructure.ai import embedding_provider_local as provider


def test_concurrent_first_use_loads_weights_once(monkeypatch):
    loads = []

    @lru_cache(maxsize=1)
    def slow_load():
        loads.append(1)
        time.sleep(0.05)
        return object()

    monkeypatch.setattr(provider, "_load_model_once", slow_load)
    seen = []
    threads = [Thread(target=lambda: seen.append(provider._load_model())) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert len(loads) == 1 and len({id(model) for model in seen}) == 1


def test_warm_up_failure_is_logged_without_stopping_the_service(monkeypatch, caplog):
    def missing_weights():
        raise OSError("/opt/e5-model/model.safetensors")

    monkeypatch.setattr(provider, "warm_up", missing_weights)
    with caplog.at_level(logging.WARNING, logger="app.startup"):
        main._warm_embedding_model()
    assert "warm-up failed: OSError" in caplog.text and "safetensors" not in caplog.text
