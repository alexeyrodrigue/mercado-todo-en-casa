const DEFAULT_CATEGORIES = [
  "Víveres", "Granos", "Cárnicos", "Pollo", "Bebidas",
  "Aseo e higiene", "Productos para el hogar", "Confituras", "Otros"
];

const state = {
  products: [],
  categories: [],
  category: "Todos",
  cart: JSON.parse(localStorage.getItem("todoEnCasaCart") || "[]")
};

const money = value => `${Number(value).toLocaleString("es-CU", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})} CUP`;

async function loadCatalog() {
  try {
    const [productsResponse, categoriesResponse] = await Promise.all([
      fetch("/api/products"),
      fetch("/api/categories")
    ]);
    if (productsResponse.ok) state.products = await productsResponse.json();
    if (categoriesResponse.ok) {
      const categories = await categoriesResponse.json();
      state.categories = categories.map(item => item.name);
    }
  } catch (_) {
    state.products = [];
  }
  if (!state.categories.length) state.categories = DEFAULT_CATEGORIES;
  renderCategories();
  renderProducts();
}

function renderCategories() {
  const chips = document.getElementById("categoryChips");
  chips.innerHTML = ["Todos", ...state.categories].map(name =>
    `<button class="chip ${state.category === name ? "active" : ""}" data-category="${escapeHtml(name)}">${escapeHtml(name)}</button>`
  ).join("");
  chips.querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    state.category = button.dataset.category;
    renderCategories();
    renderProducts();
  }));
}

function visibleProducts() {
  const query = document.getElementById("searchInput").value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return state.products.filter(product => {
    if (product.available === false || product.available === 0) return false;
    if (state.category !== "Todos" && product.category !== state.category) return false;
    const text = `${product.name} ${product.description || ""}`.toLower().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return !query || text.includes(query);
  });
}

function renderProducts() {
  const products = visibleProducts();
  document.getElementById("resultCount").textContent = `${products.length} producto${products.length === 1 ? "" : "s"}`;
  document.getElementById("emptyState").hidden = products.length !== 0;
  document.getElementById("productGrid").innerHTML = products.map(product => `
    <article class="product-card">
      <div class="product-photo">
        ${product.photo ? `<img src="${escapeHtml(product.photo)}" alt="${escapeHtml(product.name)}" loading="lazy">` : "<span>Sin fotografía</span>"}
      </div>
      <div class="product-info">
        ${product.promotion ? '<span class="eyebrow">Promoción</span>' : ""}
        <h3>${escapeHtml(product.name)}</h3>
        <p>${escapeHtml(product.description || "")}</p>
        <strong class="price">${money(product.sale_price)}</strong>
        <button class="add-button" data-id="${product.id}" ${product.stock <= 0 ? "disabled" : ""}>
          ${product.stock <= 0 ? "Agotado" : "Agregar"}
        </button>
      </div>
    </article>
  `).join("");
  document.querySelectorAll(".add-button").forEach(button => button.addEventListener("click", () => addToCart(button.dataset.id)));
}

function addToCart(id) {
  const product = state.products.find(item => String(item.id) === String(id));
  if (!product || product.stock <= 0) return;
  const item = state.cart.find(entry => String(entry.id) === String(id));
  if (item) {
    if (item.quantity < product.stock) item.quantity++;
  } else {
    state.cart.push({ id: product.id, name: product.name, price: Number(product.sale_price), quantity: 1 });
  }
  saveCart();
  openCart();
}

function saveCart() {
  localStorage.setItem("todoEnCasaCart", JSON.stringify(state.cart));
  renderCart();
}

function renderCart() {
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = money(total);
  document.getElementById("cartItems").innerHTML = state.cart.length ? state.cart.map(item => `
    <div class="cart-item">
      <div><strong>${escapeHtml(item.name)}</strong><small>${money(item.price)} c/u</small></div>
      <div class="quantity">
        <button data-action="minus" data-id="${item.id}" aria-label="Quitar uno">−</button>
        <span>${item.quantity}</span>
        <button data-action="plus" data-id="${item.id}" aria-label="Añadir uno">+</button>
      </div>
    </div>
  `).join("") : '<p class="empty-state">Tu carrito está vacío.</p>';
  document.querySelectorAll("[data-action]").forEach(button => button.addEventListener("click", () => changeQuantity(button.dataset.id, button.dataset.action)));
}

function changeQuantity(id, action) {
  const item = state.cart.find(entry => String(entry.id) === String(id));
  if (!item) return;
  if (action === "plus") {
    const product = state.products.find(entry => String(entry.id) === String(id));
    if (product && item.quantity < product.stock) item.quantity++;
  } else {
    item.quantity--;
  }
  state.cart = state.cart.filter(entry => entry.quantity > 0);
  saveCart();
}

function openCart() {
  document.getElementById("cartDrawer").classList.add("open");
  document.getElementById("cartDrawer").setAttribute("aria-hidden", "false");
  document.getElementById("backdrop").hidden = false;
}

function closeCart() {
  document.getElementById("cartDrawer").classList.remove("open");
  document.getElementById("cartDrawer").setAttribute("aria-hidden", "true");
  document.getElementById("backdrop").hidden = true;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

document.getElementById("searchInput").addEventListener("input", renderProducts);
document.getElementById("openCart").addEventListener("click", openCart);
document.getElementById("closeCart").addEventListener("click", closeCart);
document.getElementById("backdrop").addEventListener("click", closeCart);
document.getElementById("goHome").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
document.getElementById("checkoutButton").addEventListener("click", () => {
  if (!state.cart.length) return;
  closeCart();
  document.getElementById("checkoutDialog").showModal();
});
document.getElementById("closeCheckout").addEventListener("click", () => document.getElementById("checkoutDialog").close());

document.getElementById("checkoutForm").onsubmit = event => {
  event.preventDefault();
  if (!state.cart.length) return;
  const data = new FormData(event.currentTarget);
  const total = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const lines = [
    "Hola, quiero realizar este pedido:",
    "",
    ...state.cart.map(item => `• ${item.name} x${item.quantity} - ${money(item.price * item.quantity)}`),
    "",
    `Importe total: ${money(total)}`,
    `Nombre: ${data.get("customer")}`,
    `Teléfono: ${data.get("phone")}`,
    `Recogida: ${data.get("pickup")}`,
    `Pago: ${data.get("payment")}`
  ];
  const url = `https://wa.me/5358314413?text=${encodeURIComponent(lines.join("\n"))}`;
  window.open(url, "_blank", "noopener");
};

renderCart();
loadCatalog();
