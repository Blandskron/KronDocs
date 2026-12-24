import time

from app.config.security import _BoundedIntrospectionCache, _audience_matches

EXP = time.time() + 86400


def test_bounded_introspection_cache_hashes_tokens_and_evicts() -> None:
    cache = _BoundedIntrospectionCache(max_entries=16)
    cache.put("raw-secret-token", {"exp": EXP, "sub": "user-1"}, 30)
    assert "raw-secret-token" not in cache._store
    assert cache.get("raw-secret-token") == {"exp": EXP, "sub": "user-1"}

    for idx in range(20):
        cache.put(f"tok-{idx}", {"exp": EXP, "sub": f"u-{idx}"}, 30)
    assert len(cache._store) <= 16


def test_cache_never_outlives_the_token_or_a_zero_ttl() -> None:
    cache = _BoundedIntrospectionCache()
    cache.put("expired", {"exp": time.time() - 1}, 30)
    cache.put("uncached", {"exp": EXP}, 0)
    assert cache.get("expired") is None and cache.get("uncached") is None


def test_audience_matching_supports_string_and_list() -> None:
    assert _audience_matches("http://localhost:3000", "http://localhost:3000") is True
    assert _audience_matches(["http://localhost:3000", "other"], "http://localhost:3000") is True
    assert _audience_matches(["other"], "http://localhost:3000") is False
    assert _audience_matches(None, "http://localhost:3000") is False
