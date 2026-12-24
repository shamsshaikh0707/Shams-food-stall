/* ============================================================
   SHAMS RESTAURANT — homepage
   Menu, search, category filters, product detail, cart drawer.
   Cart persists in localStorage under "shamsCart" (unchanged).
   ============================================================ */

"use strict";

/* ---------- pure helpers (also unit-tested in Node) ---------- */

function inferCategory(product) {
    if (product && product.category && String(product.category).trim()) {
        return String(product.category).trim();
    }
    const name = String((product && product.name) || "").toLowerCase();
    if (name.includes("biryani")) return "Biryani";
    if (name.includes("burger")) return "Burgers";
    if (name.includes("roll") || name.includes("shawarma")) return "Rolls & Shawarma";
    if (name.includes("fries") || name.includes("fry")) return "Sides";
    if (name.includes("drink") || name.includes("juice") || name.includes("soda") || name.includes("shake")) return "Drinks";
    if (name.includes("pizza")) return "Pizza";
    return "Menu";
}

function foodEmoji(product) {
    const name = String((product && product.name) || "").toLowerCase();
    if (name.includes("biryani")) return "🍛";
    if (name.includes("burger")) return "🍔";
    if (name.includes("shawarma")) return "🌯";
    if (name.includes("roll")) return "🌯";
    if (name.includes("fries")) return "🍟";
    if (name.includes("drink") || name.includes("juice") || name.includes("soda")) return "🥤";
    if (name.includes("pizza")) return "🍕";
    if (name.includes("chicken")) return "🍗";
    return "🍽️";
}

function cartTotals(cart) {
    let count = 0;
    let subtotal = 0;
    (cart || []).forEach(function (item) {
        const qty = Number(item.quantity) || 0;
        count += qty;
        subtotal += (Number(item.price) || 0) * qty;
    });
    return { count: count, subtotal: Math.round(subtotal * 100) / 100 };
}

function filterProducts(products, searchTerm, category) {
    const term = String(searchTerm || "").trim().toLowerCase();
    return (products || []).filter(function (product) {
        const matchesSearch = !term ||
            String(product.name || "").toLowerCase().includes(term) ||
            String(product.description || "").toLowerCase().includes(term);
        const matchesCategory = !category || category === "All" || inferCategory(product) === category;
        return matchesSearch && matchesCategory;
    });
}

function formatPrice(value) {
    const number = Number(value) || 0;
    return "₹" + (Number.isInteger(number) ? number : number.toFixed(2));
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = { inferCategory, foodEmoji, cartTotals, filterProducts, formatPrice };
}

/* ---------- browser app ---------- */

if (typeof document !== "undefined") {
    const API_PRODUCTS = "/api/products";
    const API_STORE = "/api/store-status";
    const CART_KEY = "shamsCart";

    let allProducts = [];
    let cart = [];
    let storeOpen = true;
    let activeCategory = "All";
    let modalProduct = null;
    let modalQty = 1;
    let lastFocused = null;

    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }

    /* ----- cart storage ----- */
    function saveCart() {
        try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* storage unavailable */ }
    }
    function loadCart() {
        try {
            const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
            cart = Array.isArray(saved) ? saved.filter((i) => i && i._id && Number(i.quantity) > 0) : [];
        } catch (e) { cart = []; }
        updateCartUI(false);
    }

    function updateCartUI(pop) {
        const totals = cartTotals(cart);
        const badge = $("cart-count");
        badge.textContent = totals.count;
        if (pop) {
            badge.classList.remove("pop");
            void badge.offsetWidth;
            badge.classList.add("pop");
        }
        renderCartDrawer(totals);
    }

    function addToCart(productId, quantity) {
        if (!storeOpen) { showToast("Sorry, we're closed right now.", true); return; }
        const product = allProducts.find((p) => String(p._id) === String(productId));
        if (!product) return;
        const qty = Math.max(1, Number(quantity) || 1);
        const existing = cart.find((i) => String(i._id) === String(product._id));
        if (existing) existing.quantity = Math.min(50, existing.quantity + qty);
        else cart.push({ _id: product._id, name: product.name, price: product.price, image: product.image || "", quantity: qty });
        saveCart();
        updateCartUI(true);
        showToast(product.name + " added to cart 🛒");
    }

    function changeQty(index, delta) {
        if (!cart[index]) return;
        cart[index].quantity += delta;
        if (cart[index].quantity < 1) cart.splice(index, 1);
        if (cart[index] && cart[index].quantity > 50) cart[index].quantity = 50;
        saveCart();
        updateCartUI(false);
    }

    function removeItem(index) {
        cart.splice(index, 1);
        saveCart();
        updateCartUI(false);
    }

    /* ----- toast ----- */
    function showToast(message, isError) {
        const old = document.querySelector(".toast");
        if (old) old.remove();
        const toast = document.createElement("div");
        toast.className = "toast" + (isError ? " error" : "");
        toast.setAttribute("role", "status");
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 2400);
    }

    /* ----- store status ----- */
    function applyStoreState() {
        document.body.classList.toggle("is-closed", !storeOpen);
        const text = storeOpen ? "Open now · Taking orders" : "Closed right now";
        ["status-text", "contact-status-text", "footer-status-text"].forEach((id) => {
            const el = $(id);
            if (el) el.textContent = text;
        });
        renderAllProducts();
        updateCartUI(false);
    }

    async function loadStoreStatus(firstLoad) {
        try {
            const response = await fetch(API_STORE, { cache: "no-store" });
            if (!response.ok) return;
            const data = await response.json();
            const nowOpen = data.isOpen !== false;
            if (firstLoad || nowOpen !== storeOpen) {
                storeOpen = nowOpen;
                applyStoreState();
            }
        } catch (e) {
            /* Server still refuses orders while closed; don't block browsing. */
            const el = $("status-text");
            if (el && firstLoad) el.textContent = "Welcome!";
        }
    }

    /* ----- product rendering ----- */
    function mediaHtml(product, featured) {
        const chip = featured ? '<span class="featured-chip">★ Featured</span>' : "";
        if (product.image) {
            return chip +
                '<img src="' + escapeHtml(product.image) + '" alt="' + escapeHtml(product.name) + '" loading="lazy" ' +
                'onerror="this.outerHTML=window.__noImage(\'' + escapeHtml(foodEmoji(product)) + '\')">' +
                '<span class="price-chip">' + formatPrice(product.price) + "</span>";
        }
        return chip + window.__noImage(foodEmoji(product)) +
            '<span class="price-chip">' + formatPrice(product.price) + "</span>";
    }
    window.__noImage = function (emoji) {
        return '<span class="no-image" aria-hidden="true"><span class="emoji">' + emoji + "</span><small>Photo coming soon</small></span>";
    };

    function vegDot(product) {
        if (product.isVeg === true) return '<span class="veg-dot" title="Vegetarian" aria-label="Vegetarian"></span>';
        if (product.isVeg === false) return '<span class="veg-dot nonveg" title="Non-vegetarian" aria-label="Non-vegetarian"></span>';
        return "";
    }

    function cardHtml(product, featured) {
        return '<article class="food-card reveal visible">' +
            '<button type="button" class="card-media" data-open-product="' + escapeHtml(product._id) + '" aria-label="View ' + escapeHtml(product.name) + '">' +
                mediaHtml(product, featured) +
            "</button>" +
            '<div class="card-body">' +
                '<div class="card-title-row">' +
                    '<button type="button" class="card-title" data-open-product="' + escapeHtml(product._id) + '">' + escapeHtml(product.name) + "</button>" +
                    vegDot(product) +
                "</div>" +
                (product.description ? '<p class="card-desc">' + escapeHtml(product.description) + "</p>" : "") +
                '<div class="card-cat">' + escapeHtml(inferCategory(product)) + "</div>" +
                '<div class="card-foot">' +
                    '<span class="card-price">' + formatPrice(product.price) + "</span>" +
                    '<button type="button" class="btn btn-primary add-btn" data-add="' + escapeHtml(product._id) + '"' + (storeOpen ? "" : " disabled") + ">" +
                        (storeOpen ? "Add to Cart" : "Closed") +
                    "</button>" +
                "</div>" +
            "</div>" +
        "</article>";
    }

    function bindCardButtons(container) {
        container.querySelectorAll("[data-add]").forEach((btn) =>
            btn.addEventListener("click", () => addToCart(btn.getAttribute("data-add"), 1)));
        container.querySelectorAll("[data-open-product]").forEach((btn) =>
            btn.addEventListener("click", () => openProduct(btn.getAttribute("data-open-product"))));
    }

    function renderFeatured() {
        const box = $("featured-container");
        if (!allProducts.length) {
            box.innerHTML = '<div class="state-box"><span class="emoji">🍽️</span><h3>Menu coming soon</h3><p>Our dishes will appear here shortly.</p></div>';
            return;
        }
        let featured = allProducts.filter((p) => p.featured);
        if (!featured.length) featured = allProducts.slice(0, 3);
        box.innerHTML = featured.slice(0, 6).map((p) => cardHtml(p, true)).join("");
        bindCardButtons(box);
    }

    function renderCategories() {
        const categories = ["All"];
        allProducts.forEach((p) => {
            const c = inferCategory(p);
            if (!categories.includes(c)) categories.push(c);
        });
        if (!categories.includes(activeCategory)) activeCategory = "All";
        $("category-chips").innerHTML = categories.map((c) =>
            '<button type="button" class="chip' + (c === activeCategory ? " active" : "") + '" data-category="' + escapeHtml(c) + '" aria-pressed="' + (c === activeCategory) + '">' + escapeHtml(c) + "</button>"
        ).join("");
        $("category-chips").querySelectorAll("[data-category]").forEach((chip) =>
            chip.addEventListener("click", () => {
                activeCategory = chip.getAttribute("data-category");
                renderCategories();
                renderMenu();
            }));
    }

    function renderMenu() {
        const box = $("products-container");
        const search = $("product-search").value;
        const products = filterProducts(allProducts, search, activeCategory);
        $("search-result").textContent = products.length === 0
            ? "No matching dishes found."
            : products.length + (products.length === 1 ? " dish" : " dishes") +
              (activeCategory !== "All" ? " in " + activeCategory : " available");
        if (!products.length) {
            box.innerHTML = '<div class="state-box"><span class="emoji">🔍</span><h3>No dishes found</h3><p>Try a different search or category.</p></div>';
            return;
        }
        box.innerHTML = products.map((p) => cardHtml(p, Boolean(p.featured))).join("");
        bindCardButtons(box);
    }

    function renderHeroAndAbout() {
        const withImage = allProducts.filter((p) => p.image);
        const heroPick = withImage.find((p) => p.featured) || withImage[0];
        if (heroPick) {
            $("hero-visual").innerHTML =
                '<div class="hero-arch"><img src="' + escapeHtml(heroPick.image) + '" alt="' + escapeHtml(heroPick.name) + ' at Shams Restaurant"></div>' +
                '<div class="hero-badge">' + escapeHtml(heroPick.name) + " · " + formatPrice(heroPick.price) +
                "<small>Order fresh today</small></div>";
        }
        if (withImage.length >= 2) {
            $("about-visual").innerHTML = '<div class="about-collage">' +
                withImage.slice(0, 3).map((p) =>
                    '<figure><img src="' + escapeHtml(p.image) + '" alt="' + escapeHtml(p.name) + '" loading="lazy"></figure>').join("") +
                "</div>";
        }
    }

    function renderGallery() {
        const box = $("gallery-container");
        const withImage = allProducts.filter((p) => p.image);
        if (!withImage.length) {
            box.innerHTML = '<div class="state-box" style="grid-column:1/-1"><span class="emoji">📸</span>' +
                "<h3>Photos coming soon</h3><p>Food photos will appear here as soon as dish images are added in the admin panel.</p></div>";
            return;
        }
        box.innerHTML = withImage.map((p, i) =>
            '<button type="button" class="gallery-item" data-gallery="' + i + '" aria-label="Enlarge photo of ' + escapeHtml(p.name) + '">' +
            '<img src="' + escapeHtml(p.image) + '" alt="' + escapeHtml(p.name) + '" loading="lazy"></button>'
        ).join("");
        box.querySelectorAll("[data-gallery]").forEach((btn) =>
            btn.addEventListener("click", () => openLightbox(withImage[Number(btn.getAttribute("data-gallery"))])));
    }

    function renderAllProducts() {
        if (!allProducts.length && !$("products-container").dataset.loaded) return;
        renderFeatured();
        renderCategories();
        renderMenu();
        renderHeroAndAbout();
        renderGallery();
    }

    async function loadProducts() {
        const box = $("products-container");
        try {
            const response = await fetch(API_PRODUCTS);
            if (!response.ok) throw new Error("Failed to load products");
            const products = await response.json();
            allProducts = (Array.isArray(products) ? products : []).filter((p) => p.available);
            box.dataset.loaded = "1";
            renderAllProducts();
        } catch (e) {
            box.dataset.loaded = "1";
            box.innerHTML = '<div class="state-box"><span class="emoji">⚠️</span><h3>Could not load the menu</h3>' +
                "<p>Please check your connection and try again.</p>" +
                '<p style="margin-top:16px"><button type="button" class="btn btn-primary" id="retry-menu">Retry</button></p></div>';
            $("featured-container").innerHTML = "";
            const retry = $("retry-menu");
            if (retry) retry.addEventListener("click", loadProducts);
        }
    }

    /* ----- product modal ----- */
    function openProduct(productId) {
        const product = allProducts.find((p) => String(p._id) === String(productId));
        if (!product) return;
        modalProduct = product;
        modalQty = 1;
        lastFocused = document.activeElement;
        $("modal-media").innerHTML = product.image
            ? '<img src="' + escapeHtml(product.image) + '" alt="' + escapeHtml(product.name) + '">'
            : window.__noImage(foodEmoji(product));
        $("modal-category").textContent = inferCategory(product);
        $("modal-title").innerHTML = escapeHtml(product.name) + " " + vegDot(product);
        $("modal-desc").textContent = product.description || "Freshly prepared at Shams Restaurant, made to order.";
        $("modal-price").textContent = formatPrice(product.price);
        updateModalQty();
        const addBtn = $("modal-add");
        addBtn.disabled = !storeOpen;
        addBtn.textContent = storeOpen ? "Add to Cart" : "Restaurant Closed";
        $("product-modal").classList.add("open");
        document.body.style.overflow = "hidden";
        $("modal-close").focus();
    }
    function updateModalQty() {
        $("modal-qty-value").textContent = modalQty;
        if (modalProduct && storeOpen) {
            $("modal-add").textContent = "Add " + modalQty + " · " + formatPrice(modalProduct.price * modalQty);
        }
    }
    function closeProduct() {
        $("product-modal").classList.remove("open");
        document.body.style.overflow = "";
        if (lastFocused) lastFocused.focus();
    }

    /* ----- lightbox ----- */
    function openLightbox(product) {
        lastFocused = document.activeElement;
        $("lightbox-img").src = product.image;
        $("lightbox-img").alt = product.name;
        $("lightbox-cap").textContent = product.name + " · " + formatPrice(product.price);
        $("lightbox").classList.add("open");
        document.body.style.overflow = "hidden";
        $("lightbox-close").focus();
    }
    function closeLightbox() {
        $("lightbox").classList.remove("open");
        document.body.style.overflow = "";
        if (lastFocused) lastFocused.focus();
    }

    /* ----- cart drawer ----- */
    function renderCartDrawer(totals) {
        const box = $("cart-container");
        const checkoutBtn = $("checkout-btn");
        $("cart-total").textContent = formatPrice(totals.subtotal);
        if (!cart.length) {
            box.innerHTML = '<div class="empty-cart"><span class="emoji">🛒</span><h3>Your cart is empty</h3>' +
                "<p>Add something delicious from the menu.</p></div>";
            checkoutBtn.disabled = true;
            checkoutBtn.textContent = "Checkout";
            return;
        }
        box.innerHTML = cart.map((item, index) =>
            '<div class="cart-item">' +
                (item.image
                    ? '<img class="cart-thumb" src="' + escapeHtml(item.image) + '" alt="" onerror="this.style.display=\'none\'">'
                    : '<div class="cart-thumb-empty" aria-hidden="true">' + foodEmoji(item) + "</div>") +
                '<div class="cart-info"><h3>' + escapeHtml(item.name) + "</h3>" +
                    "<small>" + formatPrice(item.price) + " each</small>" +
                    '<div class="qty-controls">' +
                        '<button type="button" class="qty-btn" data-dec="' + index + '" aria-label="Decrease quantity of ' + escapeHtml(item.name) + '">−</button>' +
                        "<strong>" + item.quantity + "</strong>" +
                        '<button type="button" class="qty-btn" data-inc="' + index + '" aria-label="Increase quantity of ' + escapeHtml(item.name) + '">+</button>' +
                    "</div></div>" +
                '<div style="text-align:right"><div class="cart-line-total">' + formatPrice(item.price * item.quantity) + "</div>" +
                    '<button type="button" class="remove-btn" data-remove="' + index + '" aria-label="Remove ' + escapeHtml(item.name) + ' from cart" style="margin-top:8px">🗑️</button></div>' +
            "</div>"
        ).join("");
        box.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => changeQty(Number(b.dataset.inc), 1)));
        box.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => changeQty(Number(b.dataset.dec), -1)));
        box.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => removeItem(Number(b.dataset.remove))));
        checkoutBtn.disabled = !storeOpen;
        checkoutBtn.textContent = storeOpen ? "Checkout →" : "🔴 Restaurant Closed";
    }

    function openCart() {
        lastFocused = document.activeElement;
        updateCartUI(false);
        $("cart-drawer").classList.add("open");
        $("cart-overlay").classList.add("open");
        document.body.style.overflow = "hidden";
        $("cart-close").focus();
    }
    function closeCart() {
        $("cart-drawer").classList.remove("open");
        $("cart-overlay").classList.remove("open");
        document.body.style.overflow = "";
        if (lastFocused) lastFocused.focus();
    }

    /* ----- nav / reveal ----- */
    function initNav() {
        const burger = $("hamburger");
        const menu = $("mobile-menu");
        burger.addEventListener("click", () => {
            const open = menu.classList.toggle("open");
            burger.classList.toggle("open", open);
            burger.setAttribute("aria-expanded", String(open));
        });
        menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
            menu.classList.remove("open");
            burger.classList.remove("open");
            burger.setAttribute("aria-expanded", "false");
        }));

        const links = document.querySelectorAll(".nav-links a");
        const sections = [...links].map((a) => document.querySelector(a.getAttribute("href"))).filter(Boolean);
        const spy = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + entry.target.id));
                }
            });
        }, { rootMargin: "-40% 0px -55% 0px" });
        sections.forEach((s) => spy.observe(s));
    }

    function initReveal() {
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("visible");
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    }

    /* ----- init ----- */
    document.addEventListener("DOMContentLoaded", () => {
        $("year").textContent = new Date().getFullYear();
        initNav();
        initReveal();
        loadCart();
        loadStoreStatus(true);
        loadProducts();
        setInterval(() => loadStoreStatus(false), 10000);

        $("product-search").addEventListener("input", renderMenu);
        $("cart-button").addEventListener("click", openCart);
        $("cart-close").addEventListener("click", closeCart);
        $("cart-overlay").addEventListener("click", closeCart);
        $("checkout-btn").addEventListener("click", () => {
            if (!storeOpen) { showToast("Sorry, we're closed right now.", true); return; }
            if (!cart.length) { showToast("Your cart is empty.", true); return; }
            saveCart();
            window.location.href = "checkout.html";
        });

        $("modal-close").addEventListener("click", closeProduct);
        $("product-modal").querySelector(".modal-backdrop").addEventListener("click", closeProduct);
        $("modal-dec").addEventListener("click", () => { modalQty = Math.max(1, modalQty - 1); updateModalQty(); });
        $("modal-inc").addEventListener("click", () => { modalQty = Math.min(50, modalQty + 1); updateModalQty(); });
        $("modal-add").addEventListener("click", () => {
            if (!modalProduct) return;
            addToCart(modalProduct._id, modalQty);
            closeProduct();
            openCart();
        });

        $("lightbox-close").addEventListener("click", closeLightbox);
        $("lightbox").querySelector(".modal-backdrop").addEventListener("click", closeLightbox);

        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape") return;
            closeCart();
            closeProduct();
            closeLightbox();
        });
    });
}
