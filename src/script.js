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
let activeTheme = "dark";

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const peso = amount => {
  const num = Number(amount);
  return "₱" + pesoFormatter.format(Number.isFinite(num) ? num : 0);
};
const $ = id => document.getElementById(id);

const productsElement = $("products");
const filtersElement = $("filters");
const searchElement = $("search");
const drawer = $("drawer");
const overlay = $("overlay");
const productModal = $("productModal");
const modalContent = $("modalContent");
const sellerModal = $("sellerModal");
const sellerModalContent = $("sellerModalContent");

let currentUser = null;
let currentProfile = null;
let authMode = "login";
let liveProducts = [];
let selectedConversationId = null;
let pendingMessageProduct = null;
const conversationCache = new Map();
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

const SOCIAL_PLATFORMS = [
  {
    key: "facebook",
    suffix: "Facebook",
    label: "Facebook",
    svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z"/></svg>'
  },
  {
    key: "messenger",
    suffix: "Messenger",
    label: "Messenger",
    svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.477 2 2 6.145 2 11.258c0 2.91 1.454 5.503 3.726 7.2V22l3.405-1.869c.909.252 1.872.388 2.869.388 5.523 0 10-4.145 10-9.261C22 6.145 17.523 2 12 2zm1.002 12.463-2.548-2.719-4.97 2.719 5.467-5.803 2.61 2.719 4.908-2.719-5.467 5.803z"/></svg>'
  },
  {
    key: "instagram",
    suffix: "Instagram",
    label: "Instagram",
    svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>'
  },
  {
    key: "tiktok",
    suffix: "Tiktok",
    label: "TikTok",
    svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.2 8.2 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3z"/></svg>'
  },
  {
    key: "x",
    suffix: "X",
    label: "X / Twitter",
    svg: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>'
  },
  {
    key: "website",
    suffix: "Website",
    label: "Website / Other",
    svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>'
  }
];

function sanitizeExternalUrl(raw) {
  let value = String(raw || "").trim();
  if (!value) return "";
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(value)) {
    value = "https://" + value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.href;
  } catch {
    return "";
  }
}

function sanitizeLinksMap(rawLinks) {
  const clean = {};
  if (!rawLinks || typeof rawLinks !== "object") return clean;
  for (const platform of SOCIAL_PLATFORMS) {
    const url = sanitizeExternalUrl(rawLinks[platform.key]);
    if (url) clean[platform.key] = url;
  }
  return clean;
}

function collectSocialLinks(prefix) {
  const links = {};
  for (const platform of SOCIAL_PLATFORMS) {
    const input = $(`${prefix}Link${platform.suffix}`);
    if (!input) continue;
    const raw = input.value.trim();
    if (!raw) continue;
    const clean = sanitizeExternalUrl(raw);
    if (!clean) {
      return { links: null, invalidInput: input, invalidLabel: platform.label };
    }
    links[platform.key] = clean;
  }
  return { links, invalidInput: null, invalidLabel: "" };
}

function populateSocialBadges() {
  document.querySelectorAll(".social-glow-badge[data-platform]").forEach(badge => {
    const platform = SOCIAL_PLATFORMS.find(item => item.key === badge.dataset.platform);
    if (platform) {
      badge.innerHTML = `<span class="social-glow-inner">${platform.svg}</span>`;
    }
  });
}

function socialLinksMarkup(rawLinks) {
  const links = sanitizeLinksMap(rawLinks);
  return SOCIAL_PLATFORMS
    .filter(platform => links[platform.key])
    .map(platform => `
      <a class="social-glow-link" data-platform="${safeText(platform.key)}" href="${safeText(links[platform.key])}" target="_blank" rel="noopener noreferrer" aria-label="${safeText(platform.label)}" title="${safeText(platform.label)}">
        <span class="social-glow-inner">${platform.svg}</span>
      </a>
    `)
    .join("");
}

function getInitials(name, email) {
  const source = (name || email || "CC").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function sanitizeImageUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (/^https?:\/\/[^\s"'<>]+$/i.test(raw)) return raw;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(raw)) return raw;
  return "";
}

function avatarMarkup(photoUrl, name, email, className) {
  const initials = getInitials(name, email);
  const cleanUrl = sanitizeImageUrl(photoUrl);
  if (!cleanUrl) {
    return `<span class="${className}" aria-hidden="true">${safeText(initials)}</span>`;
  }
  return `<span class="${className}" aria-hidden="true">` +
    `<img src="${safeText(cleanUrl)}" alt="${safeText(name || "User")}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.hidden=false;">` +
    `<span hidden>${safeText(initials)}</span>` +
  `</span>`;
}

function renderAvatarInto(element, photoUrl, name, email, fallbackText = "") {
  if (!element) return;
  const initials = fallbackText || getInitials(name, email);
  const cleanUrl = sanitizeImageUrl(photoUrl);
  if (!cleanUrl) {
    element.textContent = initials;
    return;
  }
  element.innerHTML =
    `<img src="${safeText(cleanUrl)}" alt="${safeText(name || "Profile photo")}" referrerpolicy="no-referrer" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.hidden=false;">` +
    `<span hidden>${safeText(initials)}</span>`;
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

function applyTheme(theme, persist = true) {
  activeTheme = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", activeTheme);

  document.querySelectorAll("[data-theme-choice]").forEach(btn => {
    const isMatch = btn.dataset.themeChoice === activeTheme;
    btn.classList.toggle("active", isMatch);
    btn.setAttribute("aria-pressed", String(isMatch));
  });

  const headerThemeBtn = $("headerThemeToggle");
  const headerThemeLabel = $("headerThemeLabel");
  if (headerThemeBtn && headerThemeLabel) {
    const nextIsLight = activeTheme === "dark";
    const labelText = nextIsLight ? "Light mode" : "Dark mode";
    const ariaText = nextIsLight ? "Switch to light mode" : "Switch to dark mode";
    headerThemeLabel.textContent = labelText;
    headerThemeBtn.setAttribute("aria-label", ariaText);
    headerThemeBtn.setAttribute("title", ariaText);
    const svg = headerThemeBtn.querySelector("svg");
    if (svg) {
      svg.innerHTML = nextIsLight
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'
        : '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>';
    }
  }

  if (persist) saveSettings();
}

function loadSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(settingsKey) || "{}");
    const compact = Boolean(parsed.compactGrid);
    $("settingCompactGrid").checked = compact;
    productsElement.classList.toggle("compact", compact);
    applyTheme(parsed.theme === "light" ? "light" : "dark", false);
  } catch {
    $("settingCompactGrid").checked = false;
    applyTheme("dark", false);
  }
}

function saveSettings() {
  const compact = Boolean($("settingCompactGrid").checked);
  productsElement.classList.toggle("compact", compact);
  try {
    localStorage.setItem(settingsKey, JSON.stringify({ compactGrid: compact, theme: activeTheme }));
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
    const searchMatch = !query || [product.name, product.category, product.description, product.ownerName, product.ownerNickname]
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
    const isOwn = currentUser && product.ownerId === currentUser.uid;
    const sellerPhoto = sanitizeImageUrl(
      product.ownerPhoto || (isOwn ? currentProfile?.photoURL : "")
    );
    const sellerName = (isOwn && currentProfile?.name) ? currentProfile.name : (product.ownerName || "");
    const sellerNick = String((isOwn && currentProfile?.nickname !== undefined) ? currentProfile.nickname : (product.ownerNickname || "")).trim();
    const sellerDisplay = sellerNick
      ? (sellerName ? `${sellerName} (@${sellerNick.replace(/^@/, "")})` : `@${sellerNick.replace(/^@/, "")}`)
      : sellerName;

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
            ${sellerDisplay ? `<span aria-hidden="true">·</span><button type="button" class="seller-inline seller-trigger" data-seller-product="${safeText(product.id)}" aria-label="View seller ${safeText(sellerName || sellerNick)} info">${avatarMarkup(sellerPhoto, sellerName || sellerNick, "", "seller-mini-avatar")}<span class="seller-inline-name">${safeText(sellerDisplay)}</span></button>` : ""}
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
  productsElement.querySelectorAll("[data-seller-product]").forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();
      openSellerProfile(button.dataset.sellerProduct);
    });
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

  const isOwn = currentUser && product.ownerId === currentUser.uid;
  const sellerName = (isOwn && currentProfile?.name) ? currentProfile.name : (product.ownerName || "Campus Cart seller");
  const sellerNick = String((isOwn && currentProfile?.nickname !== undefined) ? currentProfile.nickname : (product.ownerNickname || "")).trim();
  const sellerPhoto = sanitizeImageUrl(
    product.ownerPhoto || (isOwn ? currentProfile?.photoURL : "")
  );
  const sellerLinksHtml = socialLinksMarkup((isOwn && currentProfile?.links) ? currentProfile.links : product.ownerLinks);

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
      <button type="button" class="seller-byline-btn" id="modalSellerProfileBtn" aria-label="View ${safeText(sellerName)} profile and listings">
        <span class="seller-byline-main">
          ${avatarMarkup(sellerPhoto, sellerName, "", "seller-modal-avatar")}
          <span class="seller-byline-copy">
            <span>Listed by</span>
            <strong>${safeText(sellerName)}${sellerNick ? ` <span class="seller-nickname-inline">(@${safeText(sellerNick.replace(/^@/, ""))})</span>` : ""}</strong>
          </span>
        </span>
        <span class="seller-byline-hint">View seller</span>
      </button>
      ${sellerLinksHtml ? `<div class="seller-social-links" aria-label="Seller platforms">${sellerLinksHtml}</div>` : ""}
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
  $("modalSellerProfileBtn").addEventListener("click", () => {
    closeProductDetails();
    openSellerProfile(product.id);
  });
  if ($("messageSellerBtn")) {
    $("messageSellerBtn").addEventListener("click", async () => {
      closeProductDetails();
      await startConversation(product);
    });
  }
}

function closeProductDetails() {
  productModal.classList.remove("active");
  productModal.setAttribute("aria-hidden", "true");
  if (!sellerModal.classList.contains("active")) {
    document.body.style.overflow = "";
  }
}

function openSellerProfile(productId) {
  const product = findProduct(productId);
  if (!product) return;

  const ownerId = product.ownerId || "";
  const isOwn = Boolean(currentUser && ownerId && ownerId === currentUser.uid);
  const sellerListings = ownerId
    ? allProducts().filter(item => item.ownerId === ownerId)
    : [product];

  const sourceWithPhoto = sellerListings.find(item => sanitizeImageUrl(item.ownerPhoto)) || product;
  const sourceWithLinks = sellerListings.find(item => Object.keys(sanitizeLinksMap(item.ownerLinks)).length > 0) || product;
  const sourceWithNick = sellerListings.find(item => String(item.ownerNickname || "").trim()) || product;

  const sellerName = (isOwn && currentProfile?.name)
    ? currentProfile.name
    : (product.ownerName || sourceWithPhoto.ownerName || "Campus Cart seller");
  const sellerNick = String(
    (isOwn && currentProfile?.nickname !== undefined) ? currentProfile.nickname : (sourceWithNick.ownerNickname || "")
  ).trim();
  const sellerPhoto = sanitizeImageUrl(
    (isOwn && currentProfile?.photoURL) ? currentProfile.photoURL : sourceWithPhoto.ownerPhoto
  );
  const sellerLinks = (isOwn && currentProfile?.links)
    ? currentProfile.links
    : sourceWithLinks.ownerLinks;
  const sellerLinksHtml = socialLinksMarkup(sellerLinks);

  const actionMarkup = !ownerId
    ? `<span class="seller-modal-meta">Direct messaging is unavailable for this listing.</span>`
    : (isOwn
      ? (currentProfile?.role === "seller"
        ? `<button type="button" class="secondary-btn" id="sellerModalDashboardBtn">Open Seller Dashboard</button>`
        : `<span class="seller-modal-meta">This is your account.</span>`)
      : `<button type="button" class="primary" id="sellerModalMessageBtn">Message seller</button>`);

  sellerModalContent.innerHTML = `
    <div class="seller-modal-head">
      ${avatarMarkup(sellerPhoto, sellerName, "", "profile-avatar-lg")}
      <div class="seller-modal-head-copy">
        <p class="eyebrow">Seller Profile</p>
        <h2 id="sellerModalTitle">${safeText(sellerName)}</h2>
        ${sellerNick ? `<p class="profile-nickname">@${safeText(sellerNick.replace(/^@/, ""))}</p>` : ""}
        <p class="seller-modal-meta">Verified Campus Cart seller · ${sellerListings.length} active ${sellerListings.length === 1 ? "listing" : "listings"}</p>
      </div>
    </div>

    <div class="seller-modal-actions">
      ${actionMarkup}
    </div>

    ${sellerLinksHtml ? `
      <div class="seller-modal-platforms">
        <p class="seller-modal-section-label">Available on</p>
        <div class="seller-social-links" aria-label="Seller social links">${sellerLinksHtml}</div>
      </div>
    ` : ""}

    <div class="seller-modal-listings">
      <p class="seller-modal-section-label">Published items (${sellerListings.length})</p>
      <div class="seller-listing-grid">
        ${sellerListings.map(item => `
          <button type="button" class="seller-listing-row" data-seller-item="${safeText(item.id)}">
            <div class="seller-product-thumb">${productImageMarkup(item.image, item.name, "cart-thumb")}</div>
            <div class="seller-listing-copy">
              <b>${safeText(item.name)}</b>
              <span>${safeText(item.category || "Item")}</span>
            </div>
            <span class="seller-listing-price">${peso(Number(item.price))}</span>
          </button>
        `).join("")}
      </div>
    </div>
  `;

  sellerModal.classList.add("active");
  sellerModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  if ($("sellerModalMessageBtn")) {
    $("sellerModalMessageBtn").addEventListener("click", async () => {
      closeSellerProfile();
      await startConversation({
        ...product,
        ownerId,
        ownerName: sellerName,
        ownerPhoto: sellerPhoto
      });
    });
  }

  if ($("sellerModalDashboardBtn")) {
    $("sellerModalDashboardBtn").addEventListener("click", () => {
      closeSellerProfile();
      showView("seller");
    });
  }

  sellerModalContent.querySelectorAll("[data-seller-item]").forEach(btn => {
    btn.addEventListener("click", () => {
      closeSellerProfile();
      openProductDetails(btn.dataset.sellerItem);
    });
  });
}

function closeSellerProfile() {
  sellerModal.classList.remove("active");
  sellerModal.setAttribute("aria-hidden", "true");
  if (!productModal.classList.contains("active") && !drawer.classList.contains("open") && !$("accountPanel").classList.contains("open")) {
    document.body.style.overflow = "";
  }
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
    if (Object.keys(guest).length > 0) {
      persistCart();
    }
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
  if (!drawer.classList.contains("open") && !$("accountPanel").classList.contains("open") && !productModal.classList.contains("active") && !sellerModal.classList.contains("active")) {
    document.body.style.overflow = "";
  }
}

function updateAuthForm() {
  const registering = authMode === "register";
  $("authTitle").textContent = registering ? "Create your account" : "Login to your account";
  $("authSubmit").textContent = registering ? "Create account" : "Login";
  $("authNameWrap").hidden = !registering;
  $("authRoleWrap").hidden = !registering;
  $("authNicknameWrap").hidden = !registering;
  $("authSocialWrap").hidden = !registering;
  if (!registering) $("authSocialWrap").open = false;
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
      const nickname = $("authNickname").value.trim();
      const role = $("authRole").value;
      const confirmPassword = $("authConfirmPassword").value;
      const { links, invalidInput, invalidLabel } = collectSocialLinks("auth");

      if (!name) { setAuthStatus("Enter your full name.", "error"); return; }
      if (password.length < 8) { setAuthStatus("Use a password with at least 8 characters.", "error"); return; }
      if (password !== confirmPassword) { setAuthStatus("The passwords do not match.", "error"); return; }
      if (invalidInput) {
        $("authSocialWrap").open = true;
        setAuthStatus(`Enter a valid ${invalidLabel} URL (for example https://...).`, "error");
        invalidInput.focus();
        return;
      }

      const credential = await ccAuth.createUserWithEmailAndPassword(email, password);
      let verificationError = null;
      let profileError = null;
      const profileData = {
        uid: credential.user.uid,
        name,
        nickname,
        email,
        role,
        photoURL: "",
        links: links || {}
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
      $("authNickname").value = "";
      SOCIAL_PLATFORMS.forEach(p => {
        const input = $(`authLink${p.suffix}`);
        if (input) input.value = "";
      });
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
      currentProfile = cached || {
        name: credential.user.displayName || credential.user.email,
        role: "buyer",
        photoURL: credential.user.photoURL || ""
      };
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
    if (pendingMessageProduct && pendingMessageProduct.ownerId && pendingMessageProduct.ownerId !== currentUser.uid) {
      const queuedProduct = pendingMessageProduct;
      pendingMessageProduct = null;
      await startConversation(queuedProduct);
      return;
    }
    pendingMessageProduct = null;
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
  const nickname = signedIn ? String(currentProfile?.nickname || "").trim() : "";
  const initials = getInitials(currentProfile?.name, currentUser?.email);
  const photoUrl = signedIn ? sanitizeImageUrl(currentProfile?.photoURL || currentUser?.photoURL || "") : "";
  const links = signedIn ? sanitizeLinksMap(currentProfile?.links) : {};
  const socialHtml = signedIn ? socialLinksMarkup(links) : "";

  $("accountNavLabel").textContent = signedIn ? (nickname || displayName.split(" ")[0]) : "Sign in";
  renderAvatarInto($("navAvatar"), photoUrl, displayName, currentUser?.email, initials);
  $("navAvatar").hidden = !signedIn;
  $("sellerNav").hidden = !isSeller;
  $("sideNavSeller").hidden = !isSeller;

  renderAvatarInto($("accountPanelAvatar"), photoUrl, displayName, currentUser?.email, signedIn ? initials : "CC");
  renderAvatarInto($("profileAvatarPreview"), photoUrl, displayName, currentUser?.email, signedIn ? initials : "CC");
  $("accountPanelTitle").textContent = signedIn ? displayName : "Menu";
  $("accountPanelSubtitle").textContent = signedIn
    ? (isSeller ? "Seller account" : "Buyer / Student account")
    : "Browse, settings & account";

  $("accountPanelName").textContent = signedIn ? displayName : "Guest visitor";
  const nickEl = $("accountPanelNickname");
  if (nickEl) {
    nickEl.hidden = !nickname;
    nickEl.textContent = nickname ? `@${nickname.replace(/^@/, "")}` : "";
  }

  $("accountPanelEmail").textContent = signedIn
    ? (currentUser.email || "")
    : "Sign in to sync your cart, message sellers, or publish listings.";
  $("accountPanelRole").textContent = signedIn
    ? (isSeller ? "Seller" : "Buyer / Student")
    : "Guest";
  $("accountPanelVerification").textContent = signedIn
    ? (currentUser.emailVerified ? "Email verified" : "Email not verified")
    : "Not signed in";

  const socialRow = $("profileSocialRow");
  if (socialRow) {
    socialRow.hidden = !socialHtml;
    socialRow.innerHTML = socialHtml;
  }

  $("profilePhotoControls").hidden = !signedIn;
  $("profileDetailsBlock").hidden = !signedIn;
  $("removeProfilePhotoBtn").hidden = !photoUrl;

  const urlInput = $("profilePhotoUrl");
  if (urlInput && document.activeElement !== urlInput) {
    urlInput.value = /^https?:\/\//i.test(photoUrl) ? photoUrl : "";
  }

  if (signedIn) {
    const fullNameInput = $("profileFullName");
    if (fullNameInput && document.activeElement !== fullNameInput) {
      fullNameInput.value = currentProfile?.name || "";
    }
    const nicknameInput = $("profileNickname");
    if (nicknameInput && document.activeElement !== nicknameInput) {
      nicknameInput.value = nickname;
    }
    SOCIAL_PLATFORMS.forEach(platform => {
      const linkInput = $(`profileLink${platform.suffix}`);
      if (linkInput && document.activeElement !== linkInput) {
        linkInput.value = links[platform.key] || "";
      }
    });
  }

  $("sideGuestCta").hidden = signedIn;
  $("securityPasswordBlock").hidden = !signedIn;
  $("accountLogout").hidden = !signedIn;
  document.querySelector('[data-account-section="removal"]').hidden = !signedIn;
  $("heroSellBtn").textContent = isSeller ? "Seller Dashboard" : "Start Selling";

  $("sideStatSaved").textContent = savedIds.filter(id => findProduct(id)).length;
}

function setProfilePhotoBusy(busy) {
  $("uploadProfilePhotoBtn").disabled = busy;
  $("saveProfilePhotoUrlBtn").disabled = busy;
  $("removeProfilePhotoBtn").disabled = busy;
  $("uploadProfilePhotoBtn").textContent = busy ? "Saving..." : "Upload photo";
}

function compressProfileImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 240;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable.");

        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - side) / 2);
        const sy = Math.max(0, (img.height - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        canvas.toBlob(blob => {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob, dataUrl });
        }, "image/jpeg", 0.82);
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read image file."));
    };
    img.src = objectUrl;
  });
}

async function syncSellerListingsFields(fields) {
  if (!currentUser || !firebaseReady()) return;
  const mine = liveProducts.filter(product => product.ownerId === currentUser.uid);
  if (!mine.length) return;

  mine.forEach(product => {
    Object.assign(product, fields);
  });
  renderProducts();
  if (!$("sellerView").hidden) renderSellerProducts();

  try {
    for (let i = 0; i < mine.length; i += 400) {
      const batch = ccDb.batch();
      mine.slice(i, i + 400).forEach(product => {
        batch.update(ccDb.collection("products").doc(product.id), {
          ...fields,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
      await batch.commit();
    }
  } catch (error) {
    console.warn("Could not sync seller profile to listings:", error);
  }
}

async function upsertCurrentUserProfile(profileFields) {
  if (!currentUser || !firebaseReady()) return;
  const userRef = ccDb.collection("users").doc(currentUser.uid);
  let existing = null;
  try {
    existing = await safeGetDoc(userRef);
  } catch (readError) {
    if (readError?.code === "permission-denied") {
      await currentUser.getIdToken(true).catch(() => null);
      existing = await safeGetDoc(userRef);
    } else {
      throw readError;
    }
  }
  if (existing && existing.exists) {
    const existingRole = existing.data()?.role;
    const { role: _ignoredRole, ...safeUpdate } = profileFields;
    await userRef.update({
      ...safeUpdate,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (existingRole && currentProfile) {
      currentProfile.role = existingRole;
      try {
        localStorage.setItem(`campusCartProfile_${currentUser.uid}`, JSON.stringify(currentProfile));
      } catch {}
    }
  } else {
    await userRef.set({
      ...profileFields,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  }
}

async function saveProfilePicture(rawUrl) {
  if (!currentUser || !firebaseReady()) return;
  const cleanUrl = sanitizeImageUrl(rawUrl);
  if (rawUrl && !cleanUrl) {
    showNotice("Enter a valid https:// image URL.");
    return;
  }

  const nextProfile = {
    uid: currentUser.uid,
    name: currentProfile?.name || currentUser.displayName || currentUser.email,
    nickname: currentProfile?.nickname || "",
    email: currentUser.email || "",
    role: currentProfile?.role || "buyer",
    photoURL: cleanUrl,
    links: sanitizeLinksMap(currentProfile?.links)
  };
  currentProfile = nextProfile;
  try {
    localStorage.setItem(`campusCartProfile_${currentUser.uid}`, JSON.stringify(nextProfile));
  } catch {}
  updateAccountUI();

  if (/^https?:\/\//i.test(cleanUrl) || cleanUrl === "") {
    try {
      await currentUser.updateProfile({ photoURL: cleanUrl || null });
    } catch {}
  }

  await upsertCurrentUserProfile(nextProfile);

  await syncSellerListingsFields({ ownerPhoto: cleanUrl });
}

async function saveProfileDetails(event) {
  event.preventDefault();
  if (!currentUser || !firebaseReady()) return;

  const name = $("profileFullName").value.trim();
  const nickname = $("profileNickname").value.trim();
  if (!name) {
    showNotice("Enter your full name.");
    $("profileFullName").focus();
    return;
  }

  const { links, invalidInput, invalidLabel } = collectSocialLinks("profile");
  if (invalidInput) {
    showNotice(`Enter a valid ${invalidLabel} URL (for example https://...).`);
    invalidInput.focus();
    return;
  }

  const saveBtn = $("saveProfileDetailsBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";

  try {
    const nextProfile = {
      uid: currentUser.uid,
      name,
      nickname,
      email: currentUser.email || "",
      role: currentProfile?.role || "buyer",
      photoURL: sanitizeImageUrl(currentProfile?.photoURL || currentUser.photoURL || ""),
      links: links || {}
    };
    currentProfile = nextProfile;
    try {
      localStorage.setItem(`campusCartProfile_${currentUser.uid}`, JSON.stringify(nextProfile));
    } catch {}
    updateAccountUI();

    try {
      await currentUser.updateProfile({ displayName: name });
    } catch {}

    await upsertCurrentUserProfile(nextProfile);

    await syncSellerListingsFields({
      ownerName: name,
      ownerNickname: nickname,
      ownerLinks: nextProfile.links
    });

    showNotice("Profile updated.");
  } catch (error) {
    console.error(error);
    showNotice("Could not save profile changes. Check Firestore rules.");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save profile changes";
  }
}

async function handleProfilePhotoFileChange(file) {
  if (!file || !currentUser || !firebaseReady()) return;
  if (!file.type.startsWith("image/")) {
    showNotice("Choose an image file.");
    return;
  }
  if (file.size >= 5 * 1024 * 1024) {
    showNotice("Choose an image smaller than 5 MB.");
    return;
  }

  setProfilePhotoBusy(true);
  try {
    const { blob, dataUrl } = await compressProfileImage(file);
    let finalUrl = dataUrl;

    if (window.ccStorage && blob) {
      try {
        const ref = ccStorage.ref(`profile-images/${currentUser.uid}/avatar-${Date.now()}.jpg`);
        await ref.put(blob, { contentType: "image/jpeg" });
        finalUrl = await ref.getDownloadURL();
      } catch (storageError) {
        console.warn("Storage upload unavailable, falling back to compressed profile avatar:", storageError);
      }
    }

    await saveProfilePicture(finalUrl);
    showNotice("Profile picture updated.");
  } catch (error) {
    console.error(error);
    showNotice("Could not update profile picture.");
  } finally {
    $("profilePhotoFile").value = "";
    setProfilePhotoBusy(false);
  }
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
      name: String(currentProfile?.name || "").slice(0, 80),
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
  const previousUid = currentUser?.uid || null;
  currentUser = user;
  if (!user || user.uid !== previousUid) {
    selectedConversationId = null;
    conversationCache.clear();
    if (!user) pendingMessageProduct = null;
    $("chatHeading").textContent = "Select a conversation";
    $("chatMessages").innerHTML = '<p class="empty">Your messages will appear here.</p>';
    $("messageInput").value = "";
    $("messageInput").disabled = true;
    $("sendMessageBtn").disabled = true;
  }
  if (user) {
    const tokenResult = await user.getIdTokenResult().catch(() => null);
    if (!tokenResult?.claims?.email_verified) {
      await user.getIdToken(true).catch(() => null);
    }
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(`campusCartProfile_${user.uid}`) || "null"); } catch {}
    currentProfile = cached || {
      name: user.displayName || user.email,
      role: "buyer",
      photoURL: user.photoURL || ""
    };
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
        const userRef = ccDb.collection("users").doc(user.uid);
        const doc = await safeGetDoc(userRef);
        if (doc.exists) {
          currentProfile = doc.data();
          if (!currentProfile.photoURL && user.photoURL) {
            currentProfile.photoURL = user.photoURL;
          }
          try { localStorage.setItem(profileCacheKey, JSON.stringify(currentProfile)); } catch {}
        } else {
          const fallbackProfile = currentProfile || {
            uid: user.uid,
            name: user.displayName || user.email,
            nickname: "",
            email: user.email || "",
            role: "buyer",
            photoURL: user.photoURL || "",
            links: {}
          };
          currentProfile = fallbackProfile;
          try {
            await userRef.set({
              uid: user.uid,
              name: fallbackProfile.name || user.displayName || user.email || "",
              nickname: fallbackProfile.nickname || "",
              email: user.email || "",
              role: fallbackProfile.role === "seller" ? "seller" : "buyer",
              photoURL: sanitizeImageUrl(fallbackProfile.photoURL || ""),
              links: sanitizeLinksMap(fallbackProfile.links),
              createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
          } catch {}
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
    ownerNickname: currentProfile?.nickname || "",
    ownerPhoto: sanitizeImageUrl(currentProfile?.photoURL || currentUser.photoURL || ""),
    ownerLinks: sanitizeLinksMap(currentProfile?.links),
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
    const tokenResult = await currentUser.getIdTokenResult().catch(() => null);
    if (!tokenResult?.claims?.email_verified) {
      await currentUser.getIdToken(true).catch(() => null);
    }
    await ccDb.collection("products").doc(id).delete();
    if ($("editProductId").value === id) {
      resetProductForm();
    }
    showNotice("Product deleted.");
  } catch (error) {
    console.error("Failed to delete product:", error);
    showNotice(error?.code === "permission-denied"
      ? "Delete blocked by Firestore rules. Publish the updated src/firestore.rules in Firebase Console."
      : "Could not delete product. Check Firestore rules.");
  }
}

function conversationIdFor(a, b) {
  return [a, b].sort().join("_");
}

async function startConversation(product) {
  if (!currentUser) {
    pendingMessageProduct = product;
    openAuth("login");
    showNotice("Log in to message this seller directly.");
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
  const participants = [currentUser.uid, product.ownerId].sort();
  const updatePayload = {
    participantNames: {
      [currentUser.uid]: currentProfile?.name || currentUser.email,
      [product.ownerId]: product.ownerName || "Seller"
    },
    participantPhotos: {
      [currentUser.uid]: sanitizeImageUrl(currentProfile?.photoURL || currentUser.photoURL || ""),
      [product.ownerId]: sanitizeImageUrl(product.ownerPhoto || "")
    },
    productId: String(product.id),
    productName: product.name,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  const data = {
    participants,
    ...updatePayload
  };
  try {
    const tokenResult = await currentUser.getIdTokenResult().catch(() => null);
    if (!tokenResult?.claims?.email_verified) {
      await currentUser.getIdToken(true).catch(() => null);
    }
    const existingSnap = await ccDb.collection("conversations")
      .where("participants", "array-contains", currentUser.uid)
      .get();
    const existingDoc = existingSnap.docs.find(docSnap => {
      const list = docSnap.data()?.participants;
      return docSnap.id === id || (Array.isArray(list) && list.includes(product.ownerId));
    });
    const targetRef = existingDoc ? existingDoc.ref : ccDb.collection("conversations").doc(id);
    const targetId = targetRef.id;
    if (existingDoc) {
      await targetRef.update(updatePayload);
      conversationCache.set(targetId, { id: targetId, ...existingDoc.data(), ...updatePayload });
    } else {
      await targetRef.set(data);
      conversationCache.set(targetId, { id: targetId, ...data });
    }
    selectedConversationId = targetId;
    showView("messages");
    await openConversation(targetId);
    showNotice("Conversation opened.");
  } catch (error) {
    console.error("Failed to start conversation:", error);
    showNotice(error?.code === "permission-denied"
      ? "Permission denied on conversations. Publish src/firestore.rules in Firebase Console."
      : "Could not start conversation. Check Firestore rules.");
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
      docs.forEach(docItem => conversationCache.set(docItem.id, docItem));
      docs.sort((a, b) => timestampValue(b.updatedAt) - timestampValue(a.updatedAt));
      $("conversationList").innerHTML = docs.length ? docs.map(c => {
        const otherId = (c.participants || []).find(uid => uid !== currentUser.uid);
        const otherName = c.participantNames?.[otherId] || "CampusCart user";
        const otherPhoto = sanitizeImageUrl(c.participantPhotos?.[otherId] || "");
        return `<button type="button" class="conversation-item ${selectedConversationId === c.id ? "selected" : ""}" data-conversation="${safeText(c.id)}">
          ${avatarMarkup(otherPhoto, otherName, "", "seller-modal-avatar")}
          <span class="conversation-item-copy">
            <b>${safeText(otherName)}</b>
            <span>${safeText(c.productName || "Product inquiry")}</span>
          </span>
        </button>`;
      }).join("") : '<p class="empty">No conversations yet. Click any seller or product and select Message seller.</p>';

      $("conversationList").querySelectorAll("[data-conversation]").forEach(btn => {
        btn.addEventListener("click", () => {
          selectedConversationId = btn.dataset.conversation;
          updateConversationSelectionUI();
          openConversation(selectedConversationId);
        });
      });

      if (selectedConversationId && docs.some(c => c.id === selectedConversationId) && !unsubscribeMessages) {
        openConversation(selectedConversationId);
      }
    }, error => {
      console.error("Failed to load conversations:", error);
      $("conversationList").innerHTML = '<p class="empty">Unable to load conversations. Check Firestore rules.</p>';
    });
}

async function openConversation(id) {
  if (!currentUser || !id) return;
  if (unsubscribeMessages) {
    unsubscribeMessages();
    unsubscribeMessages = null;
  }
  try {
    let data = conversationCache.get(id) || null;
    if (!data) {
      const conversation = await safeGetDoc(ccDb.collection("conversations").doc(id));
      if (!conversation.exists || selectedConversationId !== id) return;
      data = conversation.data();
      conversationCache.set(id, { id, ...data });
    }
    if (selectedConversationId !== id) return;
    const otherId = (data.participants || []).find(uid => uid !== currentUser.uid);
    const otherName = data.participantNames?.[otherId] || "CampusCart user";
    const otherPhoto = sanitizeImageUrl(data.participantPhotos?.[otherId] || "");
    $("chatHeading").innerHTML = `${avatarMarkup(otherPhoto, otherName, "", "seller-modal-avatar")}<span>${safeText(otherName)} · ${safeText(data.productName || "Product inquiry")}</span>`;
    $("messageInput").disabled = false;
    $("sendMessageBtn").disabled = false;
    $("messageInput").focus();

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
    if (error?.code === "permission-denied") {
      selectedConversationId = null;
      $("chatHeading").textContent = "Select a conversation";
      $("chatMessages").innerHTML = '<p class="empty">Your messages will appear here.</p>';
      $("messageInput").disabled = true;
      $("sendMessageBtn").disabled = true;
    }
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
$("closeSellerModal").addEventListener("click", closeSellerProfile);
sellerModal.addEventListener("click", event => {
  if (event.target === sellerModal) closeSellerProfile();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeProductDetails();
    closeSellerProfile();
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

document.querySelectorAll("[data-theme-choice]").forEach(button => {
  button.addEventListener("click", () => applyTheme(button.dataset.themeChoice));
});
if ($("headerThemeToggle")) {
  $("headerThemeToggle").addEventListener("click", () => {
    applyTheme(activeTheme === "dark" ? "light" : "dark");
  });
}

$("uploadProfilePhotoBtn").addEventListener("click", () => {
  $("profilePhotoFile").click();
});
$("profilePhotoFile").addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (file) handleProfilePhotoFileChange(file);
});
$("saveProfilePhotoUrlBtn").addEventListener("click", async () => {
  const raw = $("profilePhotoUrl").value.trim();
  if (!raw) {
    showNotice("Paste an image URL first or upload a photo.");
    return;
  }
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(raw)) {
    showNotice("Enter a valid https:// image URL.");
    return;
  }
  setProfilePhotoBusy(true);
  try {
    await saveProfilePicture(raw);
    showNotice("Profile picture updated.");
  } catch (error) {
    console.error(error);
    showNotice("Could not save profile picture.");
  } finally {
    setProfilePhotoBusy(false);
  }
});
$("removeProfilePhotoBtn").addEventListener("click", async () => {
  setProfilePhotoBusy(true);
  try {
    await saveProfilePicture("");
    $("profilePhotoUrl").value = "";
    showNotice("Profile picture removed.");
  } catch (error) {
    console.error(error);
    showNotice("Could not remove profile picture.");
  } finally {
    setProfilePhotoBusy(false);
  }
});
$("profileEditForm").addEventListener("submit", saveProfileDetails);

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
populateSocialBadges();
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
