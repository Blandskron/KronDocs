from app.main import app


OPERATIONS = [
    ("get", "/folders", 200),
    ("post", "/folders", 201),
    ("patch", "/folders/{folder_id}", 200),
    ("delete", "/folders/{folder_id}", 200),
    ("get", "/folders/{folder_id}/documents", 200),
    ("post", "/folders/{folder_id}/documents/{document_id}", 200),
    ("delete", "/folders/{folder_id}/documents/{document_id}", 200),
    ("patch", "/library/documents/{document_id}/folder", 200),
    ("get", "/library/recent", 200),
    ("get", "/library/favorites", 200),
    ("post", "/library/markers", 200),
    ("post", "/library/favorites/{document_id}", 200),
    ("delete", "/library/favorites/{document_id}", 200),
    ("get", "/documents/{document_id}/versions", 200),
    ("post", "/documents/{document_id}/versions", 201),
    ("post", "/documents/{document_id}/versions/compare", 200),
    ("get", "/tags", 200),
    ("post", "/tags", 201),
    ("delete", "/tags/{tag_id}", 200),
    ("get", "/documents/{document_id}/tags", 200),
    ("post", "/documents/{document_id}/tags", 200),
    ("delete", "/documents/{document_id}/tags/{tag_id}", 200),
]


def test_operation_contract(configured_client):
    client, _ = configured_client
    paths = app.openapi()["paths"]
    expected = {(method, "/api/v1" + path) for method, path, _ in OPERATIONS}
    expected.update({("get", "/api/v1/health"), ("get", "/api/v1/health/db")})
    assert {(method, path) for path, methods in paths.items() for method in methods} == expected
    for method, path, success in OPERATIONS:
        url = "/api/v1" + path
        operation = paths[url][method]
        assert operation["security"]
        assert {str(success), "401", "503"} <= operation["responses"].keys()
        concrete = url.replace("{folder_id}", "f").replace("{document_id}", "d").replace("{tag_id}", "t")
        assert client.request(method, concrete).status_code == 401
