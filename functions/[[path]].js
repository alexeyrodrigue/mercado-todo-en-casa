const SESSION_COOKIE = "admin_session";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function text(message, status = 400) {
  return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

function readCookie(request, name) {
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.split(";").map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

async function hmacToken(secret, password) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(password));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function authenticated(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !env.ADMIN_SESSION_SECRET) return false;
  const [signature, expiry] = token.split(".");
  if (!signature || !expiry || Number(expiry) <= Date.now()) return false;
  const expected = await hmacToken(env.ADMIN_SESSION_SECRET, expiry);
  return signature === expected;
}

function validateProduct(data) {
  if (!data || typeof data.name !== "string" || !data.name.trim()) throw new Error("El nombre es obligatorio");
  if (!data.category || typeof data.category !== "string") throw new Error("La categoría es obligatoria");
  const cost = Number(data.cost_price || 0);
  const sale = Number(data.sale_price);
  const stock = Number(data.stock);
  if (!Number.isFinite(cost) || cost < 0) throw new Error("El precio de compra no es válido");
  if (!Number.isFinite(sale) || sale <= 0) throw new Error("El precio de venta no es válido");
  if (!Number.isInteger(stock) || stock < 0) throw new Error("Las existencias no son válidas");
  if (data.photo && !/^https?:\/\//i.test(data.photo)) throw new Error("La URL de la fotografía no es válida");
  return {
    name: data.name.trim().slice(0, 120),
    description: String(data.description || "").slice(0, 500),
    category: data.category.trim().slice(0, 120),
    cost_price: cost,
    sale_price: sale,
    stock,
    photo: String(data.photo || "").slice(0, 2000),
    available: data.available ? 1 : 0,
    promotion: data.promotion ? 1 : 0,
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/categories" && method === "GET") {
    const result = await env.DB.prepare("SELECT id, name, position FROM categories ORDER BY position, name").all();
    return json(result.results);
  }

  if (path === "/api/products" && method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id, name, description, category, sale_price, stock, photo, available, promotion, updated_at FROM products WHERE available = 1 ORDER BY updated_at DESC"
    ).all();
    return json(result.results);
  }

  if (path === "/api/admin/status" && method === "GET") {
    return await authenticated(request, env) ? json({ authenticated: true }) : text("No autenticado", 401);
  }

  if (path === "/api/admin/login" && method === "POST") {
    if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) return text("Configure los secretos de administración", 503);
    let body;
    try { body = await request.json(); } catch (_) { return text("JSON inválido"); }
    if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD) return text("Contraseña incorrecta", 401);
    const expiry = String(Date.now() + 8 * 60 * 60 * 1000);
    const signature = await hmacToken(env.ADMIN_SESSION_SECRET, expiry);
    return json({ authenticated: true }, 200, {
      "set-cookie": `${SESSION_COOKIE}=${encodeURIComponent(`${signature}.${expiry}`)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`,
    });
  }

  if (path === "/api/admin/logout" && method === "POST") {
    if (!await authenticated(request, env)) return text("Debe iniciar sesión", 401);
    return json({ authenticated: false }, 200, {
      "set-cookie": `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`,
    });
  }

  if (!await authenticated(request, env)) return text("Debe iniciar sesión", 401);

  if (path === "/api/admin/products" && method === "GET") {
    const result = await env.DB.prepare("SELECT * FROM products ORDER BY updated_at DESC").all();
    return json(result.results);
  }

  if (path === "/api/admin/products" && method === "POST") {
    try {
      const product = validateProduct(await request.json());
      const result = await env.DB.prepare(
        "INSERT INTO products (name, description, category, cost_price, sale_price, stock, photo, available, promotion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(product.name, product.description, product.category, product.cost_price, product.sale_price, product.stock, product.photo, product.available, product.promotion).run();
      return json({ id: result.meta.last_row_id }, 201);
    } catch (error) { return text(error.message || "Datos inválidos"); }
  }

  const match = path.match(/^\/api\/admin\/products\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);
    if (method === "PUT") {
      try {
        const product = validateProduct(await request.json());
        const result = await env.DB.prepare(
          "UPDATE products SET name=?, description=?, category=?, cost_price=?, sale_price=?, stock=?, photo=?, available=?, promotion=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        ).bind(product.name, product.description, product.category, product.cost_price, product.sale_price, product.stock, product.photo, product.available, product.promotion, id).run();
        return result.meta.changes ? json({ updated: 1 }) : text("Producto no encontrado", 404);
      } catch (error) { return text(error.message || "Datos inválidos"); }
    }
    if (method === "DELETE") {
      const result = await env.DB.prepare("DELETE FROM products WHERE id=?").bind(id).run();
      return result.meta.changes ? json({ deleted: 1 }) : text("Producto no encontrado", 404);
    }
  }

  return text("No encontrado", 404);
}
