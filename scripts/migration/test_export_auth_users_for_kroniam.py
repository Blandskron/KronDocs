"""Unit tests for KIAM-F4-T01 preflight and reconciliation logic."""

from __future__ import annotations

import importlib.util
from pathlib import Path
import sys
import unittest

MODULE_PATH = Path(__file__).resolve().parent / "export_auth_users_for_kroniam.py"
SPEC = importlib.util.spec_from_file_location("export_auth_users_for_kroniam", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
mod = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = mod
SPEC.loader.exec_module(mod)


class MigrationToolTests(unittest.TestCase):
    def test_preflight_passes_for_clean_dataset_and_never_emits_passwords(self) -> None:
        users = [
            mod.LegacyUserRow("1", "admin", "Admin@Example.Test", "Admin User", True, True),
            mod.LegacyUserRow("2", "alice", "alice@example.test", "Alice", False, False),
        ]
        report = mod.evaluate_preflight(
            users,
            principal_ids={"1", "2"},
            orphan_membership_user_ids=[],
            tenants=[{"tenant_id": "t1", "name": "Acme", "external_org_id": "org-1"}],
        )
        self.assertTrue(report.ready)
        self.assertEqual(len(report.exportable_users), 2)
        self.assertEqual(report.exportable_users[0]["email"], "admin@example.test")
        self.assertEqual(report.exportable_users[1]["status"], "suspended")
        self.assertNotIn("password", str(report.to_dict()).lower())

    def test_preflight_blocks_duplicate_and_missing_emails_and_orphans(self) -> None:
        users = [
            mod.LegacyUserRow("1", "u1", "dup@example.test", "U1", True, False),
            mod.LegacyUserRow("2", "u2", "DUP@example.test", "U2", True, False),
            mod.LegacyUserRow("3", "u3", "", "U3", True, False),
        ]
        report = mod.evaluate_preflight(
            users,
            principal_ids={"1"},
            orphan_membership_user_ids=["999"],
            tenants=[{"tenant_id": "t1", "name": "Acme", "external_org_id": None}],
        )
        self.assertFalse(report.ready)
        codes = {i.code for i in report.issues}
        self.assertIn("DUPLICATE_EMAIL", codes)
        self.assertIn("MISSING_OR_INVALID_EMAIL", codes)
        self.assertIn("ORPHAN_TENANT_MEMBERSHIP", codes)
        self.assertIn("UNMAPPED_TENANT_ORG", codes)

    def test_reconciliation_validation_rejects_duplicate_external_sub(self) -> None:
        with self.assertRaises(ValueError):
            mod.validate_reconciliation_payload(
                {
                    "external_issuer": "http://localhost:8085",
                    "principals": [
                        {"principal_id": "1", "external_sub": "sub-dup"},
                        {"principal_id": "2", "external_sub": "sub-dup"},
                    ],
                    "tenants": [],
                }
            )

        issuer, principals, tenants = mod.validate_reconciliation_payload(
            {
                "external_issuer": "http://localhost:8085/",
                "principals": [{"principal_id": "1", "external_sub": "sub-1"}],
                "tenants": [{"tenant_id": "t1", "external_org_id": "org-1"}],
            }
        )
        self.assertEqual(issuer, "http://localhost:8085")
        self.assertEqual(len(principals), 1)
        self.assertEqual(len(tenants), 1)


    def test_import_contract_and_mapping(self):
        org, user, disabled = mod.import_records(
            [("1", "Example")],
            [("1", "a@example.test", "A", True, "google-1", ["1"]),
             ("2", "b@example.test", "B", False, None, ["1"])],
        )
        self.assertEqual(org["type"], "organization")
        self.assertEqual(set(user), {"type", "id", "email", "name", "organizations", "status", "identities"})
        self.assertEqual(user["identities"][0]["sub"], "google-1")
        self.assertEqual(user["status"], "invited")
        self.assertEqual(disabled["status"], "suspended")
        mapping = mod.mapping_from_results([
            '{"kind":"organization","id":"1","kroniam_id":"org"}',
            '{"kind":"person","id":"1","kroniam_id":"user"}',
        ], "https://iam.example.test")
        self.assertEqual(mapping["principals"][0]["external_sub"], "user")
        self.assertEqual(mapping["tenants"][0]["external_org_id"], "org")
        with self.assertRaises(ValueError):
            list(mod.import_records([], [("1", "a@example.test", "A", True, None, [])]))


if __name__ == "__main__":
    unittest.main()
