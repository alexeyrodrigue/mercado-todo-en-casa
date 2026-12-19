let products = [];

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", ...options });
  if (response.status === 401) showLogin();
  return response;
}

async function checkAuth() {
  const response = await fetch("/api/admin/status", { credentials: "same-origin" });
  if (response.ok) showAdmin();
  else showLogin();
}

function showLogin() {
  document.getElementById("loginSection").hidden = false;
  document.getElementById("adminApp").hidden = true;
}

async function showAdmin() {
  document.getElementById("loginSection").hidden = true;
  document.getElementById("adminApp").hidden = false;
  await loadCategories();
  await loadProducts();
}

async function loadCategories() {
  const response = await fetch("/api/categories");
  const categories = response.ok ? await response.json() : [];
  document.getElementById("categorySelect").innerHTML = categories.map(item =>
    `<option value="${escapeHtml(item.name)}">${escapeHtml(item.name)}</option>`
  ).join("");
}

async function loadProducts() {
  const response = await api("/api/admin/products");
  products = response.ok ? await response.json() : [];
  document.getElementById("productTable").innerHTML = products.map(product => `
    <tr>
      <td>${escapeHtml(product.name)}</td>
      <td>${escapeHtml(product.category)}</td>
      <td>${Number(product.sale_price).toFixed(2)} CUP</td>
      <td>${product.stock}</td>
      <td>${product.available ? "Disponible" : "Inactivo"}</td>
      <td>
        <button class="chip" data-edit="${product.id}">Editar</button>
        <button class="chip danger" data-delete="${product.id}">Eliminar</button>
      </td>
    </tr>
  `).join("") || '<tr><td colspan="6">No hay productos registrados.</td></tr>';
  document.querySelectorAll("[data-edit]").forEach(button => button.addEventListener("click", () => editProduct(button.dataset.edit)));
  document.querySelectorAll("[data-delete]").forEach(button => button.addEventListener("click", () => deleteProduct(button.dataset.delete)));
}

function editProduct(id) {
  const product = products.find(item => String(item.id) === String(id));
  if (!product) return;
  const form = document.getElementById("productForm");
  for (const key of ["id","name","category","cost_price","sale_price","stock","photo","available","promotion","description"]) {
    if (form.elements[key]) form.elements[key].value = product[key] ?? "";
  }
  document.getElementById("formTitle").textContent = "Editar producto";
  form.scrollIntoView({ behavior:"smooth" });
}

async function deleteProduct(id) {
  if (!confirm("¿Eliminar este producto?")) return;
  const response = await api(`/api/admin/products/${encodeURIComponent(id)}`, { method:"DELETE" });
  if (response.ok) loadProducts();
  else alert(await response.text());
}

document.getElementById("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const response = await fetch("/api/admin/login", {
    method:"POST",
    headers: {"Content-Type":"application/json"},
    credentials:"same-origin",
    body: JSON.stringify({ password: form.elements.password.value })
  });
  if (response.ok) {
    form.reset();
    showAdmin();
  } else {
    document.getElementById("loginError").textContent = await response.text();
  }
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  await api("/api/admin/logout", { method:"POST" });
  showLogin();
});

document.getElementById("productForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  data.cost_price = Number(data.cost_price || 0);
  data.sale_price = Number(data.sale_price);
  data.stock = Number(data.stock);
  data.available = Number(data.available);
  data.promotion = Number(data.promotion);
  const id = data.id;
  delete data.id;
  const response = await api(id ? `/api/admin/products/${encodeURIComponent(id)}` : "/api/admin/products", {
    method: id ? "PUT" : "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify(data)
  });
  if (response.ok) {
    form.reset();
    form.elements.stock.value = 0;
    document.getElementById("formTitle").textContent = "Nuevo producto";
    loadProducts();
  } else alert(await response.text());
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[char]));
}

checkAuth();
