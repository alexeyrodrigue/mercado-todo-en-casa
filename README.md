# Mercado Todo en Casa

Tienda web familiar para productos, pedidos por WhatsApp e inventario administrativo.

## Modalidad local (Windows 11)

Requisitos: Python 3.12 y, opcionalmente, Python Launcher's `py`.

1. Abra una terminal en esta carpeta.
2. Configure la contraseña administrativa solo en la terminal:

```bat
set LOCAL_ADMIN_PASSWORD=una-contrasena-sola-en-su-pc
python server.py --host 0.0.0.0 --port 8080
```

También puede ejecutar `iniciar.bat`. La aplicación crea `todo_en_casa.db` automáticamente.

- Tienda: `http://127.0.0.1:8080`
- Administración: `http://127.0.0.1:8080/admin.html`
- Red local: `http://192.168.137.1:8080`

Use `detener.bat` o cierre la ventana del servidor.

## Datos locales

El servidor usa SQLite y conserva productos, categorías, existencias, precios y fotografías en `todo_en_casa.db`. Este archivo no se sincroniza automáticamente con Cloudflare.

## Publicación en Cloudflare Pages

Requisitos: cuenta Cloudflare y Wrangler instalado.

```bash
npm install -g wrangler
npx wrangler login
npx wrangler d1 create mercado-todo-en-casa
npx wrangler d1 migrations apply mercado-todo-en-casa
npx wrangler pages deploy . --project-name mercado-todo-en-casa
```

Actualice `database_id` en `wrangler.toml` con el identificador devuelto por `d1 create`.

Configure desde el panel de Cloudflare Pages:

- `ADMIN_PASSWORD`: contraseña administrativa.
- `ADMIN_SESSION_SECRET`: cadena aleatoria larga para firmar sesiones.

Ejemplo para generar una cadena:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Cloudflare Pages Free permite publicar el sitio y ejecutar Pages Functions. Cloudflare D1 tiene cuotas gratuitas sujetas a cambios; consulte el plan actual antes de usarlo en producción. Los límites se pueden consultar en la página de Cloudflare D1. No hay garantía de sincronización ni respaldo automático con la modalidad local.

## Fotografías

La primera versión acepta URL HTTPS de una fotografía. No se incluyen imágenes inventadas ni se inventaron productos. Para almacenamiento propio gratuito se puede revisar Cloudflare R2, teniendo en cuenta que las cuotas y límites pueden cambiar.

## Seguridad

- La contraseña se lee de variables de entorno y nunca se almacena en el código.
- Las operaciones administrativas exigen sesión autenticada.
- Las sesiones son temporales, HttpOnly y SameSite=Strict.
- Los precios de compra se guardan en el servidor y no aparecen en la API pública.

## Contacto

- WhatsApp administrativo: `+5358314413`
- Grupo de clientes: https://chat.whatsapp.com/BjTartyL8ICGX5LN8VU14qM
