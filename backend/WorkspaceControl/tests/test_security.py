from app.config.security import _BoundedIntrospectionCache, _audience_matches


def test_bounded_introspection_cache_hashes_tokens_and_evicts() -> None:
    cache = _BoundedIntrospectionCache(ttl_seconds=30, max_entries=16)
    cache.put("raw-secret-token", {"active": True, "sub": "user-1"})
    assert "raw-secret-token" not in cache._store
    assert cache.get("raw-secret-token") == {"active": True, "sub": "user-1"}

    for idx in range(20):
        cache.put(f"tok-{idx}", {"active": True, "sub": f"u-{idx}"})
    assert len(cache._store) <= 16


def test_audience_matching_supports_string_and_list() -> None:
    assert _audience_matches("http://localhost:3000", "http://localhost:3000") is True
    assert _audience_matches(["http://localhost:3000", "other"], "http://localhost:3000") is True
    assert _audience_matches(["other"], "http://localhost:3000") is False
    assert _audience_matches(None, "http://localhost:3000") is False
