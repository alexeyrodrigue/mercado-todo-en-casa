import sqlite3
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class ProjectTests(unittest.TestCase):
    def test_required_files_exist(self):
        for name in ("index.html", "styles.css", "app.js", "admin.html", "admin.js", "server.py", "migrations/0001_initial.sql"):
            self.assertTrue((ROOT / name).is_file(), name)

    def test_migration_creates_categories_and_products(self):
        with tempfile.TemporaryDirectory() as directory:
            connection = sqlite3.connect(Path(directory) / "test.db")
            connection.executescript((ROOT / "migrations/0001_initial.sql").read_text(encoding="utf-8"))
            categories = connection.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
            products = connection.execute("SELECT COUNT(*) FROM products").fetchone()[0]
            self.assertEqual(categories, 9)
            self.assertEqual(products, 0)
            connection.close()

    def test_store_has_no_example_products(self):
        migration = (ROOT / "migrations/0001_initial.sql").read_text(encoding="utf-8").lower()
        self.assertNotIn("insert into products", migration)


if __name__ == "__main__":
    unittest.main()
