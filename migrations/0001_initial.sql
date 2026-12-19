CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  cost_price REAL NOT NULL DEFAULT 0,
  sale_price REAL NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  photo TEXT NOT NULL DEFAULT '',
  available INTEGER NOT NULL DEFAULT 1,
  promotion INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_available ON products(available);

INSERT OR IGNORE INTO categories (id, name, position) VALUES
  (1, 'Víveres', 1),
  (2, 'Granos', 2),
  (3, 'Cárnicos', 3),
  (4, 'Pollo', 4),
  (5, 'Bebidas', 5),
  (6, 'Aseo e higiene', 6),
  (7, 'Productos para el hogar', 7),
  (8, 'Confituras', 8),
  (9, 'Otros', 9);
