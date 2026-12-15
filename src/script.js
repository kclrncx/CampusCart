// Products are loaded from Firestore. No sample products are preloaded.
let activeCategory = "All";
let activeSort = "newest";
let activeBagTab = "cart";
const cart = {};
let savedIds = [];
const guestCartKey = "campusCartGuestCart";
const settingsKey = "campusCartSettings";
let cartReady = false;
let cartLoadToken = 0;
let selectedPhotoFile = null;
let photoPreviewUrl = null;

const peso = amount => "₱" + Number(amount || 0).toFixed(2);
const $ = id => document.getElementById(id);

const productsElement = $("products");
const filtersElement = $("filters");
const searchElement = $("search");
const drawer = $("drawer");
const overlay = $("overlay");
const productModal = $("productModal");
const modalContent = $("modalContent");

let currentUser = null;
let currentProfile = null;
let authMode = "login";
let liveProducts = [];
let selectedConversationId = null;
let unsubscribeProducts = null;
let unsubscribeConversations = null;
let unsubscribeMessages = null;
let authActionInProgress = false;
let confirmResolver = null;

function showNotice(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(window.ccToastTimer);
  window.ccToastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function firebaseReady() {
  return Boolean(window.campusCartFirebaseReady && window.ccAuth && window.ccDb);
}

function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function getInitials(name, email) {
  const source = (name || email || "CC").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function fallbackMarkup(label) {
  return `<div class="img-fallback">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2"/>
      <circle cx="9" cy="9" r="2"/>
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
    </svg>
    <span>${safeText(label || "No photo")}</span>
  </div>`;
}

function productImageMarkup(src, alt, className) {
  const cleanSrc = String(src || "").trim();
  if (!cleanSrc) return fallbackMarkup(alt);
  return `<img class="${className}" src="${safeText(cleanSrc)}" alt="${safeText(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.nextElementSibling.hidden=false;">` +
    `<div class="img-fallback" hidden>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2"/>
        <circle cx="9" cy="9" r="2"/>
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
      </svg>
      <span>${safeText(alt || "Product")}</span>
    </div>`;
}

function savedStorageKey() {
  return `campusCartSaved_${currentUser ? currentUser.uid : "guest"}`;
}

function loadSavedItems() {
  try {
    const raw = JSON.parse(localStorage.getItem(savedStorageKey()) || "[]");
    savedIds = Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    savedIds = [];
  }
}

function persistSavedItems() {
  try {
    localStorage.setItem(savedStorageKey(), JSON.stringify(savedIds));
  } catch (error) {
    console.error(error);
  }
}

function isSaved(id) {
  return savedIds.includes(String(id));
}

function toggleSaved(id) {
  const key = String(id);
  if (!findProduct(key)) return;
  if (isSaved(key)) {
    savedIds = savedIds.filter(item => item !== key);
    showNotice("Removed from saved items.");
  } else {
    savedIds = [key, ...savedIds];
    showNotice("Saved for later.");
  }
  persistSavedItems();
  renderProducts();
  renderSaved();
  updateAccountUI();
}

function loadSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(settingsKey) || "{}");
    const compact = Boolean(parsed.compactGrid);
    $("settingCompactGrid").checked = compact;
    productsElement.classList.toggle("compact", compact);
  } catch {
    $("settingCompactGrid").checked = false;
  }
}

function saveSettings() {
  const compact = Boolean($("settingCompactGrid").checked);
  productsElement.classList.toggle("compact", compact);
  try {
    localStorage.setItem(settingsKey, JSON.stringify({ compactGrid: compact }));
  } catch (error) {
    console.error(error);
  }
}

function askConfirm(title, message, proceedLabel = "Confirm") {
  $("confirmTitle").textContent = title;
  $("confirmMessage").textContent = message;
  $("confirmProceed").textContent = proceedLabel;
  $("confirmBackdrop").hidden = false;
  return new Promise(resolve => {
    confirmResolver = resolve;
  });
}

function resolveConfirm(result) {
  $("confirmBackdrop").hidden = true;
  if (confirmResolver) {
    const fn = confirmResolver;
    confirmResolver = null;
    fn(result);
  }
}

function allProducts() {
  return [...liveProducts];
}

function timestampValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return 0;
}

function renderFilters() {
  const categories = ["All", ...new Set(allProducts().map(product => product.category).filter(Boolean))];
  if (!categories.includes(activeCategory)) activeCategory = "All";
  filtersElement.innerHTML = categories.map(category =>
    `<button type="button" class="filter ${activeCategory === category ? "active" : ""}" data-category="${safeText(category)}">${safeText(category)}</button>`
  ).join("");
  filtersElement.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      activeCategory = button.dataset.category;
      renderFilters();
      renderProducts();
    });
  });
}

function renderProducts() {
  const query = searchElement.value.trim().toLowerCase();
  $("clearSearch").hidden = !query;

  const visible = allProducts().filter(product => {
    const categoryMatch = activeCategory === "All" || product.category === activeCategory;
    const searchMatch = !query || [product.name, product.category, product.description, product.ownerName]
      .some(value => String(value || "").toLowerCase().includes(query));
    return categoryMatch && searchMatch;
  });

  visible.sort((a, b) => {
    if (activeSort === "price-asc") return Number(a.price || 0) - Number(b.price || 0);
    if (activeSort === "price-desc") return Number(b.price || 0) - Number(a.price || 0);
    if (activeSort === "name-asc") return String(a.name || "").localeCompare(String(b.name || ""));
    return timestampValue(b.createdAt || b.updatedAt) - timestampValue(a.createdAt || a.updatedAt);
  });

  $("listingCount").textContent = `${visible.length} ${visible.length === 1 ? "listing" : "listings"}`;

  if (!visible.length) {
    const hasAny = allProducts().length > 0;
    productsElement.innerHTML = `<div class="empty-state">
      <h3>${hasAny ? "No matching listings" : "No products listed yet"}</h3>
      <p>${hasAny ? "Try clearing your search or switching categories." : "Listings published by sellers will appear here automatically."}</p>
    </div>`;
    return;
  }

  productsElement.innerHTML = visible.map((product, index) => {
    const saved = isSaved(product.id);
    return `
      <article class="product" style="animation-delay:${Math.min(index * 28, 220)}ms">
        <div class="product-media">
          <button type="button" class="product-image-button" data-details="${safeText(product.id)}" aria-label="View ${safeText(product.name)} details">
            ${productImageMarkup(product.image, product.name, "product-image")}
          </button>
          <button type="button" class="save-chip-btn ${saved ? "saved" : ""}" data-save="${safeText(product.id)}" aria-label="${saved ? "Remove from saved items" : "Save item for later"}" aria-pressed="${saved}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="${saved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>
            </svg>
          </button>
        </div>
        <div class="product-info">
          <div class="product-meta">
            <span>${safeText(product.category || "Item")}</span>
            ${product.ownerName ? `<span aria-hidden="true">·</span><span>${safeText(product.ownerName)}</span>` : ""}
          </div>
          <h3>${safeText(product.name)}</h3>
          <div class="product-bottom">
            <span class="price">${peso(Number(product.price))}</span>
            <button type="button" class="add" data-add="${safeText(product.id)}">Add to cart</button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  productsElement.querySelectorAll("[data-add]").forEach(button => {
    button.addEventListener("click", () => addToCart(button.dataset.add));
  });
  productsElement.querySelectorAll("[data-details]").forEach(button => {
    button.addEventListener("click", () => openProductDetails(button.dataset.details));
  });
  productsElement.querySelectorAll("[data-save]").forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();
      toggleSaved(button.dataset.save);
    });
  });
}

function findProduct(id) {
  return allProducts().find(item => String(item.id) === String(id));
}

function openProductDetails(id) {
  const product = findProduct(id);
  if (!product) return;
  const saved = isSaved(product.id);
  const sellerAction = product.ownerId && (!currentUser || product.ownerId !== currentUser.uid)
    ? `<button type="button" class="secondary-btn" id="messageSellerBtn">Message seller</button>`
    : "";

  modalContent.innerHTML = `
    <div class="modal-media">
      ${productImageMarkup(product.image, product.name, "modal-image")}
    </div>
    <div class="modal-details">
      <p class="eyebrow">${safeText(product.category || "Listing")}</p>
      <h2 id="modalTitle">${safeText(product.name)}</h2>
      <div class="modal-price">${peso(Number(product.price))}</div>
      <p class="modal-desc">${safeText(product.description)}</p>
      <div class="modal-actions">
        <button type="button" class="primary" id="modalAddToCart">Add to cart</button>
        <button type="button" class="secondary-btn" id="modalSaveBtn">${saved ? "Saved" : "Save item"}</button>
        ${sellerAction}
      </div>
      <p class="seller-byline">${product.ownerName ? `Listed by ${safeText(product.ownerName)}` : "Campus Cart seller"}</p>
    </div>
  `;

  productModal.classList.add("active");
  productModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  $("modalAddToCart").addEventListener("click", () => {
    addToCart(id);
    closeProductDetails();
  });
  $("modalSaveBtn").addEventListener("click", () => {
    toggleSaved(id);
    $("modalSaveBtn").textContent = isSaved(id) ? "Saved" : "Save item";
  });
  if ($("messageSellerBtn")) {
    $("messageSellerBtn").addEventListener("click", async () => {
      await startConversation(product);
      closeProductDetails();
    });
  }
}

function closeProductDetails() {
  productModal.classList.remove("active");
  productModal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function writeCart(next) {
  Object.keys(cart).forEach(id => delete cart[id]);
  Object.entries(next || {}).forEach(([id, qty]) => {
    const count = Number(qty);
    if (Number.isInteger(count) && count > 0) cart[id] = count;
  });
}

function persistCart() {
  if (!cartReady) return;
  if (!currentUser) {
    try {
      localStorage.setItem(guestCartKey, JSON.stringify(cart));
    } catch (error) {
      console.error(error);
    }
    return;
  }
  const uid = currentUser.uid;
  const items = { ...cart };
  ccDb.collection("carts").doc(uid).set({
    items,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  }).catch(error => {
    console.error(error);
    showNotice("Cart could not be saved. Check Firestore rules.");
  });
}

function isOfflineFirestoreError(error) {
  const msg = String(error?.message || "").toLowerCase();
  return error?.code === "unavailable" || msg.includes("offline") || msg.includes("failed to get document");
}

async function safeGetDoc(docRef, timeoutMs = 4000) {
  let timerId = null;
  try {
    return await Promise.race([
      docRef.get(),
      new Promise((_, reject) => {
        timerId = setTimeout(() => {
          const err = new Error("Failed to get document because the client is offline.");
          err.code = "unavailable";
          reject(err);
        }, timeoutMs);
      })
    ]);
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      try {
        return await docRef.get({ source: "cache" });
      } catch {
        throw error;
      }
    }
    throw error;
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

async function loadCartForUser(user) {
  const token = ++cartLoadToken;
  cartReady = false;
  if (!user) {
    let guest = {};
    try { guest = JSON.parse(localStorage.getItem(guestCartKey) || "{}"); } catch {}
    if (token !== cartLoadToken) return;
    writeCart(guest);
    cartReady = true;
    renderCart();
    return;
  }
  let guest = {};
  try { guest = JSON.parse(localStorage.getItem(guestCartKey) || "{}"); } catch {}
  try {
    const doc = await safeGetDoc(ccDb.collection("carts").doc(user.uid));
    const saved = doc.exists ? (doc.data().items || {}) : {};
    if (token !== cartLoadToken || currentUser?.uid !== user.uid) return;
    const combined = { ...saved };
    Object.entries(guest).forEach(([id, qty]) => {
      combined[id] = (Number(combined[id]) || 0) + (Number(qty) || 0);
    });
    writeCart(combined);
    cartReady = true;
    renderCart();
    persistCart();
    localStorage.removeItem(guestCartKey);
  } catch (error) {
    if (token !== cartLoadToken) return;
    console.warn("Cart load fallback:", error);
    writeCart(guest);
    cartReady = true;
    renderCart();
    if (!isOfflineFirestoreError(error)) {
      showNotice("Saved cart could not be loaded. Check Firestore rules.");
    }
  }
}

function bumpCartBadge() {
  const badge = $("cartCount");
  badge.classList.remove("bump");
  void badge.offsetWidth;
  badge.classList.add("bump");
  setTimeout(() => badge.classList.remove("bump"), 240);
}

function addToCart(id) {
  const product = findProduct(id);
  if (!product) return;
  cart[id] = (cart[id] || 0) + 1;
  renderCart();
  persistCart();
  bumpCartBadge();
  showNotice("Added to your cart");
}

function renderCart() {
  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
  const totalCount = entries.reduce((sum, [, qty]) => sum + qty, 0);
  $("cartCount").textContent = totalCount;
  $("drawerCartCount").textContent = totalCount;
  $("sideStatCart").textContent = totalCount;

  const cartItems = $("cartItems");
  cartItems.innerHTML = entries.length ? entries.map(([id, qty]) => {
    const p = findProduct(id);
    if (!p) return "";
    return `<div class="cart-row">
      <div class="seller-product-thumb">${productImageMarkup(p.image, p.name, "cart-thumb")}</div>
      <div class="cart-row-info">
        <b>${safeText(p.name)}</b>
        <small>${peso(Number(p.price))} each</small>
      </div>
      <div class="qty">
        <button type="button" data-dec="${safeText(id)}" aria-label="Decrease quantity">−</button>
        <span>${qty}</span>
        <button type="button" data-inc="${safeText(id)}" aria-label="Increase quantity">+</button>
      </div>
    </div>`;
  }).join("") : '<p class="empty">Your cart is empty.</p>';

  const total = entries.reduce((sum, [id, qty]) => {
    const p = findProduct(id);
    return sum + (p ? Number(p.price) * qty : 0);
  }, 0);
  $("cartTotal").textContent = peso(total);

  cartItems.querySelectorAll("[data-dec]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.dec;
      cart[id]--;
      if (cart[id] <= 0) delete cart[id];
      renderCart();
      persistCart();
    });
  });
  cartItems.querySelectorAll("[data-inc]").forEach(btn => {
    btn.addEventListener("click", () => {
      cart[btn.dataset.inc]++;
      renderCart();
      persistCart();
    });
  });
}

function renderSaved() {
  const items = savedIds.map(id => findProduct(id)).filter(Boolean);
  $("drawerSavedCount").textContent = items.length;
  $("sideStatSaved").textContent = items.length;

  const savedEl = $("savedItems");
  savedEl.innerHTML = items.length ? items.map(p => `
    <div class="cart-row">
      <div class="seller-product-thumb">${productImageMarkup(p.image, p.name, "cart-thumb")}</div>
      <div class="cart-row-info">
        <b>${safeText(p.name)}</b>
        <small>${peso(Number(p.price))}</small>
      </div>
      <div class="saved-row-actions">
        <button type="button" class="add" data-move-cart="${safeText(p.id)}">Add</button>
        <button type="button" class="secondary-btn" data-remove-saved="${safeText(p.id)}" aria-label="Remove saved item">×</button>
      </div>
    </div>
  `).join("") : '<p class="empty">No saved items yet. Tap the bookmark icon on any listing to save it for later.</p>';

  savedEl.querySelectorAll("[data-move-cart]").forEach(btn => {
    btn.addEventListener("click", () => addToCart(btn.dataset.moveCart));
  });
  savedEl.querySelectorAll("[data-remove-saved]").forEach(btn => {
    btn.addEventListener("click", () => toggleSaved(btn.dataset.removeSaved));
  });
}

function switchBagTab(tab) {
  activeBagTab = tab;
  document.querySelectorAll("[data-bag-tab]").forEach(btn => {
    const active = btn.dataset.bagTab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  $("cartPane").hidden = tab !== "cart";
  $("savedPane").hidden = tab !== "saved";
}

function openCart(tab = "cart") {
  switchBagTab(tab);
  drawer.classList.add("open");
  overlay.classList.add("open");
}

function closeCart() {
  drawer.classList.remove("open");
  overlay.classList.remove("open");
}

function showView(view) {
  const home = $("homeView");
  const footer = document.querySelector("footer");
  home.hidden = view !== "home";
  footer.hidden = view !== "home";
  $("sellerView").hidden = view !== "seller";
  $("messagesView").hidden = view !== "messages";

  $("shopLink").classList.toggle("active", view === "home");
  $("messagesNav").classList.toggle("active", view === "messages");
  $("sellerNav").classList.toggle("active", view === "seller");

  window.scrollTo({ top: 0, behavior: "smooth" });
  if (view === "seller") renderSellerProducts();
  if (view === "messages") loadConversations();
}

function setAuthStatus(message, type = "") {
  const banner = $("authStatusBanner");
  if (!message) {
    banner.hidden = true;
    banner.textContent = "";
    banner.className = "auth-banner";
    return;
  }
  banner.textContent = message;
  banner.className = `auth-banner auth-banner--${type || "info"}`;
  banner.hidden = false;
  if ($("authCard")) $("authCard").scrollTo({ top: 0, behavior: "smooth" });
}

function openAuth(mode = "login") {
  authMode = mode;
  updateAuthForm();
  setAuthStatus("", "");
  $("authBackdrop").hidden = false;
  document.body.style.overflow = "hidden";
  if ($("authCard")) $("authCard").scrollTop = 0;
  $("authBackdrop").scrollTop = 0;
  $("authNote").textContent = firebaseReady()
    ? "Your account is securely managed by Firebase Authentication."
    : (window.campusCartFirebaseError || "Firebase is not configured yet.");
  if (!firebaseReady()) {
    setAuthStatus(window.campusCartFirebaseError || "Firebase is not configured yet.", "error");
  }
}

function closeAuth() {
  $("authBackdrop").hidden = true;
  setAuthStatus("", "");
  if (!drawer.classList.contains("open") && !$("accountPanel").classList.contains("open") && !productModal.classList.contains("active")) {
    document.body.style.overflow = "";
  }
}

function updateAuthForm() {
  const registering = authMode === "register";
  $("authTitle").textContent = registering ? "Create your account" : "Login to your account";
  $("authSubmit").textContent = registering ? "Create account" : "Login";
  $("authNameWrap").hidden = !registering;
  $("authRoleWrap").hidden = !registering;
  $("authName").required = registering;
  $("authRole").required = registering;
  $("authConfirmPasswordWrap").hidden = !registering;
  $("authConfirmPassword").required = registering;
  $("forgotPassword").hidden = registering;
  setAuthStatus("", "");

  document.querySelectorAll(".password-toggle").forEach(button => {
    const input = $(button.dataset.passwordTarget);
    input.type = "password";
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", `Show ${button.dataset.passwordTarget === "authPassword" ? "password" : "confirmation password"}`);
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  });

  $("authPassword").autocomplete = registering ? "new-password" : "current-password";
  $("authPassword").minLength = registering ? 8 : 1;
  $("authPassword").placeholder = registering ? "At least 8 characters" : "Your password";
  $("authSwitch").innerHTML = registering
    ? 'Already registered? <button type="button" id="switchAuthMode">Login</button>'
    : 'No account yet? <button type="button" id="switchAuthMode">Register</button>';
  $("switchAuthMode").addEventListener("click", () => {
    authMode = registering ? "login" : "register";
    updateAuthForm();
    if ($("authCard")) $("authCard").scrollTop = 0;
  });
}

function togglePassword(button) {
  const input = $(button.dataset.passwordTarget);
  const reveal = input.type === "password";
  input.type = reveal ? "text" : "password";
  button.setAttribute("aria-pressed", String(reveal));
  button.setAttribute("aria-label", `${reveal ? "Hide" : "Show"} ${button.dataset.passwordTarget === "authPassword" ? "password" : "confirmation password"}`);
  button.innerHTML = reveal
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a14.7 14.7 0 0 1-3 3.7M6.2 6.2C3.4 8.1 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
}

async function sendPasswordReset(email) {
  if (!firebaseReady()) { showNotice("Firebase is not configured yet."); return; }
  if (!email || !$("authEmail").checkValidity()) {
    $("authEmail").reportValidity();
    $("authEmail").focus();
    return;
  }
  try {
    await ccAuth.sendPasswordResetEmail(email);
    setAuthStatus(`If an account exists for ${email}, a password reset link has been sent.`, "success");
    $("authNote").textContent = "Check your inbox and spam folder for the reset link.";
  } catch (error) {
    if (error.code === "auth/invalid-email") setAuthStatus("Enter a valid email address first.", "error");
    else if (error.code === "auth/unauthorized-domain") setAuthStatus("Add this website's domain to Firebase Authentication's authorized domains.", "error");
    else if (error.code === "auth/too-many-requests") setAuthStatus("Too many requests. Wait a little before trying again.", "warning");
    else { console.error(error); setAuthStatus("We couldn't send the reset link. Check your Firebase Authentication setup and try again.", "error"); }
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!firebaseReady()) {
    setAuthStatus("Firebase is not configured yet.", "error");
    showNotice("Add your Firebase configuration first.");
    return;
  }

  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  let loginSucceeded = false;
  let statusNotice = null;
  $("authSubmit").disabled = true;
  $("authSubmit").textContent = authMode === "register" ? "Creating account..." : "Signing in...";
  authActionInProgress = true;
  setAuthStatus("", "");

  try {
    if (authMode === "register") {
      const name = $("authName").value.trim();
      const role = $("authRole").value;
      const confirmPassword = $("authConfirmPassword").value;

      if (!name) { setAuthStatus("Enter your full name.", "error"); return; }
      if (password.length < 8) { setAuthStatus("Use a password with at least 8 characters.", "error"); return; }
      if (password !== confirmPassword) { setAuthStatus("The passwords do not match.", "error"); return; }

      const credential = await ccAuth.createUserWithEmailAndPassword(email, password);
      let verificationError = null;
      let profileError = null;
      const profileData = {
        uid: credential.user.uid,
        name,
        email,
        role
      };
      try { localStorage.setItem(`campusCartProfile_${credential.user.uid}`, JSON.stringify(profileData)); } catch {}
      try { await credential.user.updateProfile({ displayName: name }); } catch {}
      try { await credential.user.sendEmailVerification(); }
      catch (error) { verificationError = error; console.error("Verification email failed:", error); }
      try {
        await Promise.race([
          ccDb.collection("users").doc(credential.user.uid).set({
            ...profileData,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Firestore profile write timed out while offline.")), 5000))
        ]);
      } catch (error) { profileError = error; console.warn("User profile save deferred:", error); }
      await ccAuth.signOut();

      if (verificationError || profileError) {
        const issues = [];
        if (verificationError) issues.push(verificationEmailErrorMessage(verificationError));
        if (profileError) issues.push("The account was created, but its Firestore profile could not be saved. Publish src/firestore.rules to campuscart-21f9b.");
        statusNotice = { text: `Account created. ${issues.join(" ")}`, type: "warning" };
        showNotice(verificationError ? "Account created, but verification email could not be sent." : "Account created, but profile save failed.");
        return;
      }

      authMode = "login";
      updateAuthForm();
      $("authEmail").value = email;
      $("authPassword").value = "";
      statusNotice = {
        text: `Verification email sent to ${email}. Check your inbox and spam folder, click the verification link, then log in below.`,
        type: "success"
      };
      $("authNote").textContent = "Verify your email before logging in.";
      showNotice("Verification email sent! Check your inbox.");
    } else {
      const credential = await ccAuth.signInWithEmailAndPassword(email, password);
      await credential.user.reload();

      if (!credential.user.emailVerified) {
        let verificationError = null;
        try { await credential.user.sendEmailVerification(); }
        catch (error) { verificationError = error; console.error("Verification email resend failed:", error); }
        await ccAuth.signOut();
        if (verificationError && verificationError.code === "auth/too-many-requests") {
          statusNotice = {
            text: "Your email is not verified yet. Please open the verification link already sent to your inbox (and spam folder), then log in again.",
            type: "warning"
          };
          showNotice("Check your inbox to verify your email.");
        } else if (verificationError) {
          statusNotice = { text: verificationEmailErrorMessage(verificationError), type: "error" };
          showNotice("Could not send verification email.");
        } else {
          statusNotice = {
            text: `Your email is not verified yet. A new verification link was sent to ${email}. Verify it in your inbox, then log in again.`,
            type: "warning"
          };
          showNotice("Verification email sent. Check your inbox.");
        }
        return;
      }

      await credential.user.getIdToken(true);
      currentUser = credential.user;
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(`campusCartProfile_${credential.user.uid}`) || "null"); } catch {}
      currentProfile = cached || { name: credential.user.displayName || credential.user.email, role: "buyer" };
      updateAccountUI();
      loginSucceeded = true;
      closeAuth();
      $("authForm").reset();
    }
  } catch (error) {
    statusNotice = { text: authErrorMessage(error), type: "error" };
  } finally {
    $("authSubmit").disabled = false;
    $("authSubmit").textContent = authMode === "register" ? "Create account" : "Login";
    authActionInProgress = false;
    if (statusNotice) {
      setAuthStatus(statusNotice.text, statusNotice.type);
    }
    try {
      await handleAuthState(ccAuth.currentUser);
    } catch (stateError) {
      console.error("Post-auth state sync failed:", stateError);
    }
  }

  if (loginSucceeded && currentUser) {
    if (currentProfile?.role === "seller") {
      showView("seller");
      showNotice("Email verified! Your seller dashboard is open.");
    } else {
      showView("home");
      showNotice("Email verified! Welcome back.");
    }
  }
}

function authErrorMessage(error) {
  if (authMode === "register" && error.code === "auth/invalid-credential") {
    return "Firebase rejected the registration request. Check the browser console and confirm the web app config matches campuscart-21f9b.";
  }
  const messages = {
    "auth/email-already-in-use": "This email is already registered. Try logging in.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/weak-password": "Use a password with at least 8 characters.",
    "auth/user-not-found": "No account was found for this email.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/too-many-requests": "Too many attempts. Please try again later.",
    "auth/operation-not-allowed": "Enable Email/Password sign-in in Firebase Authentication.",
    "auth/unauthorized-domain": "Add this site to the authorized domains in this Firebase project."
  };
  return messages[error.code] || error.message || "Something went wrong. Please try again.";
}

function verificationEmailErrorMessage(error) {
  if (error.code === "auth/unauthorized-domain") return "Add this website's domain to Firebase Authentication > Settings > Authorized domains, then try logging in to resend the link.";
  if (error.code === "auth/too-many-requests") return "Firebase is temporarily limiting verification emails. Wait before requesting another one.";
  if (error.code === "auth/invalid-credential" || error.code === "auth/invalid-user-token") return "Firebase created the account but rejected the verification request. Try logging in with this new account to resend the verification link.";
  return `Firebase could not send the verification email (${error.code || "unknown error"}). Check the browser console, then try logging in to resend it.`;
}

function updateAccountUI() {
  const signedIn = Boolean(currentUser);
  const isSeller = signedIn && currentProfile?.role === "seller";
  const displayName = currentProfile?.name || currentUser?.email || "Account";
  const initials = getInitials(currentProfile?.name, currentUser?.email);

  $("accountNavLabel").textContent = signedIn ? displayName.split(" ")[0] : "Sign in";
  $("navAvatar").textContent = initials;
  $("navAvatar").hidden = !signedIn;
  $("sellerNav").hidden = !isSeller;
  $("sideNavSeller").hidden = !isSeller;

  $("accountPanelAvatar").textContent = signedIn ? initials : "CC";
  $("accountPanelTitle").textContent = signedIn ? displayName : "Menu";
  $("accountPanelSubtitle").textContent = signedIn
    ? (isSeller ? "Seller account" : "Buyer / Student account")
    : "Browse, settings & account";

  $("accountPanelName").textContent = signedIn ? displayName : "Guest visitor";
  $("accountPanelEmail").textContent = signedIn
    ? (currentUser.email || "")
    : "Sign in to sync your cart, message sellers, or publish listings.";
  $("accountPanelRole").textContent = signedIn
    ? (isSeller ? "Seller" : "Buyer / Student")
    : "Guest";
  $("accountPanelVerification").textContent = signedIn
    ? (currentUser.emailVerified ? "Email verified" : "Email not verified")
    : "Not signed in";

  $("sideGuestCta").hidden = signedIn;
  $("securityPasswordBlock").hidden = !signedIn;
  $("accountLogout").hidden = !signedIn;
  document.querySelector('[data-account-section="removal"]').hidden = !signedIn;
  $("heroSellBtn").textContent = isSeller ? "Seller Dashboard" : "Start Selling";

  $("sideStatSaved").textContent = savedIds.filter(id => findProduct(id)).length;
}

async function openAccountPanel(section = "overview") {
  updateAccountUI();
  showAccountSection(section);
  $("accountPanel").classList.add("open");
  $("accountPanel").setAttribute("aria-hidden", "false");
  $("accountPanel").inert = false;
  $("accountPanelBackdrop").hidden = false;
  document.body.style.overflow = "hidden";
  if (currentUser) {
    await loadAccountRemovalRequest();
  }
}

function showAccountSection(name) {
  document.querySelectorAll("[data-account-section]").forEach(button => {
    const active = button.dataset.accountSection === name;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelectorAll(".account-page").forEach(section => {
    section.hidden = section.id !== `accountSection${name[0].toUpperCase()}${name.slice(1)}`;
  });
}

function closeAccountPanel() {
  $("accountPanel").classList.remove("open");
  $("accountPanel").setAttribute("aria-hidden", "true");
  $("accountPanel").inert = true;
  $("accountPanelBackdrop").hidden = true;
  document.body.style.overflow = "";
}

async function loadAccountRemovalRequest() {
  if (!currentUser) return;
  $("requestAccountRemoval").disabled = true;
  $("accountRemovalStatus").textContent = "Checking request status…";
  try {
    const doc = await safeGetDoc(ccDb.collection("accountDeletionRequests").doc(currentUser.uid));
    const pending = doc.exists && doc.data().status === "pending";
    $("accountRemovalStatus").textContent = pending
      ? "A removal request is already pending review."
      : "No removal request has been submitted.";
    $("requestAccountRemoval").disabled = pending;
  } catch (error) {
    console.warn("Removal request check fallback:", error);
    $("accountRemovalStatus").textContent = isOfflineFirestoreError(error)
      ? "Unable to reach Firestore right now. Try again shortly."
      : "Could not check status. Confirm the latest Firestore rules are published.";
    $("requestAccountRemoval").disabled = false;
  }
}

async function submitAccountRemovalRequest() {
  if (!currentUser || !firebaseReady()) return;
  const confirmed = await askConfirm(
    "Request account removal",
    "Submit a request to remove your CampusCart account? Your account remains active until an administrator reviews it.",
    "Submit request"
  );
  if (!confirmed) return;

  $("requestAccountRemoval").disabled = true;
  try {
    await ccDb.collection("accountDeletionRequests").doc(currentUser.uid).set({
      uid: currentUser.uid,
      email: currentUser.email,
      name: currentProfile?.name || "",
      role: currentProfile?.role || "buyer",
      status: "pending",
      requestedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    $("accountRemovalStatus").textContent = "Your account removal request was submitted for review.";
    showNotice("Removal request submitted.");
  } catch (error) {
    console.error(error);
    $("accountRemovalStatus").textContent = "Request failed. Publish the latest Firestore rules and try again.";
    $("requestAccountRemoval").disabled = false;
  }
}

async function handleAuthState(user) {
  if (authActionInProgress) return;
  if (user && !user.emailVerified) {
    await ccAuth.signOut();
    showNotice("Verify your email before using CampusCart.");
    user = null;
  }
  currentUser = user;
  if (user) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(`campusCartProfile_${user.uid}`) || "null"); } catch {}
    currentProfile = cached || { name: user.displayName || user.email, role: "buyer" };
  } else {
    currentProfile = null;
  }

  if (unsubscribeProducts) unsubscribeProducts();
  unsubscribeProducts = null;
  if (unsubscribeConversations) unsubscribeConversations();
  unsubscribeConversations = null;
  if (unsubscribeMessages) unsubscribeMessages();
  unsubscribeMessages = null;

  loadSavedItems();
  updateAccountUI();
  renderSaved();

  const syncTasks = [loadCartForUser(user)];
  if (user && firebaseReady()) {
    const profileCacheKey = `campusCartProfile_${user.uid}`;
    syncTasks.push((async () => {
      try {
        const doc = await safeGetDoc(ccDb.collection("users").doc(user.uid));
        if (doc.exists) {
          currentProfile = doc.data();
          try { localStorage.setItem(profileCacheKey, JSON.stringify(currentProfile)); } catch {}
        } else if (!currentProfile) {
          currentProfile = { name: user.displayName || user.email, role: "buyer" };
        }
      } catch (error) {
        console.warn("Profile load fallback:", error);
        if (!isOfflineFirestoreError(error)) {
          showNotice("Could not load your CampusCart role profile. Publish the current Firestore rules and try again.");
        }
      }
    })());
  }

  await Promise.allSettled(syncTasks);

  if (firebaseReady()) subscribeProducts();
  else {
    liveProducts = [];
    renderFilters();
    renderProducts();
    renderSaved();
  }
  updateAccountUI();
  renderCart();
  renderSaved();
}

function subscribeProducts() {
  if (!firebaseReady()) return;
  unsubscribeProducts = ccDb.collection("products").onSnapshot(snapshot => {
    liveProducts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderFilters();
    renderProducts();
    renderCart();
    renderSaved();
    if (!$("sellerView").hidden) renderSellerProducts();
  }, error => {
    console.error(error);
    showNotice("Could not load seller products. Check Firestore rules.");
  });
}

function requireSeller() {
  if (!currentUser) {
    openAuth("login");
    showNotice("Please log in as a seller first.");
    return false;
  }
  if (currentProfile?.role !== "seller") {
    showNotice("This page is only available to seller accounts.");
    return false;
  }
  return true;
}

function renderSellerProducts() {
  if (!currentUser || currentProfile?.role !== "seller") return;
  const mine = liveProducts.filter(product => product.ownerId === currentUser.uid);
  const query = ($("sellerSearch").value || "").trim().toLowerCase();
  const filtered = query
    ? mine.filter(p => [p.name, p.category, p.description].some(v => String(v || "").toLowerCase().includes(query)))
    : mine;

  const totalValue = mine.reduce((sum, p) => sum + Number(p.price || 0), 0);
  $("sellerStats").innerHTML = `
    <div class="stat-card"><span>Listed products</span><b>${mine.length}</b></div>
    <div class="stat-card"><span>Catalog total</span><b>${peso(totalValue)}</b></div>
    <div class="stat-card"><span>Account</span><b>${safeText(currentProfile.name || "Seller")}</b></div>
  `;

  $("sellerProducts").innerHTML = filtered.length ? filtered.map(p => `
    <article class="seller-product">
      <div class="seller-product-thumb">${productImageMarkup(p.image, p.name, "cart-thumb")}</div>
      <div class="seller-product-info">
        <b>${safeText(p.name)}</b>
        <span>${safeText(p.category)} · ${peso(Number(p.price))}</span>
      </div>
      <div class="seller-product-actions">
        <button type="button" class="secondary-btn" data-edit="${safeText(p.id)}">Edit</button>
        <button type="button" class="danger-btn" data-delete="${safeText(p.id)}">Delete</button>
      </div>
    </article>
  `).join("") : `<p class="empty">${mine.length ? "No listings match your filter." : "You have not listed any products yet. Use the form to add your first item."}</p>`;

  $("sellerProducts").querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => editProduct(btn.dataset.edit));
  });
  $("sellerProducts").querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", () => deleteProduct(btn.dataset.delete));
  });
}

function editProduct(id) {
  const p = liveProducts.find(item => item.id === id && item.ownerId === currentUser?.uid);
  if (!p) return;
  $("editProductId").value = p.id;
  $("productName").value = p.name || "";
  $("productCategory").value = p.category || "Books";
  $("productPrice").value = p.price || "";
  $("productImage").value = p.image || "";
  $("productDescription").value = p.description || "";
  clearSelectedPhoto();
  if (p.image) {
    $("photoPreview").src = p.image;
    $("photoPreviewWrap").hidden = false;
  } else {
    $("photoPreviewWrap").hidden = true;
  }
  $("productFormTitle").textContent = "Edit product";
  $("saveProductBtn").textContent = "Update product";
  $("cancelEditProduct").hidden = false;
  $("productForm").scrollIntoView({ behavior: "smooth" });
}

function clearSelectedPhoto() {
  selectedPhotoFile = null;
  $("productPhotoFile").value = "";
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = null;
}

function resetProductForm() {
  $("productForm").reset();
  clearSelectedPhoto();
  $("photoPreviewWrap").hidden = true;
  $("editProductId").value = "";
  $("productFormTitle").textContent = "Add a product";
  $("saveProductBtn").textContent = "Publish product";
  $("cancelEditProduct").hidden = true;
}

async function saveProduct(event) {
  event.preventDefault();
  if (!requireSeller() || !firebaseReady()) return;

  const id = $("editProductId").value;
  const data = {
    name: $("productName").value.trim(),
    category: $("productCategory").value,
    price: Number($("productPrice").value),
    image: $("productImage").value.trim(),
    description: $("productDescription").value.trim(),
    ownerId: currentUser.uid,
    ownerName: currentProfile.name || currentUser.email,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  if (!data.name || !data.description || !Number.isFinite(data.price) || data.price <= 0) {
    showNotice("Please enter valid product details.");
    return;
  }

  $("saveProductBtn").disabled = true;
  try {
    if (selectedPhotoFile) {
      if (!window.ccStorage) throw new Error("Firebase Storage is not initialized.");
      const imageRef = ccStorage.ref(`product-images/${currentUser.uid}/${Date.now()}-${crypto.randomUUID()}-${selectedPhotoFile.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`);
      await imageRef.put(selectedPhotoFile, { contentType: selectedPhotoFile.type });
      data.image = await imageRef.getDownloadURL();
      data.imagePath = imageRef.fullPath;
    }
    if (id) {
      await ccDb.collection("products").doc(id).update(data);
    } else {
      await ccDb.collection("products").add({ ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    }
    resetProductForm();
    showNotice(id ? "Product updated." : "Product published.");
  } catch (error) {
    console.error(error);
    showNotice("Could not save product. Check Firestore or Storage rules.");
  } finally {
    $("saveProductBtn").disabled = false;
  }
}

async function deleteProduct(id) {
  if (!requireSeller()) return;
  const confirmed = await askConfirm(
    "Delete product",
    "Remove this listing from the marketplace? Buyers will no longer see it.",
    "Delete"
  );
  if (!confirmed) return;

  try {
    await ccDb.collection("products").doc(id).delete();
    showNotice("Product deleted.");
  } catch (error) {
    console.error(error);
    showNotice("Could not delete product. Check Firestore rules.");
  }
}

function conversationIdFor(a, b) {
  return [a, b].sort().join("_");
}

async function startConversation(product) {
  if (!currentUser) {
    openAuth("login");
    showNotice("Log in before messaging a seller.");
    return;
  }
  if (!product.ownerId) {
    showNotice("This product has no seller account attached.");
    return;
  }
  if (product.ownerId === currentUser.uid) {
    showNotice("This is your own product listing.");
    return;
  }
  if (!firebaseReady()) return;

  const id = conversationIdFor(currentUser.uid, product.ownerId);
  const participants = [currentUser.uid, product.ownerId];
  const data = {
    participants,
    participantNames: {
      [currentUser.uid]: currentProfile?.name || currentUser.email,
      [product.ownerId]: product.ownerName || "Seller"
    },
    productId: String(product.id),
    productName: product.name,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  try {
    await ccDb.collection("conversations").doc(id).set(data, { merge: true });
    selectedConversationId = id;
    showView("messages");
    showNotice("Conversation opened.");
  } catch (error) {
    console.error(error);
    showNotice("Could not start conversation. Check Firestore rules.");
  }
}

function updateConversationSelectionUI() {
  $("conversationList").querySelectorAll("[data-conversation]").forEach(btn => {
    btn.classList.toggle("selected", btn.dataset.conversation === selectedConversationId);
  });
}

function loadConversations() {
  if (!currentUser || !firebaseReady()) {
    $("conversationList").innerHTML = '<p class="empty">Log in to view your conversations.</p>';
    return;
  }
  if (unsubscribeConversations) unsubscribeConversations();
  unsubscribeConversations = ccDb.collection("conversations")
    .where("participants", "array-contains", currentUser.uid)
    .onSnapshot(snapshot => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      $("conversationList").innerHTML = docs.length ? docs.map(c => {
        const otherId = (c.participants || []).find(uid => uid !== currentUser.uid);
        const otherName = c.participantNames?.[otherId] || "CampusCart user";
        return `<button type="button" class="conversation-item ${selectedConversationId === c.id ? "selected" : ""}" data-conversation="${safeText(c.id)}">
          <b>${safeText(otherName)}</b>
          <span>${safeText(c.productName || "Product inquiry")}</span>
        </button>`;
      }).join("") : '<p class="empty">No conversations yet. Open any product and select Message seller.</p>';

      $("conversationList").querySelectorAll("[data-conversation]").forEach(btn => {
        btn.addEventListener("click", () => {
          selectedConversationId = btn.dataset.conversation;
          updateConversationSelectionUI();
          openConversation(selectedConversationId);
        });
      });

      if (selectedConversationId && docs.some(c => c.id === selectedConversationId)) {
        openConversation(selectedConversationId);
      }
    }, error => {
      console.error(error);
      $("conversationList").innerHTML = '<p class="empty">Unable to load conversations. Check Firestore rules.</p>';
    });
}

async function openConversation(id) {
  if (unsubscribeMessages) unsubscribeMessages();
  try {
    const conversation = await safeGetDoc(ccDb.collection("conversations").doc(id));
    if (!conversation.exists) return;
    const data = conversation.data();
    const otherId = data.participants.find(uid => uid !== currentUser.uid);
    $("chatHeading").textContent = `${data.participantNames?.[otherId] || "CampusCart user"} · ${data.productName || "Product inquiry"}`;
    $("messageInput").disabled = false;
    $("sendMessageBtn").disabled = false;

    unsubscribeMessages = ccDb.collection("conversations").doc(id).collection("messages")
      .orderBy("createdAt", "asc")
      .onSnapshot(snapshot => {
        const msgs = snapshot.docs.map(doc => doc.data());
        $("chatMessages").innerHTML = msgs.length ? msgs.map(m =>
          `<div class="message-bubble ${m.senderId === currentUser.uid ? "mine" : "theirs"}">
            <p>${safeText(m.text)}</p>
            <small>${m.createdAt?.toDate ? m.createdAt.toDate().toLocaleString() : "Sending..."}</small>
          </div>`
        ).join("") : '<p class="empty">Say hello and ask about availability or campus meetup details.</p>';
        $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
      }, error => {
        console.error(error);
        showNotice("Could not load messages. Check Firestore rules.");
      });
  } catch (error) {
    console.warn("Conversation load error:", error);
    showNotice(isOfflineFirestoreError(error)
      ? "Unable to open conversation while offline."
      : "Could not open conversation. Check Firestore rules.");
  }
}

async function sendMessage(event) {
  event.preventDefault();
  const text = $("messageInput").value.trim();
  if (!text || !selectedConversationId || !currentUser) return;
  $("sendMessageBtn").disabled = true;
  try {
    const ref = ccDb.collection("conversations").doc(selectedConversationId);
    await ref.collection("messages").add({
      text,
      senderId: currentUser.uid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    await ref.update({ updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    $("messageInput").value = "";
  } catch (error) {
    console.error(error);
    showNotice("Message could not be sent. Check Firestore rules.");
  } finally {
    $("sendMessageBtn").disabled = false;
    $("messageInput").focus();
  }
}

// Event bindings
$("openCart").addEventListener("click", () => openCart("cart"));
$("closeCart").addEventListener("click", closeCart);
overlay.addEventListener("click", closeCart);
document.querySelectorAll("[data-bag-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchBagTab(btn.dataset.bagTab));
});

searchElement.addEventListener("input", renderProducts);
$("clearSearch").addEventListener("click", () => {
  searchElement.value = "";
  renderProducts();
  searchElement.focus();
});
$("sortSelect").addEventListener("change", event => {
  activeSort = event.target.value;
  renderProducts();
});
$("sellerSearch").addEventListener("input", renderSellerProducts);

$("checkout").addEventListener("click", () => {
  showNotice("Arrange payment and campus pickup directly with the seller via Messages.");
});

$("productPhotoFile").addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showNotice("Choose an image file.");
    event.target.value = "";
    return;
  }
  if (file.size >= 5 * 1024 * 1024) {
    showNotice("Choose an image smaller than 5 MB.");
    event.target.value = "";
    return;
  }
  clearSelectedPhoto();
  selectedPhotoFile = file;
  photoPreviewUrl = URL.createObjectURL(file);
  $("photoPreview").src = photoPreviewUrl;
  $("photoPreviewWrap").hidden = false;
});

$("clearPhoto").addEventListener("click", () => {
  clearSelectedPhoto();
  $("photoPreviewWrap").hidden = true;
});

$("year").textContent = new Date().getFullYear();
$("closeProductModal").addEventListener("click", closeProductDetails);
productModal.addEventListener("click", event => {
  if (event.target === productModal) closeProductDetails();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeProductDetails();
    closeCart();
    closeAuth();
    closeAccountPanel();
    resolveConfirm(false);
  } else if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
    if (!$("homeView").hidden) {
      event.preventDefault();
      searchElement.focus();
    }
  }
});

$("logoLink").addEventListener("click", () => showView("home"));
$("shopLink").addEventListener("click", () => showView("home"));
$("aboutLink").addEventListener("click", () => showView("home"));
$("messagesNav").addEventListener("click", () => {
  if (!currentUser) openAuth("login");
  else showView("messages");
});
$("sellerNav").addEventListener("click", () => {
  if (requireSeller()) showView("seller");
});
$("heroSellBtn").addEventListener("click", () => {
  if (!currentUser) openAuth("register");
  else if (currentProfile?.role === "seller") showView("seller");
  else showNotice("Switch to a seller account during registration to publish listings.");
});

$("accountNav").addEventListener("click", () => {
  if (currentUser) openAccountPanel("overview");
  else openAuth("login");
});
$("mobileMenuBtn").addEventListener("click", () => openAccountPanel("overview"));
$("sideSignInBtn").addEventListener("click", () => {
  closeAccountPanel();
  openAuth("login");
});

$("backHomeFromSeller").addEventListener("click", () => showView("home"));
$("backHomeFromMessages").addEventListener("click", () => showView("home"));
$("authForm").addEventListener("submit", handleAuthSubmit);
$("closeAuth").addEventListener("click", closeAuth);
$("authBackdrop").addEventListener("click", event => {
  if (event.target === $("authBackdrop")) closeAuth();
});
$("productForm").addEventListener("submit", saveProduct);
$("cancelEditProduct").addEventListener("click", resetProductForm);
$("messageForm").addEventListener("submit", sendMessage);

document.querySelectorAll(".password-toggle").forEach(button => {
  button.addEventListener("click", () => togglePassword(button));
});
$("forgotPassword").addEventListener("click", () => sendPasswordReset($("authEmail").value.trim()));

$("closeAccountPanel").addEventListener("click", closeAccountPanel);
$("accountPanelBackdrop").addEventListener("click", closeAccountPanel);

document.querySelectorAll("[data-account-section]").forEach(button => {
  button.addEventListener("click", () => showAccountSection(button.dataset.accountSection));
});

document.querySelectorAll("[data-nav-target]").forEach(button => {
  button.addEventListener("click", () => {
    const target = button.dataset.navTarget;
    closeAccountPanel();
    if (target === "home") showView("home");
    else if (target === "messages") {
      if (!currentUser) openAuth("login");
      else showView("messages");
    } else if (target === "seller") {
      if (requireSeller()) showView("seller");
    } else if (target === "saved") {
      openCart("saved");
    }
  });
});

$("settingCompactGrid").addEventListener("change", saveSettings);

$("accountResetPassword").addEventListener("click", async () => {
  if (!currentUser?.email) return;
  try {
    await ccAuth.sendPasswordResetEmail(currentUser.email);
    showNotice("Password reset email sent.");
  } catch (error) {
    console.error(error);
    showNotice(error.code === "auth/too-many-requests"
      ? "Too many requests. Wait before trying again."
      : "Could not send reset email. Check your Firebase Authentication setup.");
  }
});

$("requestAccountRemoval").addEventListener("click", submitAccountRemovalRequest);
$("accountLogout").addEventListener("click", async () => {
  closeAccountPanel();
  await ccAuth.signOut();
  showView("home");
});

$("confirmCancel").addEventListener("click", () => resolveConfirm(false));
$("confirmProceed").addEventListener("click", () => resolveConfirm(true));
$("confirmBackdrop").addEventListener("click", event => {
  if (event.target === $("confirmBackdrop")) resolveConfirm(false);
});

const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add("in");
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.1 });
document.querySelectorAll(".reveal").forEach(element => revealObserver.observe(element));

const HERO_FALLBACK_IMAGES = [
  {
    src: "/src/assets/images/campus_essentials_hero_1797345554312.jpg",
    alt: "Curated student essentials including laptop, matte blue headphones, amber hardcover notebook, and ceramic mug",
    productId: null
  },
  {
    src: "/src/assets/images/campus_books_desk_1797348734003.jpg",
    alt: "University textbooks stacked beside a fountain pen on a sunlit study desk",
    productId: null
  },
  {
    src: "/src/assets/images/campus_tech_gear_1797348732317.jpg",
    alt: "Scientific calculator, wireless mouse, USB-C hub, and tablet sleeve",
    productId: null
  },
  {
    src: "/src/assets/images/campus_backpack_carry_1797348734411.jpg",
    alt: "Slate-blue canvas campus backpack with stainless steel bottle and notebook",
    productId: null
  }
];

let heroTimerId = null;
let heroSwapTimeoutId = null;
let currentHeroSrc = HERO_FALLBACK_IMAGES[0].src;

function getHeroShowcasePool() {
  const latestProductImages = [...liveProducts]
    .filter(p => String(p.image || "").trim().length > 0)
    .sort((a, b) => timestampValue(b.createdAt || b.updatedAt) - timestampValue(a.createdAt || a.updatedAt))
    .slice(0, 4)
    .map(p => ({
      src: String(p.image).trim(),
      alt: p.name || "Campus Cart featured listing",
      productId: p.id
    }));

  if (latestProductImages.length >= 4) {
    return latestProductImages;
  }

  const used = new Set(latestProductImages.map(item => item.src));
  const pool = [...latestProductImages];
  for (const fallback of HERO_FALLBACK_IMAGES) {
    if (pool.length >= 4) break;
    if (!used.has(fallback.src)) {
      pool.push(fallback);
      used.add(fallback.src);
    }
  }
  return pool;
}

function swapHeroImage(nextItem) {
  const img = $("heroShowcaseImg");
  if (!img || !nextItem) return;

  const probe = new Image();
  probe.referrerPolicy = "no-referrer";
  probe.onload = () => {
    clearTimeout(heroSwapTimeoutId);
    img.classList.add("is-switching");
    heroSwapTimeoutId = setTimeout(() => {
      currentHeroSrc = nextItem.src;
      img.src = nextItem.src;
      img.alt = nextItem.alt;
      if (nextItem.productId) {
        img.dataset.productId = nextItem.productId;
        img.classList.add("is-clickable");
      } else {
        delete img.dataset.productId;
        img.classList.remove("is-clickable");
      }
      requestAnimationFrame(() => {
        img.classList.remove("is-switching");
      });
    }, 300);
  };
  probe.onerror = () => {
    // Keep current valid image if a remote listing image fails to load
  };
  probe.src = nextItem.src;
}

function rotateHeroImage() {
  if (document.hidden || $("homeView").hidden) return;
  const pool = getHeroShowcasePool();
  if (!pool.length) return;
  const candidates = pool.filter(item => item.src !== currentHeroSrc);
  const pickFrom = candidates.length ? candidates : pool;
  const chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  swapHeroImage(chosen);
}

function startHeroRotation() {
  if (heroTimerId) clearInterval(heroTimerId);
  heroTimerId = setInterval(rotateHeroImage, 6000);
}

const heroImgEl = $("heroShowcaseImg");
if (heroImgEl) {
  heroImgEl.addEventListener("click", () => {
    const pid = heroImgEl.dataset.productId;
    if (pid) openProductDetails(pid);
  });
}

function initPointerGlossEffects() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(hover: hover)").matches) {
    return;
  }

  const cursorGlow = $("ambientCursor");
  let rafId = null;
  let lastX = -999;
  let lastY = -999;
  let activeTarget = null;

  function updateFrame() {
    rafId = null;
    if (cursorGlow) {
      cursorGlow.style.transform = `translate3d(${lastX - 220}px, ${lastY - 220}px, 0)`;
      if (!cursorGlow.classList.contains("active")) cursorGlow.classList.add("active");
    }
    if (activeTarget) {
      const rect = activeTarget.getBoundingClientRect();
      activeTarget.style.setProperty("--mx", `${lastX - rect.left}px`);
      activeTarget.style.setProperty("--my", `${lastY - rect.top}px`);
    }
  }

  document.addEventListener("pointermove", event => {
    if (event.pointerType === "touch") return;
    lastX = event.clientX;
    lastY = event.clientY;
    activeTarget = event.target?.closest?.(".product, .hero-frame, .pillar, .stat-card") || null;
    if (!rafId) rafId = requestAnimationFrame(updateFrame);
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    if (cursorGlow) cursorGlow.classList.remove("active");
    activeTarget = null;
  });
}

loadSettings();
loadSavedItems();
renderFilters();
renderProducts();
renderCart();
renderSaved();
updateAccountUI();
startHeroRotation();
initPointerGlossEffects();

if (firebaseReady()) {
  ccAuth.onAuthStateChanged(handleAuthState);
} else {
  $("authNote").textContent = window.campusCartFirebaseError || "Firebase setup required: edit src/firebase-config.js.";
  loadCartForUser(null);
}
