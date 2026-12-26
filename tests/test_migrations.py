import sqlite3
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def run_script(connection, path):
    connection.executescript(path.read_text(encoding="utf-8"))


class MigrationTests(unittest.TestCase):
    def test_fresh_database_uses_schema_then_store_migration(self):
        with sqlite3.connect(":memory:") as database:
            run_script(database, ROOT / "schema.sql")
            run_script(database, ROOT / "migrations/0002_store.sql")

            columns = {
                row[1] for row in database.execute("PRAGMA table_info(settings)")
            }
            self.assertEqual(columns, {"setting_key", "setting_value"})
            self.assertEqual(
                database.execute(
                    "SELECT setting_value FROM settings WHERE setting_key='phone'"
                ).fetchone()[0],
                "061-XXXXXXXX",
            )
            tables = {
                row[0]
                for row in database.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                )
            }
            self.assertIn("admin_rate_limits", tables)
            self.assertIn("orders", tables)
            self.assertNotIn("settings_legacy_0003", tables)

    def test_legacy_database_preserves_data_through_alignment_migration(self):
        with sqlite3.connect(":memory:") as database:
            run_script(database, ROOT / "tests/fixtures/legacy_schema.sql")
            run_script(database, ROOT / "migrations/0002_store.sql")
            run_script(database, ROOT / "migrations/0003_worker_schema_alignment.sql")

            self.assertEqual(
                database.execute(
                    "SELECT setting_value FROM settings WHERE setting_key='phone'"
                ).fetchone()[0],
                "061-12345678",
            )
            self.assertEqual(
                database.execute(
                    "SELECT image_url, sort_order FROM services WHERE title='خدمت قدیمی'"
                ).fetchone(),
                ("/media/legacy-image", 8),
            )
            self.assertEqual(
                database.execute(
                    "SELECT token_hash, expires_at FROM admin_sessions"
                ).fetchone(),
                ("legacy-session-hash", 2000000000000),
            )
            self.assertEqual(
                database.execute(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='admin_rate_limits'"
                ).fetchone()[0],
                1,
            )


if __name__ == "__main__":
    unittest.main()
