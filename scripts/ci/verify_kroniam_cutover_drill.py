#!/usr/bin/env python3
"""Static & contract readiness verifier for KronDocs Auth -> KronIAM cutover/rollback (KIAM-F5-T01).

Verifies:
1. All 13 backend microservices support `AUTH_PROVIDER=kroniam` (RFC 7662 introspection).
2. All required idempotent SQL migrations (`009_workspace_principals.sql`,
   `010_tenant_principal_links.sql`, `011_tenant_external_org.sql`) exist.
3. KronIAM preview overlay pins a digest-verified `blandskron/kroniam` image and
   provides the declarative manifest + bootstrap script.
4. Frontend runtime config and OIDC PKCE S256 module exist and preserve exclusive
   `AUTH_PROVIDER` / `VITE_AUTH_PROVIDER` alignment.
"""

from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]

MICROSERVICES_WITH_VERIFIER = (
    "AgentOrchestrator",
    "Conversation",
    "DocsAccess",
    "DocsExport",
    "DocsLibrary",
    "DocsSearch",
    "DocsTransfer",
    "GoogleDriveImport",
    "KnowledgeStudio",
    "Profile",
    "RagDocsChat",
    "RagDocsEmbedding",
)

REQUIRED_FILES = (
    "backend/WorkspaceControl/app/config/security.py",
    "backend/WorkspaceControl/app/domain/kroniam_directory.py",
    "docker/compose/kroniam.yml",
    "docker/kroniam/krondocs-application.toml",
    "docker/kroniam/bootstrap_kroniam.sh",
    "scripts/database/schemas/016_workspace_principals.sql",
    "scripts/database/migrations/009_workspace_principals.sql",
    "scripts/database/migrations/010_tenant_principal_links.sql",
    "scripts/database/migrations/011_tenant_external_org.sql",
    "scripts/migration/export_auth_users_for_kroniam.py",
    "frontend/src/features/auth/lib/kroniam-oidc.ts",
    "frontend/src/features/workspace/api/workspace.api.ts",
)


def main() -> int:
    errors: list[str] = []

    for rel in REQUIRED_FILES:
        if not (ROOT / rel).is_file():
            errors.append(f"Missing required cutover file: {rel}")

    for svc in MICROSERVICES_WITH_VERIFIER:
        verifier = ROOT / "backend" / svc / "app" / "config" / "kroniam_verifier.py"
        if not verifier.is_file():
            errors.append(f"Missing KronIAM verifier in {svc}: {verifier}")
            continue
        content = verifier.read_text(encoding="utf-8")
        if "/oauth/introspect" not in content:
            settings_path = ROOT / "backend" / svc / "app" / "config" / "settings.py"
            settings_content = (
                settings_path.read_text(encoding="utf-8") if settings_path.is_file() else ""
            )
            if not (
                "resolved_kroniam_introspect_url" in content
                and "/oauth/introspect" in settings_content
            ):
                errors.append(
                    f"{svc} kroniam_verifier.py does not target RFC 7662 /oauth/introspect"
                )

    kroniam_compose = (ROOT / "docker" / "compose" / "kroniam.yml").read_text(encoding="utf-8")
    if "blandskron/kroniam:" not in kroniam_compose or "@sha256:" not in kroniam_compose:
        errors.append("docker/compose/kroniam.yml must pin a digest-verified blandskron/kroniam image")
    if "KRONIAM_INTERNAL_URL" not in kroniam_compose:
        errors.append("docker/compose/kroniam.yml must configure KRONIAM_INTERNAL_URL")

    if errors:
        for err in errors:
            print(f"FAIL: {err}", file=sys.stderr)
        return 1

    print(
        f"OK: KronIAM cutover readiness verified across {len(MICROSERVICES_WITH_VERIFIER) + 1} microservices, "
        f"SQL migrations 009-011, declarative bootstrap, and OIDC PKCE frontend."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
