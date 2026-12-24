"""Every service resolves people through the same client: its copies and their tests must not drift."""

from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2] / "backend"
SHARED = ("app/config/identity.py", "tests/identity_support.py", "tests/test_current_identity.py")
SERVICES = (
    "AgentOrchestrator", "Conversation", "DocsAccess", "DocsExport", "DocsLibrary", "DocsSearch",
    "DocsTransfer", "GoogleDriveImport", "KnowledgeStudio", "Profile", "RagDocsChat", "RagDocsEmbedding",
)


def main() -> int:
    problems = []
    for name in SHARED:
        copies = {}
        for service in SERVICES:
            path = BACKEND / service / name
            if path.is_file():
                copies.setdefault(path.read_bytes().replace(b"\r\n", b"\n"), []).append(service)
            else:
                problems.append(f"{service}: missing {name}")
        if len(copies) > 1:
            groups = sorted(copies.values(), key=len, reverse=True)
            problems.append(f"{name} differs in: {', '.join(sum(groups[1:], []))}")
    for path in BACKEND.glob("*/app/config/identity.py"):
        if path.parts[-4] not in SERVICES:
            problems.append(f"{path.parts[-4]} uses the identity client but is not in the list")
    for problem in problems:
        print(problem)
    if not problems:
        print(f"Identity client identical in {len(SERVICES)} services.")
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
