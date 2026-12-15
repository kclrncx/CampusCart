// Products are loaded from Firestore. No sample products are preloaded.
let activeCategory = "All";
const cart = {};
const guestCartKey = "campusCartGuestCart";
let cartReady = false, cartLoadToken = 0, selectedPhotoFile = null, photoPreviewUrl = null;
const peso = amount => "₱" + Number(amount || 0).toFixed(2);
const $ = id => document.getElementById(id);
const productsElement = $("products"), filtersElement = $("filters"), searchElement = $("search");
const drawer = $("drawer"), overlay = $("overlay"), productModal = $("productModal"), modalContent = $("modalContent");
let currentUser = null, currentProfile = null, authMode = "login", liveProducts = [], selectedConversationId = null;
let unsubscribeProducts = null, unsubscribeConversations = null, unsubscribeMessages = null;
let authActionInProgress = false;

function showNotice(message) {
  const toast = $("toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(window.ccToastTimer); window.ccToastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}
function firebaseReady() { return Boolean(window.campusCartFirebaseReady && window.ccAuth && window.ccDb); }
function safeText(value) { return String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[char])); }
function allProducts() { return [...liveProducts]; }
function renderFilters() {
  const categories = ["All", ...new Set(allProducts().map(product => product.category).filter(Boolean))];
  filtersElement.innerHTML = categories.map(category => `<button class="filter ${activeCategory === category ? "active" : ""}" data-category="${safeText(category)}">${safeText(category)}</button>`).join("");
  filtersElement.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => { activeCategory = button.dataset.category; renderFilters(); renderProducts(); }));
}
function renderProducts() {
  const query = searchElement.value.trim().toLowerCase();
  const visible = allProducts().filter(product => {
    const categoryMatch = activeCategory === "All" || product.category === activeCategory;
    const searchMatch = [product.name, product.category, product.description].some(value => String(value || "").toLowerCase().includes(query));
    return categoryMatch && searchMatch;
  });
  productsElement.innerHTML = visible.length ? visible.map(product => `
    <article class="product">
      <button class="product-image-button" data-details="${safeText(product.id)}" aria-label="View ${safeText(product.name)} details"><img class="product-image" src="${safeText(product.image || "https://placehold.co/600x400/e8efe9/536159?text=CampusCart+Product")}" alt="${safeText(product.name)}" loading="lazy" onerror="this.src='https://placehold.co/600x400/e8efe9/536159?text=Product+Image'"></button>
      <div class="product-info"><div class="product-type">${safeText(product.category)}</div><h3>${safeText(product.name)}</h3>
      <div class="product-bottom"><span class="price">${peso(Number(product.price))}</span><button class="add" data-add="${safeText(product.id)}">Add to cart</button></div></div>
    </article>`).join("") : '<div class="empty">No products found. Try another search or category.</div>';
  productsElement.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => addToCart(button.dataset.add)));
  productsElement.querySelectorAll("[data-details]").forEach(button => button.addEventListener("click", () => openProductDetails(button.dataset.details)));
}
function findProduct(id) { return allProducts().find(item => String(item.id) === String(id)); }
function openProductDetails(id) {
  const product = findProduct(id); if (!product) return;
  const sellerAction = product.ownerId && (!currentUser || product.ownerId !== currentUser.uid)
    ? `<button class="secondary-btn" id="messageSellerBtn">Message seller</button>` : "";
  modalContent.innerHTML = `<img class="modal-image" src="${safeText(product.image || "https://placehold.co/700x500/e8efe9/536159?text=Product+Image")}" alt="${safeText(product.name)}" onerror="this.src='https://placehold.co/700x500/e8efe9/536159?text=Product+Image'">
    <div class="modal-details"><div class="product-type">${safeText(product.category)}</div><h2 id="modalTitle">${safeText(product.name)}</h2><div class="modal-price">${peso(Number(product.price))}</div><p>${safeText(product.description)}</p><div class="modal-actions"><button class="primary" id="modalAddToCart">Add to cart</button>${sellerAction}</div><p class="seller-byline">${product.ownerName ? `Seller: ${safeText(product.ownerName)}` : ""}</p></div>`;
  productModal.classList.add("active"); productModal.setAttribute("aria-hidden", "false"); document.body.style.overflow = "hidden";
  $("modalAddToCart").addEventListener("click", () => { addToCart(id); closeProductDetails(); });
  if ($( "messageSellerBtn")) $("messageSellerBtn").addEventListener("click", async () => { await startConversation(product); closeProductDetails(); });
}
function closeProductDetails() { productModal.classList.remove("active"); productModal.setAttribute("aria-hidden", "true"); document.body.style.overflow = ""; }
function writeCart(next) { Object.keys(cart).forEach(id => delete cart[id]); Object.entries(next || {}).forEach(([id, qty]) => { const count = Number(qty); if (Number.isInteger(count) && count > 0) cart[id] = count; }); }
function persistCart() {
  if (!cartReady) return;
  if (!currentUser) { try { localStorage.setItem(guestCartKey, JSON.stringify(cart)); } catch (error) { console.error(error); } return; }
  const uid = currentUser.uid, items = {...cart};
  ccDb.collection("carts").doc(uid).set({items, updatedAt:firebase.firestore.FieldValue.serverTimestamp()})
    .catch(error => { console.error(error); showNotice("Cart could not be saved. Check Firestore rules."); });
}
async function loadCartForUser(user) {
  const token = ++cartLoadToken;
  cartReady = false;
  if (!user) {
    let guest = {};
    try { guest = JSON.parse(localStorage.getItem(guestCartKey) || "{}"); } catch {}
    if (token !== cartLoadToken) return;
    writeCart(guest); cartReady = true; renderCart(); return;
  }
  try {
    const doc = await ccDb.collection("carts").doc(user.uid).get();
    const saved = doc.exists ? (doc.data().items || {}) : {};
    let guest = {};
    try { guest = JSON.parse(localStorage.getItem(guestCartKey) || "{}"); } catch {}
    if (token !== cartLoadToken || currentUser?.uid !== user.uid) return;
    const combined = {...saved};
    Object.entries(guest).forEach(([id, qty]) => { combined[id] = (Number(combined[id]) || 0) + (Number(qty) || 0); });
    writeCart(combined); cartReady = true; renderCart(); persistCart();
    localStorage.removeItem(guestCartKey);
  } catch (error) {
    if (token !== cartLoadToken) return;
    console.error(error); writeCart({}); cartReady = true; renderCart();
    showNotice("Saved cart could not be loaded. Check Firestore rules.");
  }
}
function addToCart(id) { const product = findProduct(id); if (!product) return; cart[id] = (cart[id] || 0) + 1; renderCart(); persistCart(); showNotice("Added to your cart"); }
function renderCart() {
  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
  $("cartCount").textContent = entries.reduce((sum, [, qty]) => sum + qty, 0);
  const cartItems = $("cartItems");
  cartItems.innerHTML = entries.length ? entries.map(([id, qty]) => { const p = findProduct(id); if (!p) return ""; return `<div class="cart-row"><img class="cart-thumb" src="${safeText(p.image || "https://placehold.co/100x100")}" alt=""><div class="cart-row-info"><b>${safeText(p.name)}</b><small>${peso(Number(p.price))} each</small></div><div class="qty"><button data-dec="${safeText(id)}">−</button><span>${qty}</span><button data-inc="${safeText(id)}">+</button></div></div>`; }).join("") : '<p class="empty">Your cart is empty.</p>';
  const total = entries.reduce((sum, [id, qty]) => { const p = findProduct(id); return sum + (p ? Number(p.price) * qty : 0); }, 0); $("cartTotal").textContent = peso(total);
  cartItems.querySelectorAll("[data-dec]").forEach(btn => btn.addEventListener("click", () => { const id = btn.dataset.dec; cart[id]--; if (cart[id] <= 0) delete cart[id]; renderCart(); persistCart(); }));
  cartItems.querySelectorAll("[data-inc]").forEach(btn => btn.addEventListener("click", () => { cart[btn.dataset.inc]++; renderCart(); persistCart(); }));
}
function openCart() { drawer.classList.add("open"); overlay.classList.add("open"); }
function closeCart() { drawer.classList.remove("open"); overlay.classList.remove("open"); }
function showView(view) {
  const home = document.querySelector("main"), footer = document.querySelector("footer");
  home.hidden = view !== "home"; footer.hidden = view !== "home";
  $("sellerView").hidden = view !== "seller"; $("messagesView").hidden = view !== "messages";
  window.scrollTo({top:0, behavior:"smooth"});
  if (view === "seller") renderSellerProducts();
  if (view === "messages") loadConversations();
}
function openAuth(mode = "login") {
  authMode = mode; updateAuthForm(); $("authBackdrop").hidden = false; $("authNote").textContent = firebaseReady() ? "Your account is securely managed by Firebase Authentication." : "Firebase is not configured yet. Add your Firebase web app settings in src/firebase-config.js.";
}
function closeAuth() { $("authBackdrop").hidden = true; }
function updateAuthForm() {
  const registering = authMode === "register";
  $("authTitle").textContent = registering ? "Create your account" : "Login to your account";
  $("authSubmit").textContent = registering ? "Create account" : "Login";
  $("authNameWrap").hidden = !registering; $("authRoleWrap").hidden = !registering;
  $("authName").required = registering; $("authRole").required = registering;
  $("authConfirmPasswordWrap").hidden = !registering;
  $("authConfirmPassword").required = registering;
  $("forgotPassword").hidden = registering;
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
  $("authSwitch").innerHTML = registering ? 'Already registered? <button type="button" id="switchAuthMode">Login</button>' : 'No account yet? <button type="button" id="switchAuthMode">Register</button>';
  $("switchAuthMode").addEventListener("click", () => { authMode = registering ? "login" : "register"; updateAuthForm(); });
}
function togglePassword(button) {
  const input = $(button.dataset.passwordTarget), reveal = input.type === "password";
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
    $("authEmail").reportValidity(); $("authEmail").focus(); return;
  }
  try {
    await ccAuth.sendPasswordResetEmail(email);
    $("authNote").textContent = "If an account exists for this email, a password reset link has been sent.";
  } catch (error) {
    if (error.code === "auth/invalid-email") $("authNote").textContent = "Enter a valid email address first.";
    else if (error.code === "auth/unauthorized-domain") $("authNote").textContent = "Add this website's domain to Firebase Authentication's authorized domains.";
    else if (error.code === "auth/too-many-requests") $("authNote").textContent = "Too many requests. Wait a little before trying again.";
    else { console.error(error); $("authNote").textContent = "We couldn't send the reset link. Check your Firebase Authentication setup and try again."; }
  }
}
async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!firebaseReady()) { showNotice("Add your Firebase configuration first."); return; }

  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  let loginSucceeded = false;
  $("authSubmit").disabled = true;
  authActionInProgress = true;

  try {
    if (authMode === "register") {
      const name = $("authName").value.trim();
      const role = $("authRole").value;
      const confirmPassword = $("authConfirmPassword").value;

      if (!name) { $("authNote").textContent = "Enter your full name."; return; }
      if (password.length < 8) { $("authNote").textContent = "Use a password with at least 8 characters."; return; }
      if (password !== confirmPassword) { $("authNote").textContent = "The passwords do not match."; return; }

      const credential = await ccAuth.createUserWithEmailAndPassword(email, password);
      let verificationError = null, profileError = null;
      try { await credential.user.sendEmailVerification(); }
      catch (error) { verificationError = error; console.error("Verification email failed:", error); }
      try {
        await ccDb.collection("users").doc(credential.user.uid).set({
          uid: credential.user.uid,
          name,
          email,
          role,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      } catch (error) { profileError = error; console.error("User profile save failed:", error); }
      await ccAuth.signOut();
      if (verificationError || profileError) {
        const issues = [];
        if (verificationError) issues.push(verificationEmailErrorMessage(verificationError));
        if (profileError) issues.push("The account was created, but its Firestore profile could not be saved. Publish campus-cart/src/firestore.rules to campuscart-21f9b.");
        $("authNote").textContent = `The account was created. ${issues.join(" ")}`;
        showNotice(verificationError ? "Account created, but verification email could not be sent." : "Account created, but profile save failed.");
        return;
      }
      authMode = "login";
      updateAuthForm();
      $("authEmail").value = email;
      $("authPassword").value = "";
      $("authNote").textContent = `Verification email sent to ${email}. Check your inbox and spam folder, verify the address, then log in here.`;
      showNotice("Verification email sent. Check your inbox.");
    } else {
      const credential = await ccAuth.signInWithEmailAndPassword(email, password);
      await credential.user.reload();

      if (!credential.user.emailVerified) {
        let verificationError = null;
        try { await credential.user.sendEmailVerification(); }
        catch (error) { verificationError = error; console.error("Verification email resend failed:", error); }
        await ccAuth.signOut();
        $("authNote").textContent = verificationError
          ? verificationEmailErrorMessage(verificationError)
          : "Your email is not verified. A new verification link was sent; check your inbox and spam folder, verify it, then log in again.";
        showNotice(verificationError ? "Could not send verification email." : "Verification email sent. Check your inbox.");
        return;
      }

      loginSucceeded = true;
      closeAuth();
      $("authForm").reset();
    }
  } catch (error) {
    $("authNote").textContent = authErrorMessage(error);
  } finally {
    $("authSubmit").disabled = false;
    authActionInProgress = false;
    await handleAuthState(ccAuth.currentUser);
  }
  if (loginSucceeded && currentUser) {
    if (currentProfile?.role === "seller") {
      showView("seller");
      showNotice("Welcome back. Your seller dashboard is open.");
    } else {
      showView("home");
      showNotice("Welcome back.");
    }
  }
}
function authErrorMessage(error) {
  if (authMode === "register" && error.code === "auth/invalid-credential") {
    return "Firebase rejected the registration request. Check the browser console and confirm the web app config matches campuscart-21f9b.";
  }
  const messages = {"auth/email-already-in-use":"This email is already registered. Try logging in.","auth/invalid-email":"Please enter a valid email address.","auth/weak-password":"Use a password with at least 8 characters.","auth/user-not-found":"No account was found for this email.","auth/wrong-password":"Email or password is incorrect.","auth/invalid-credential":"Email or password is incorrect.","auth/too-many-requests":"Too many attempts. Please try again later.","auth/operation-not-allowed":"Enable Email/Password sign-in in Firebase Authentication.","auth/unauthorized-domain":"Add this site to the authorized domains in this Firebase project."};
  return messages[error.code] || error.message || "Something went wrong. Please try again.";
}
function verificationEmailErrorMessage(error) {
  if (error.code === "auth/unauthorized-domain") return "Add this website's domain to Firebase Authentication > Settings > Authorized domains, then try logging in to resend the link.";
  if (error.code === "auth/too-many-requests") return "Firebase is temporarily limiting verification emails. Wait before requesting another one.";
  if (error.code === "auth/invalid-credential" || error.code === "auth/invalid-user-token") return "Firebase created the account but rejected the verification request. Try logging in with this new account to resend the verification link.";
  return `Firebase could not send the verification email (${error.code || "unknown error"}). Check the browser console, then try logging in to resend it.`;
}
function updateAccountUI() {
  $("accountNav").textContent = currentUser ? "My Account" : "Login / Register";
  $("sellerNav").hidden = !currentUser || currentProfile?.role !== "seller";
  $("messagesNav").textContent = currentUser ? "Messages" : "Messages (login)";
}
async function openAccountPanel() {
  if (!currentUser) { openAuth("login"); return; }
  showAccountSection("overview");
  $("accountPanelName").textContent = currentProfile?.name || "CampusCart member";
  $("accountPanelEmail").textContent = currentUser.email || "";
  $("accountPanelRole").textContent = currentProfile?.role === "seller" ? "Seller" : "Buyer / Student";
  $("accountPanelVerification").textContent = currentUser.emailVerified ? "Email verified" : "Email not verified";
  $("accountPanel").classList.add("open");
  $("accountPanel").setAttribute("aria-hidden", "false");
  $("accountPanel").inert = false;
  $("accountPanelBackdrop").hidden = false;
  document.body.style.overflow = "hidden";
  await loadAccountRemovalRequest();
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
  $("requestAccountRemoval").disabled = true;
  $("accountRemovalStatus").textContent = "Checking request status…";
  try {
    const doc = await ccDb.collection("accountDeletionRequests").doc(currentUser.uid).get();
    const pending = doc.exists && doc.data().status === "pending";
    $("accountRemovalStatus").textContent = pending ? "A removal request is already pending review." : "No removal request has been submitted.";
    $("requestAccountRemoval").disabled = pending;
  } catch (error) {
    console.error(error);
    $("accountRemovalStatus").textContent = "Could not check status. Confirm the latest Firestore rules are published.";
    $("requestAccountRemoval").disabled = false;
  }
}
async function submitAccountRemovalRequest() {
  if (!currentUser || !firebaseReady()) return;
  if (!confirm("Submit a request to remove your CampusCart account? Your account will remain active until someone reviews it.")) return;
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
  currentUser = user; currentProfile = null;
  if (unsubscribeProducts) unsubscribeProducts(); unsubscribeProducts = null;
  if (unsubscribeConversations) unsubscribeConversations(); unsubscribeConversations = null;
  if (unsubscribeMessages) unsubscribeMessages(); unsubscribeMessages = null;
  await loadCartForUser(user);
  if (user && firebaseReady()) {
    try {
      const doc = await ccDb.collection("users").doc(user.uid).get();
      currentProfile = doc.exists ? doc.data() : {name:user.email, role:"buyer"};
      if (!doc.exists) showNotice("No CampusCart role profile was found. This account is being treated as Buyer / Student.");
    }
    catch (error) { console.error(error); showNotice("Could not load your CampusCart role profile. Publish the current Firestore rules and try again."); }
  }
  if (firebaseReady()) subscribeProducts();
  else { liveProducts = []; renderFilters(); renderProducts(); }
  updateAccountUI(); renderCart();
}
function subscribeProducts() {
  if (!firebaseReady()) return;
  unsubscribeProducts = ccDb.collection("products").onSnapshot(snapshot => {
    liveProducts = snapshot.docs.map(doc => ({ id:doc.id, ...doc.data() })); renderFilters(); renderProducts(); renderCart();
  }, error => { console.error(error); showNotice("Could not load seller products. Check Firestore rules."); });
}
function requireSeller() {
  if (!currentUser) { openAuth("login"); showNotice("Please log in as a seller first."); return false; }
  if (currentProfile?.role !== "seller") { showNotice("This page is only available to seller accounts."); return false; }
  return true;
}
function renderSellerProducts() {
  if (!currentUser || currentProfile?.role !== "seller") return;
  const mine = liveProducts.filter(product => product.ownerId === currentUser.uid);
  $("sellerStats").innerHTML = `<div class="stat-card"><span>Listed products</span><b>${mine.length}</b></div><div class="stat-card"><span>Account</span><b>${safeText(currentProfile.name || "Seller")}</b></div>`;
  $("sellerProducts").innerHTML = mine.length ? mine.map(p => `<article class="seller-product"><img src="${safeText(p.image || "https://placehold.co/100x100")}" alt=""><div class="seller-product-info"><b>${safeText(p.name)}</b><span>${safeText(p.category)} · ${peso(Number(p.price))}</span></div><button class="secondary-btn" data-edit="${safeText(p.id)}">Edit</button><button class="danger-btn" data-delete="${safeText(p.id)}">Delete</button></article>`).join("") : '<p class="empty">You have not listed any products yet. Use the form above to add your first product.</p>';
  $("sellerProducts").querySelectorAll("[data-edit]").forEach(btn => btn.addEventListener("click", () => editProduct(btn.dataset.edit)));
  $("sellerProducts").querySelectorAll("[data-delete]").forEach(btn => btn.addEventListener("click", () => deleteProduct(btn.dataset.delete)));
}
function editProduct(id) {
  const p = liveProducts.find(item => item.id === id && item.ownerId === currentUser?.uid); if (!p) return;
  $("editProductId").value = p.id; $("productName").value = p.name || ""; $("productCategory").value = p.category || "Books"; $("productPrice").value = p.price || ""; $("productImage").value = p.image || ""; $("productDescription").value = p.description || "";
  clearSelectedPhoto();
  if (p.image) { $("photoPreview").src = p.image; $("photoPreviewWrap").hidden = false; }
  $("productFormTitle").textContent = "Edit product"; $("saveProductBtn").textContent = "Update product"; $("cancelEditProduct").hidden = false; $("productForm").scrollIntoView({behavior:"smooth"});
}
function clearSelectedPhoto() { selectedPhotoFile = null; $("productPhotoFile").value = ""; if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl); photoPreviewUrl = null; }
function resetProductForm() { $("productForm").reset(); clearSelectedPhoto(); $("photoPreviewWrap").hidden = true; $("editProductId").value = ""; $("productFormTitle").textContent = "Add a product"; $("saveProductBtn").textContent = "Save product"; $("cancelEditProduct").hidden = true; }
async function saveProduct(event) {
  event.preventDefault(); if (!requireSeller() || !firebaseReady()) return;
  const id = $("editProductId").value;
  const data = { name:$("productName").value.trim(), category:$("productCategory").value, price:Number($("productPrice").value), image:$("productImage").value.trim(), description:$("productDescription").value.trim(), ownerId:currentUser.uid, ownerName:currentProfile.name || currentUser.email, updatedAt:firebase.firestore.FieldValue.serverTimestamp() };
  if (!data.name || !data.description || !Number.isFinite(data.price) || data.price <= 0) { showNotice("Please enter valid product details."); return; }
  try {
    if (selectedPhotoFile) {
      if (!window.ccStorage) throw new Error("Firebase Storage is not initialized.");
      const imageRef = ccStorage.ref(`product-images/${currentUser.uid}/${Date.now()}-${crypto.randomUUID()}-${selectedPhotoFile.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`);
      await imageRef.put(selectedPhotoFile, {contentType:selectedPhotoFile.type});
      data.image = await imageRef.getDownloadURL();
      data.imagePath = imageRef.fullPath;
    }
    if (id) await ccDb.collection("products").doc(id).update(data);
    else await ccDb.collection("products").add({...data, createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    resetProductForm(); showNotice(id ? "Product updated." : "Product published.");
  } catch (error) { console.error(error); showNotice("Could not save product. Check Firestore rules."); }
}
async function deleteProduct(id) {
  if (!requireSeller() || !confirm("Delete this product listing?")) return;
  try { await ccDb.collection("products").doc(id).delete(); showNotice("Product deleted."); }
  catch (error) { console.error(error); showNotice("Could not delete product. Check Firestore rules."); }
}
function conversationIdFor(a, b) { return [a,b].sort().join("_"); }
async function startConversation(product) {
  if (!currentUser) { openAuth("login"); showNotice("Log in before messaging a seller."); return; }
  if (!product.ownerId) { showNotice("This product has no seller account attached."); return; }
  if (product.ownerId === currentUser.uid) { showNotice("This is your own product listing."); return; }
  if (!firebaseReady()) return;
  const id = conversationIdFor(currentUser.uid, product.ownerId);
  const participants = [currentUser.uid, product.ownerId];
  const data = { participants, participantNames: { [currentUser.uid]:currentProfile?.name || currentUser.email, [product.ownerId]:product.ownerName || "Seller" }, productId:String(product.id), productName:product.name, updatedAt:firebase.firestore.FieldValue.serverTimestamp() };
  try {
    await ccDb.collection("conversations").doc(id).set(data, {merge:true});
    selectedConversationId = id; showView("messages"); showNotice("Conversation opened.");
  } catch (error) { console.error(error); showNotice("Could not start conversation. Check Firestore rules."); }
}
function loadConversations() {
  if (!currentUser || !firebaseReady()) { $("conversationList").innerHTML = '<p class="empty">Log in to view your conversations.</p>'; return; }
  if (unsubscribeConversations) unsubscribeConversations();
  unsubscribeConversations = ccDb.collection("conversations").where("participants", "array-contains", currentUser.uid).onSnapshot(snapshot => {
    const docs = snapshot.docs.map(doc => ({id:doc.id,...doc.data()}));
    $("conversationList").innerHTML = docs.length ? docs.map(c => {
      const otherId = (c.participants || []).find(uid => uid !== currentUser.uid);
      const otherName = c.participantNames?.[otherId] || "CampusCart user";
      return `<button class="conversation-item ${selectedConversationId === c.id ? "selected" : ""}" data-conversation="${safeText(c.id)}"><b>${safeText(otherName)}</b><span>${safeText(c.productName || "Product inquiry")}</span></button>`;
    }).join("") : '<p class="empty">No conversations yet. Open a seller-listed product and select Message seller.</p>';
    $("conversationList").querySelectorAll("[data-conversation]").forEach(btn => btn.addEventListener("click", () => { selectedConversationId = btn.dataset.conversation; loadConversations(); openConversation(selectedConversationId); }));
    if (selectedConversationId && docs.some(c => c.id === selectedConversationId)) openConversation(selectedConversationId);
  }, error => { console.error(error); $("conversationList").innerHTML = '<p class="empty">Unable to load conversations. Check Firestore rules.</p>'; });
}
async function openConversation(id) {
  if (unsubscribeMessages) unsubscribeMessages();
  const conversation = await ccDb.collection("conversations").doc(id).get(); if (!conversation.exists) return;
  const data = conversation.data(), otherId = data.participants.find(uid => uid !== currentUser.uid);
  $("chatHeading").textContent = `${data.participantNames?.[otherId] || "CampusCart user"} · ${data.productName || "Product inquiry"}`;
  $("messageInput").disabled = false; $("sendMessageBtn").disabled = false;
  unsubscribeMessages = ccDb.collection("conversations").doc(id).collection("messages").orderBy("createdAt", "asc").onSnapshot(snapshot => {
    const msgs = snapshot.docs.map(doc => doc.data());
    $("chatMessages").innerHTML = msgs.length ? msgs.map(m => `<div class="message-bubble ${m.senderId === currentUser.uid ? "mine" : "theirs"}"><p>${safeText(m.text)}</p><small>${m.createdAt?.toDate ? m.createdAt.toDate().toLocaleString() : "Sending..."}</small></div>`).join("") : '<p class="empty">Say hello and ask about this product.</p>';
    $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
  }, error => { console.error(error); showNotice("Could not load messages. Check Firestore rules."); });
}
async function sendMessage(event) {
  event.preventDefault(); const text = $("messageInput").value.trim(); if (!text || !selectedConversationId || !currentUser) return;
  $("sendMessageBtn").disabled = true;
  try {
    const ref = ccDb.collection("conversations").doc(selectedConversationId);
    await ref.collection("messages").add({text, senderId:currentUser.uid, createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    await ref.update({updatedAt:firebase.firestore.FieldValue.serverTimestamp()}); $("messageInput").value = "";
  } catch (error) { console.error(error); showNotice("Message could not be sent. Check Firestore rules."); }
  finally { $("sendMessageBtn").disabled = false; }
}

// Navigation and form events
document.getElementById("openCart").addEventListener("click", openCart);
document.getElementById("closeCart").addEventListener("click", closeCart);
overlay.addEventListener("click", closeCart);
searchElement.addEventListener("input", renderProducts);
document.getElementById("checkout").addEventListener("click", () => showNotice("Demo only — checkout and payments are not connected."));
$("productPhotoFile").addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { showNotice("Choose an image file."); event.target.value = ""; return; }
  if (file.size >= 5 * 1024 * 1024) { showNotice("Choose an image smaller than 5 MB."); event.target.value = ""; return; }
  clearSelectedPhoto(); selectedPhotoFile = file; photoPreviewUrl = URL.createObjectURL(file);
  $("photoPreview").src = photoPreviewUrl; $("photoPreviewWrap").hidden = false;
});
$("clearPhoto").addEventListener("click", () => { clearSelectedPhoto(); $("photoPreviewWrap").hidden = true; });
document.getElementById("year").textContent = new Date().getFullYear();
document.getElementById("closeProductModal").addEventListener("click", closeProductDetails);
productModal.addEventListener("click", event => { if (event.target === productModal) closeProductDetails(); });
document.addEventListener("keydown", event => { if (event.key === "Escape") { closeProductDetails(); closeCart(); closeAuth(); closeAccountPanel(); } });
$("accountNav").addEventListener("click", () => { if (currentUser) openAccountPanel(); else openAuth("login"); });
$("messagesNav").addEventListener("click", () => { if (!currentUser) openAuth("login"); else showView("messages"); });
$("sellerNav").addEventListener("click", () => { if (requireSeller()) showView("seller"); });
$("backHomeFromSeller").addEventListener("click", () => showView("home"));
$("backHomeFromMessages").addEventListener("click", () => showView("home"));
$("authForm").addEventListener("submit", handleAuthSubmit);
$("closeAuth").addEventListener("click", closeAuth);
$("authBackdrop").addEventListener("click", event => { if (event.target === $("authBackdrop")) closeAuth(); });
$("productForm").addEventListener("submit", saveProduct);
$("cancelEditProduct").addEventListener("click", resetProductForm);
$("messageForm").addEventListener("submit", sendMessage);
document.querySelectorAll(".password-toggle").forEach(button => button.addEventListener("click", () => togglePassword(button)));
$("forgotPassword").addEventListener("click", () => sendPasswordReset($("authEmail").value.trim()));
$("closeAccountPanel").addEventListener("click", closeAccountPanel);
$("accountPanelBackdrop").addEventListener("click", closeAccountPanel);
document.querySelectorAll("[data-account-section]").forEach(button => button.addEventListener("click", () => showAccountSection(button.dataset.accountSection)));
$("accountResetPassword").addEventListener("click", async () => {
  if (!currentUser?.email) return;
  try {
    await ccAuth.sendPasswordResetEmail(currentUser.email);
    showNotice("Password reset email sent.");
  } catch (error) {
    console.error(error);
    showNotice(error.code === "auth/too-many-requests" ? "Too many requests. Wait before trying again." : "Could not send reset email. Check your Firebase Authentication setup.");
  }
});
$("requestAccountRemoval").addEventListener("click", submitAccountRemovalRequest);
$("accountLogout").addEventListener("click", async () => { closeAccountPanel(); await ccAuth.signOut(); });

const revealObserver = new IntersectionObserver(entries => { entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add("in"); revealObserver.unobserve(entry.target); } }); }, {threshold:0.12});
document.querySelectorAll(".reveal").forEach(element => revealObserver.observe(element));
renderFilters(); renderProducts(); renderCart(); updateAccountUI();
if (firebaseReady()) ccAuth.onAuthStateChanged(handleAuthState);
else {
  $("authNote").textContent = "Firebase setup required: edit src/firebase-config.js and enable Email/Password Authentication.";
  loadCartForUser(null);
}
