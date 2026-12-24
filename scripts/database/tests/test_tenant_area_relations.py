"""Migration and real workspace_control_runtime logins in a disposable DB."""

import os
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import psycopg


class AreaRelations(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.database = os.environ["PLAT_TEST_DATABASE"]
        if not cls.database.startswith("plat_relations_"):
            raise RuntimeError("Disposable database required")
        cls.options = dict(host="postgres", dbname=cls.database, connect_timeout=5)
        cls.admin = psycopg.connect(
            **cls.options,
            user="postgres",
            password=os.environ["PLAT_TEST_ADMIN_PASSWORD"],
            autocommit=True,
        )
        cls.assignment_sql = Path("/database-scripts/constraints/002_tenant_assignments.sql").read_text()
        cls.area_sql = Path("/database-scripts/constraints/003_tenant_area_relations.sql").read_text()
        cls.admin.execute(
            "GRANT SELECT,INSERT,UPDATE,DELETE ON tenants,tenant_areas,tenant_memberships,tenant_groups,tenant_group_permissions,tenant_user_groups TO workspace_control_runtime"
        )

    @classmethod
    def tearDownClass(cls):
        cls.admin.close()

    def apply(self):
        with self.admin.transaction():
            self.admin.execute(self.assignment_sql)
            self.admin.execute(self.area_sql)

    def setUp(self):
        self.admin.execute("TRUNCATE tenants,documents CASCADE")
        self.apply()
        self.admin.execute(
            "INSERT INTO tenants(tenant_id,name) VALUES('a','synthetic'),('b','synthetic')"
        )
        self.admin.execute(
            "INSERT INTO tenant_areas(area_id,tenant_id,name,parent_area_id) VALUES('root','a','root',NULL),('child','a','child','root'),('foreign','b','foreign',NULL)"
        )
        self.admin.execute(
            "INSERT INTO tenant_memberships(tenant_id,user_id,role,area_id) VALUES('a','owner','USER','root')"
        )
        self.admin.execute(
            "INSERT INTO documents(document_id,tenant_id,owner_user_id,owner_area_id,filename,storage_path,mime_type) VALUES('document','a','owner','root','synthetic.txt','synthetic','text/plain')"
        )

    def tearDown(self):
        self.admin.execute("TRUNCATE tenants,documents CASCADE")
        self.admin.execute(
            "ALTER TABLE tenant_areas DROP CONSTRAINT IF EXISTS tenant_areas_parent_tenant_fk"
        )
        self.apply()

    def runtime(self):
        c = psycopg.connect(
            **self.options,
            user="workspace_control_runtime",
            password=os.environ["PGPASSWORD"],
        )
        c.execute("SET statement_timeout='5s'")
        self.assertEqual(c.execute("SELECT current_user").fetchone()[0], "workspace_control_runtime")
        return c

    def test_rejects_foreign_parent_and_membership(self):
        for sql in (
            "UPDATE tenant_areas SET parent_area_id='foreign' WHERE area_id='child'",
            "UPDATE tenant_memberships SET area_id='foreign'",
        ):
            with (
                self.runtime() as c,
                self.assertRaises(psycopg.errors.ForeignKeyViolation),
            ):
                c.execute(sql)

    def test_document_optional_area_and_global_document(self):
        with self.admin.transaction():
            self.admin.execute(
                "INSERT INTO documents(document_id,tenant_id,filename,storage_path,mime_type) VALUES('no-area','a','x','synthetic','text/plain'),('global',NULL,'x','synthetic','text/plain')"
            )
        for tenant, area in (("b", "root"), (None, "root")):
            with self.assertRaises(psycopg.errors.ForeignKeyViolation):
                with self.admin.transaction():
                    self.admin.execute(
                        "UPDATE documents SET tenant_id=%s,owner_area_id=%s WHERE document_id='document'",
                        (tenant, area),
                    )
        self.assertEqual(
            self.admin.execute(
                "SELECT tenant_id,owner_area_id FROM documents WHERE document_id='document'"
            ).fetchone(),
            ("a", "root"),
        )

    def test_area_delete_nulls_only_optional_references(self):
        with self.runtime() as c:
            c.execute("DELETE FROM tenant_areas WHERE area_id='root'")
        self.assertEqual(
            self.admin.execute(
                "SELECT tenant_id,parent_area_id FROM tenant_areas WHERE area_id='child'"
            ).fetchone(),
            ("a", None),
        )
        self.assertEqual(
            self.admin.execute(
                "SELECT tenant_id,area_id FROM tenant_memberships"
            ).fetchone(),
            ("a", None),
        )
        self.assertEqual(
            self.admin.execute(
                "SELECT tenant_id,owner_area_id,owner_user_id,storage_path FROM documents"
            ).fetchone(),
            ("a", None, "owner", "synthetic"),
        )

    def test_tenant_delete_preserves_document_without_new_runtime_grants(self):
        with self.runtime() as c:
            self.assertFalse(
                c.execute(
                    "SELECT has_any_column_privilege(current_user,'documents','SELECT')"
                ).fetchone()[0]
            )
            c.execute("DELETE FROM tenants WHERE tenant_id='a'")
        self.assertEqual(
            self.admin.execute(
                "SELECT tenant_id,owner_area_id,owner_user_id,storage_path FROM documents"
            ).fetchone(),
            (None, None, "owner", "synthetic"),
        )

    def test_repeat_preserves_user_fields_and_generated_column_is_not_writable(self):
        before = self.admin.execute(
            "SELECT metadata,updated_at FROM documents"
        ).fetchall()
        self.apply()
        self.apply()
        self.assertEqual(
            before,
            self.admin.execute("SELECT metadata,updated_at FROM documents").fetchall(),
        )
        with self.assertRaises(psycopg.errors.GeneratedAlways):
            self.admin.execute("UPDATE documents SET owner_area_tenant_id='forged'")

    def test_legacy_rejection_and_drift_do_not_repair(self):
        with self.admin.transaction():
            self.admin.execute(
                "ALTER TABLE tenant_areas DROP CONSTRAINT tenant_areas_parent_tenant_fk"
            )
            self.admin.execute(
                "ALTER TABLE tenant_user_groups DROP CONSTRAINT tenant_assignments_group_tenant_fk, DROP CONSTRAINT tenant_assignments_membership_fk"
            )
            self.admin.execute("SET LOCAL session_replication_role=replica")
            self.admin.execute(
                "UPDATE tenant_areas SET parent_area_id='foreign' WHERE area_id='child'"
            )
            self.admin.execute("SET LOCAL session_replication_role=origin")
            with self.assertRaises(psycopg.Error) as e:
                self.apply()
            self.assertIn("preflight failed", e.exception.diag.message_primary)
            self.assertEqual(
                self.admin.execute(
                    "SELECT count(*) FROM pg_constraint WHERE conname LIKE 'tenant_assignments_%'"
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                self.admin.execute(
                    "SELECT parent_area_id FROM tenant_areas WHERE area_id='child'"
                ).fetchone()[0],
                "foreign",
            )
            self.admin.execute(
                "UPDATE tenant_areas SET parent_area_id=NULL WHERE area_id='child'"
            )
            self.admin.execute(
                "ALTER TABLE tenant_areas ADD CONSTRAINT tenant_areas_parent_tenant_fk CHECK(true)"
            )
            with self.assertRaises(psycopg.Error) as e:
                self.apply()
            self.assertIn("schema drift", e.exception.diag.message_primary)
            raise psycopg.Rollback()

    def race(self, insert_first):
        insert = "INSERT INTO tenant_areas(area_id,tenant_id,name,parent_area_id) VALUES('new','a','new','root')"
        delete = "DELETE FROM tenant_areas WHERE area_id='root'"
        with (
            self.runtime() as first,
            self.runtime() as second,
            ThreadPoolExecutor(1) as pool,
        ):
            first.execute(insert if insert_first else delete)

            def write():
                second.execute(delete if insert_first else insert)
                second.commit()

            future = pool.submit(write)
            deadline, waiting = time.monotonic() + 3, False
            while time.monotonic() < deadline and not future.done():
                waiting = self.admin.execute(
                    "SELECT wait_event_type='Lock' FROM pg_stat_activity WHERE pid=%s",
                    (second.info.backend_pid,),
                ).fetchone()[0]
                if waiting:
                    break
                time.sleep(0.02)
            try:
                self.assertTrue(waiting)
            finally:
                first.commit()
            if insert_first:
                future.result(timeout=5)
            else:
                with self.assertRaises(psycopg.errors.ForeignKeyViolation):
                    future.result(timeout=5)
                second.rollback()
        self.assertFalse(
            self.admin.execute(
                "SELECT EXISTS(SELECT 1 FROM tenant_areas WHERE parent_area_id='root')"
            ).fetchone()[0]
        )

    def test_parent_delete_before_insert(self):
        self.race(False)

    def test_parent_insert_before_delete(self):
        self.race(True)

    def test_unexpected_cascade_is_rejected_without_changing_it(self):
        for table, column, original in (
            ("documents", "owner_area_id", "documents_owner_area_id_fkey"),
            ("tenant_areas", "parent_area_id", "tenant_areas_parent_area_id_fkey"),
            ("tenant_memberships", "area_id", "tenant_memberships_area_id_fkey"),
        ):
            with self.subTest(table=table):
                self.admin.execute("BEGIN")
                try:
                    from psycopg import sql

                    self.admin.execute(
                        sql.SQL("ALTER TABLE {} DROP CONSTRAINT {}").format(
                            sql.Identifier(table), sql.Identifier(original)
                        )
                    )
                    self.admin.execute(
                        sql.SQL(
                            "ALTER TABLE {} ADD CONSTRAINT unexpected_cascade FOREIGN KEY ({}) REFERENCES tenant_areas(area_id) ON DELETE CASCADE"
                        ).format(sql.Identifier(table), sql.Identifier(column))
                    )
                    with self.assertRaises(psycopg.Error) as error:
                        self.apply()
                    self.assertIn(
                        "lifecycle foreign key", error.exception.diag.message_primary
                    )
                    self.assertEqual(
                        self.admin.execute(
                            "SELECT confdeltype FROM pg_constraint WHERE conname='unexpected_cascade'"
                        ).fetchone()[0],
                        "c",
                    )
                finally:
                    self.admin.execute("ROLLBACK")

    def test_generated_column_drift_is_not_repaired(self):
        self.admin.execute("BEGIN")
        try:
            self.admin.execute(
                "ALTER TABLE documents DROP CONSTRAINT documents_area_tenant_fk"
            )
            self.admin.execute(
                "ALTER TABLE documents ALTER COLUMN owner_area_tenant_id DROP EXPRESSION"
            )
            with self.assertRaises(psycopg.Error):
                self.apply()
            self.assertEqual(
                self.admin.execute(
                    "SELECT attgenerated FROM pg_attribute WHERE attrelid='documents'::regclass AND attname='owner_area_tenant_id'"
                ).fetchone()[0],
                "",
            )
        finally:
            self.admin.execute("ROLLBACK")


if __name__ == "__main__":
    unittest.main(verbosity=2)
