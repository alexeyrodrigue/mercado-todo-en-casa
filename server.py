import argparse
import hmac
import json
import mimetypes
import os
import secrets
import sqlite3
import sys
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
PORT = 8080
DB_PATH = ROOT / "todo_en_casa.db"
SESSION_SECRET = os.environ.get("ADMIN_SESSION_SECRET", secrets.token_hex(32)).encode()
ADMIN_PASSWORD = os.environ.get("LOCAL_ADMIN_PASSWORD")
SESSION_TTL = 8 * 60 * 60
sessions = {}
sessions_lock = threading.Lock()

CATEGORIES = [
    "Víveres", "Granos", "Cárnicos", "Pollo", "Bebidas",
    "Aseo e higiene", "Productos para el hogar", "Confituras", "Otros",
]


def db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_database():
    connection = db()
    connection.executescript("""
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
    """)
    for position, name in enumerate(CATEGORIES, 1):
        connection.execute(
            "INSERT OR IGNORE INTO categories (name, position) VALUES (?, ?)",
            (name, position),
        )
    connection.commit()
    connection.close()


def clean_expired_sessions():
    now = time.time()
    with sessions_lock:
        for token in [token for token, expiry in sessions.items() if expiry < now]:
            sessions.pop(token, None)


def session_is_valid(headers):
    clean_expired_sessions()
    cookie = headers.get("Cookie", "")
    for item in cookie.split(";"):
        if item.strip().startswith("admin_session="):
            token = item.strip().split("=", 1)[1]
            with sessions_lock:
                return token in sessions
    return False


def create_session():
    token = secrets.token_urlsafe(32)
    with sessions_lock:
        sessions[token] = time.time() + SESSION_TTL
    return token


def validate_product(data):
    required_text = ("name", "category")
    for field in required_text:
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise ValueError(f"El campo {field} es obligatorio")
    name = data["name"].strip()
    category = data["category"].strip()
    if len(name) > 120 or len(category) > 120:
        raise ValueError("Nombre o categoría demasiado largos")
    try:
        cost_price = float(data.get("cost_price", 0))
        sale_price = float(data["sale_price"])
        stock = int(data["stock"])
    except (KeyError, TypeError, ValueError):
        raise ValueError("Precios y existencias deben ser números")
    if cost_price < 0 or sale_price <= 0 or stock < 0:
        raise ValueError("Los precios y existencias no pueden ser negativos")
    photo = data.get("photo", "")
    if photo and not (photo.startswith("https://") or photo.startswith("http://")):
        raise ValueError("La URL de la fotografía no es válida")
    return {
        "name": name,
        "description": str(data.get("description", ""))[:500],
        "category": category,
        "cost_price": cost_price,
        "sale_price": sale_price,
        "stock": stock,
        "photo": str(photo)[:2000],
        "available": 1 if int(data.get("available", 1)) else 0,
        "promotion": 1 if int(data.get("promotion", 0)) else 0,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "MercadoTodoEnCasa/1.0"

    def log_message(self, format_string, *args):
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), format_string % args))

    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_text(self, status, text):
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 1_000_000:
                raise ValueError
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError):
            raise ValueError("JSON inválido")

    def require_admin(self):
        if not session_is_valid(self.headers):
            self.send_text(HTTPStatus.UNAUTHORIZED, "Debe iniciar sesión")
            return False
        return True

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/categories":
            connection = db()
            rows = connection.execute("SELECT id, name, position FROM categories ORDER BY position, name").fetchall()
            connection.close()
            self.send_json(200, [dict(row) for row in rows])
            return
        if path == "/api/products":
            connection = db()
            rows = connection.execute(
                "SELECT id, name, description, category, sale_price, stock, photo, available, promotion, updated_at "
                "FROM products WHERE available = 1 ORDER BY updated_at DESC"
            ).fetchall()
            connection.close()
            self.send_json(200, [dict(row) for row in rows])
            return
        if path == "/api/admin/status":
            self.send_json(200, {"authenticated": True}) if session_is_valid(self.headers) else self.send_text(401, "No autenticado")
            return
        if path.startswith("/api/admin/products"):
            if not self.require_admin():
                return
            connection = db()
            rows = connection.execute("SELECT * FROM products ORDER BY updated_at DESC").fetchall()
            connection.close()
            self.send_json(200, [dict(row) for row in rows])
            return
        self.serve_static(path)

    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/admin/login":
            try:
                data = self.read_json()
            except ValueError as error:
                self.send_text(400, str(error))
                return
            if not ADMIN_PASSWORD:
                self.send_text(503, "Configure LOCAL_ADMIN_PASSWORD antes de iniciar el servidor")
                return
            if not hmac.compare_digest(str(data.get("password", "")), ADMIN_PASSWORD):
                self.send_text(401, "Contraseña incorrecta")
                return
            token = create_session()
            body = b'{"authenticated":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Set-Cookie", f"admin_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_TTL}")
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/api/admin/logout":
            if not self.require_admin():
                return
            cookie = self.headers.get("Cookie", "")
            for item in cookie.split(";"):
                if item.strip().startswith("admin_session="):
                    token = item.strip().split("=", 1)[1]
                    with sessions_lock:
                        sessions.pop(token, None)
            self.send_response(200)
            self.send_header("Set-Cookie", "admin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path == "/api/admin/products":
            if not self.require_admin():
                return
            try:
                data = validate_product(self.read_json())
            except ValueError as error:
                self.send_text(400, str(error))
                return
            connection = db()
            cursor = connection.execute(
                "INSERT INTO products (name, description, category, cost_price, sale_price, stock, photo, available, promotion) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                tuple(data[key] for key in ("name","description","category","cost_price","sale_price","stock","photo","available","promotion")),
            )
            connection.commit()
            product_id = cursor.lastrowid
            connection.close()
            self.send_json(201, {"id": product_id})
            return
        self.send_text(404, "No encontrado")

    def do_PUT(self):
        path = unquote(urlparse(self.path).path)
        if path.startswith("/api/admin/products/"):
            if not self.require_admin():
                return
            try:
                product_id = int(path.rsplit("/", 1)[1])
                data = validate_product(self.read_json())
            except (ValueError, IndexError):
                self.send_text(400, "Datos o identificador inválidos")
                return
            connection = db()
            cursor = connection.execute(
                "UPDATE products SET name=?, description=?, category=?, cost_price=?, sale_price=?, stock=?, photo=?, available=?, promotion=?, updated_at=CURRENT_TIMESTAMP "
                "WHERE id=?",
                tuple(data[key] for key in ("name","description","category","cost_price","sale_price","stock","photo","available","promotion")) + (product_id,),
            )
            connection.commit()
            changed = cursor.rowcount
            connection.close()
            self.send_json(200, {"updated": changed}) if changed else self.send_text(404, "Producto no encontrado")
            return
        self.send_text(404, "No encontrado")

    def do_DELETE(self):
        path = unquote(urlparse(self.path).path)
        if path.startswith("/api/admin/products/"):
            if not self.require_admin():
                return
            try:
                product_id = int(path.rsplit("/", 1)[1])
            except ValueError:
                self.send_text(400, "Identificador inválido")
                return
            connection = db()
            cursor = connection.execute("DELETE FROM products WHERE id=?", (product_id,))
            connection.commit()
            changed = cursor.rowcount
            connection.close()
            self.send_json(200, {"deleted": changed}) if changed else self.send_text(404, "Producto no encontrado")
            return
        self.send_text(404, "No encontrado")

    def serve_static(self, path):
        if path == "/":
            path = "/index.html"
        target = (ROOT / path.lstrip("/")).resolve()
        if ROOT not in target.parents and target != ROOT:
            self.send_text(403, "Acceso denegado")
            return
        if not target.is_file():
            self.send_text(404, "No encontrado")
            return
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    initialize_database()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Mercado Todo en Casa disponible en http://{args.host}:{args.port}")
    if not ADMIN_PASSWORD:
        print("ADVERTENCIA: configure LOCAL_ADMIN_PASSWORD antes de acceder al panel.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
