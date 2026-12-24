const express = require("express");
const cors = require("cors");
const path = require("path");
const crypto = require("crypto");
require("dotenv").config({ quiet: true });
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const app = express();
const PORT = process.env.PORT || 3000;
const DEMO_MODE = process.env.DEMO_MODE === "true";

app.use(cors());
app.use(express.json({ limit: "256kb" }));
app.use("/frontend", express.static(path.join(__dirname, "../frontend")));
app.use("/admin", express.static(path.join(__dirname, "../admin")));

/* ============================================================
   DATA LAYER
   Production: MongoDB/Mongoose (unchanged behaviour).
   DEMO_MODE=true: fully in-memory, seeded with the 6 existing
   dishes, so the site can be previewed/tested with no database.
   ============================================================ */

const DEMO_SEED = [
    { name: "Chicken Biryani", price: 150, category: "Biryani", isVeg: false, featured: true, description: "Fragrant biryani rice layered with tender chicken." },
    { name: "Chicken Roll", price: 80, category: "Rolls & Shawarma", isVeg: false, featured: false, description: "Juicy chicken wrapped in a soft, flaky roll." },
    { name: "Chicken Burger", price: 120, category: "Burgers", isVeg: false, featured: true, description: "Crispy chicken burger in a toasted bun." },
    { name: "French Fries", price: 70, category: "Sides", isVeg: true, featured: false, description: "Golden, crispy fries, lightly salted." },
    { name: "Chicken Shawarma", price: 130, category: "Rolls & Shawarma", isVeg: false, featured: true, description: "Slow-roasted chicken shawarma, wrapped fresh." },
    { name: "Cold Drink", price: 40, category: "Drinks", isVeg: true, featured: false, description: "Chilled cold drink to go with your meal." }
];

let Product, Order, Setting, mongoose;
const demo = { products: [], orders: [], isOpen: true };

if (DEMO_MODE) {
    demo.products = DEMO_SEED.map((p) => ({
        _id: crypto.randomBytes(12).toString("hex"),
        available: true,
        image: "",
        ...p
    }));
} else {
    mongoose = require("mongoose");
    Product = require("./models/Product");
    Order = require("./models/Order");
    const settingSchema = new mongoose.Schema({
        key: { type: String, required: true, unique: true },
        isOpen: { type: Boolean, default: true },
        updatedAt: { type: Date, default: Date.now }
    });
    Setting = mongoose.models.Setting || mongoose.model("Setting", settingSchema);
}

const STORE_KEY = "store";

async function getStoreStatus() {
    if (DEMO_MODE) return { isOpen: demo.isOpen };
    let setting = await Setting.findOne({ key: STORE_KEY });
    if (!setting) setting = await Setting.create({ key: STORE_KEY, isOpen: true });
    return setting;
}

async function setStoreStatus(isOpen) {
    if (DEMO_MODE) { demo.isOpen = isOpen; return { isOpen }; }
    return Setting.findOneAndUpdate(
        { key: STORE_KEY },
        { isOpen, updatedAt: new Date() },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
}

const db = {
    async listProducts() {
        if (DEMO_MODE) return [...demo.products].reverse();
        return Product.find().sort({ _id: -1 });
    },
    async createProduct(data) {
        if (DEMO_MODE) {
            const product = { _id: crypto.randomBytes(12).toString("hex"), ...data };
            demo.products.push(product);
            return product;
        }
        return Product.create(data);
    },
    async updateProduct(id, data) {
        if (DEMO_MODE) {
            const product = demo.products.find((p) => p._id === id);
            if (!product) return null;
            Object.assign(product, data);
            return product;
        }
        return Product.findByIdAndUpdate(id, data, { returnDocument: "after", runValidators: true });
    },
    async deleteProduct(id) {
        if (DEMO_MODE) {
            const i = demo.products.findIndex((p) => p._id === id);
            if (i === -1) return null;
            return demo.products.splice(i, 1)[0];
        }
        return Product.findByIdAndDelete(id);
    },
    async findProductsByIds(ids) {
        if (DEMO_MODE) return demo.products.filter((p) => ids.includes(p._id));
        return Product.find({ _id: { $in: ids } });
    },
    async createOrder(data) {
        if (DEMO_MODE) {
            const now = new Date().toISOString();
            const order = { _id: crypto.randomBytes(12).toString("hex"), createdAt: now, updatedAt: now, ...data };
            demo.orders.unshift(order);
            return order;
        }
        return Order.create(data);
    },
    async listOrders() {
        if (DEMO_MODE) return demo.orders;
        return Order.find().sort({ createdAt: -1 });
    },
    async getOrder(id) {
        if (DEMO_MODE) return demo.orders.find((o) => o._id === id) || null;
        return Order.findById(id);
    },
    async updateOrderStatus(id, status) {
        if (DEMO_MODE) {
            const order = demo.orders.find((o) => o._id === id);
            if (!order) return null;
            order.status = status;
            order.updatedAt = new Date().toISOString();
            return order;
        }
        return Order.findByIdAndUpdate(id, { status }, { returnDocument: "after", runValidators: true });
    },
    async deleteOrder(id) {
        if (DEMO_MODE) {
            const i = demo.orders.findIndex((o) => o._id === id);
            if (i === -1) return null;
            return demo.orders.splice(i, 1)[0];
        }
        return Order.findByIdAndDelete(id);
    }
};

/* ============================================================
   VALIDATION HELPERS
   ============================================================ */

function normalizePhone(value) {
    let phone = String(value || "").replace(/[\s-]/g, "");
    if (phone.startsWith("+91")) phone = phone.slice(3);
    else if (/^91\d{10}$/.test(phone)) phone = phone.slice(2);
    return /^[6-9]\d{9}$/.test(phone) ? phone : null;
}

function cleanProductInput(body, partial) {
    const data = {};
    const has = (k) => body[k] !== undefined;

    if (!partial || has("name")) {
        const name = String(body.name || "").trim();
        if (!name) return { error: "Product name is required" };
        data.name = name;
    }
    if (!partial || has("price")) {
        const price = Number(body.price);
        if (body.price === undefined || body.price === "" || !Number.isFinite(price) || price < 0) {
            return { error: "A valid price (0 or more) is required" };
        }
        data.price = price;
    }
    if (has("available")) data.available = Boolean(body.available);
    else if (!partial) data.available = true;
    if (has("image")) data.image = String(body.image || "").trim();
    else if (!partial) data.image = "";
    if (has("description")) data.description = String(body.description || "").trim().slice(0, 500);
    else if (!partial) data.description = "";
    if (has("category")) data.category = String(body.category || "").trim().slice(0, 60);
    else if (!partial) data.category = "";
    if (has("isVeg")) data.isVeg = body.isVeg === null ? null : Boolean(body.isVeg);
    else if (!partial) data.isVeg = null;
    if (has("featured")) data.featured = Boolean(body.featured);
    else if (!partial) data.featured = false;
    return { data };
}

/* ============================================================
   ADMIN AUTHENTICATION (unchanged)
   ============================================================ */

const adminSessions = new Set();

function requireAdmin(req, res, next) {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Admin authentication required" });
    }
    if (!adminSessions.has(authHeader.substring(7))) {
        return res.status(401).json({ message: "Invalid or expired admin session" });
    }
    next();
}

app.post("/api/admin/login", (req, res) => {
    const { username, password } = req.body || {};
    if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
        return res.status(500).json({ message: "Admin credentials are not configured on the server" });
    }
    if (username !== process.env.ADMIN_USERNAME || password !== process.env.ADMIN_PASSWORD) {
        return res.status(401).json({ message: "Invalid username or password" });
    }
    const token = crypto.randomBytes(32).toString("hex");
    adminSessions.add(token);
    res.json({ message: "Login successful", token });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
    adminSessions.delete((req.headers.authorization || "").substring(7));
    res.json({ message: "Logged out successfully" });
});

app.get("/api/admin/check", requireAdmin, (req, res) => {
    res.json({ authenticated: true });
});

/* ============================================================
   STORE STATUS
   ============================================================ */

app.get("/api/store-status", async (req, res) => {
    try {
        const setting = await getStoreStatus();
        res.json({ isOpen: setting.isOpen });
    } catch (error) {
        console.error("Get store status error:", error);
        res.status(500).json({ message: "Failed to fetch store status" });
    }
});

app.put("/api/admin/store-status", requireAdmin, async (req, res) => {
    try {
        const { isOpen } = req.body || {};
        if (typeof isOpen !== "boolean") {
            return res.status(400).json({ message: "isOpen must be true or false" });
        }
        const setting = await setStoreStatus(isOpen);
        console.log(setting.isOpen ? "🟢 Restaurant is now OPEN" : "🔴 Restaurant is now CLOSED");
        res.json({
            message: setting.isOpen ? "Restaurant is now open" : "Restaurant is now closed",
            isOpen: setting.isOpen
        });
    } catch (error) {
        console.error("Set store status error:", error);
        res.status(500).json({ message: "Failed to update store status" });
    }
});

/* ============================================================
   PRODUCTS
   ============================================================ */

app.get("/api/products", async (req, res) => {
    try {
        res.json(await db.listProducts());
    } catch (error) {
        console.error("Get products error:", error);
        res.status(500).json({ message: "Failed to fetch products" });
    }
});

app.post("/api/products", requireAdmin, async (req, res) => {
    try {
        const { data, error } = cleanProductInput(req.body || {}, false);
        if (error) return res.status(400).json({ message: error });
        const product = await db.createProduct(data);
        res.status(201).json({ message: "Product added successfully", product });
    } catch (error) {
        console.error("Add product error:", error);
        res.status(500).json({ message: "Failed to add product" });
    }
});

app.put("/api/products/:id", requireAdmin, async (req, res) => {
    try {
        const { data, error } = cleanProductInput(req.body || {}, true);
        if (error) return res.status(400).json({ message: error });
        const product = await db.updateProduct(req.params.id, data);
        if (!product) return res.status(404).json({ message: "Product not found" });
        res.json({ message: "Product updated successfully", product });
    } catch (error) {
        if (error.name === "CastError") return res.status(404).json({ message: "Product not found" });
        console.error("Update product error:", error);
        res.status(500).json({ message: "Failed to update product" });
    }
});

app.delete("/api/products/:id", requireAdmin, async (req, res) => {
    try {
        const product = await db.deleteProduct(req.params.id);
        if (!product) return res.status(404).json({ message: "Product not found" });
        res.json({ message: "Product deleted successfully" });
    } catch (error) {
        if (error.name === "CastError") return res.status(404).json({ message: "Product not found" });
        console.error("Delete product error:", error);
        res.status(500).json({ message: "Failed to delete product" });
    }
});

/* ============================================================
   ORDERS
   Prices and totals are ALWAYS recalculated here from the
   database. Client-sent prices/totals are ignored.
   ============================================================ */

app.post("/api/orders", async (req, res) => {
    try {
        const storeSetting = await getStoreStatus();
        if (!storeSetting.isOpen) {
            return res.status(403).json({
                closed: true,
                message: "Sorry, the restaurant is closed right now. Please try again later."
            });
        }

        const { customer, address, note, items } = req.body || {};
        const orderType = req.body.orderType === undefined ? "Delivery" : req.body.orderType;
        if (!["Delivery", "Pickup"].includes(orderType)) {
            return res.status(400).json({ message: "Order type must be Delivery or Pickup" });
        }
        const paymentMethod = req.body.paymentMethod === undefined
            ? (orderType === "Pickup" ? "Pay at Pickup" : "Cash on Delivery")
            : req.body.paymentMethod;
        const expectedPayment = orderType === "Pickup" ? "Pay at Pickup" : "Cash on Delivery";
        if (paymentMethod !== expectedPayment) {
            return res.status(400).json({ message: `Payment method for ${orderType} orders is ${expectedPayment}` });
        }

        if (!customer || !String(customer.name || "").trim() || !customer.phone) {
            return res.status(400).json({ message: "Customer name and phone are required" });
        }
        const phone = normalizePhone(customer.phone);
        if (!phone) {
            return res.status(400).json({ message: "Please enter a valid 10-digit mobile number" });
        }

        let cleanAddress = { house: "", street: "", city: "", pincode: "" };
        if (orderType === "Delivery") {
            if (!address || !address.house || !address.street || !address.city || !address.pincode) {
                return res.status(400).json({ message: "Complete address is required" });
            }
            if (!/^\d{6}$/.test(String(address.pincode).trim())) {
                return res.status(400).json({ message: "Please enter a valid 6-digit pincode" });
            }
            cleanAddress = {
                house: String(address.house).trim(),
                street: String(address.street).trim(),
                city: String(address.city).trim(),
                pincode: String(address.pincode).trim()
            };
        }

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: "Order must contain at least one item" });
        }

        // Merge duplicate productIds and validate quantities.
        const quantities = new Map();
        for (const item of items) {
            const productId = String((item && (item.productId || item._id)) || "");
            const quantity = Number(item && item.quantity);
            if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
                return res.status(400).json({ message: "Each item needs a product and a quantity between 1 and 50" });
            }
            quantities.set(productId, (quantities.get(productId) || 0) + quantity);
            if (quantities.get(productId) > 50) {
                return res.status(400).json({ message: "Quantity per item cannot exceed 50" });
            }
        }

        let products;
        try {
            products = await db.findProductsByIds([...quantities.keys()]);
        } catch (error) {
            if (error.name === "CastError") {
                return res.status(400).json({ message: "One or more items are not on the menu" });
            }
            throw error;
        }
        const byId = new Map(products.map((p) => [String(p._id), p]));

        const cleanItems = [];
        let total = 0;
        for (const [productId, quantity] of quantities) {
            const product = byId.get(productId);
            if (!product) {
                return res.status(400).json({ message: "One or more items are not on the menu" });
            }
            if (!product.available) {
                return res.status(400).json({ message: `${product.name} is currently unavailable` });
            }
            const price = Number(product.price);
            cleanItems.push({ productId: product._id, name: product.name, price, quantity });
            total += price * quantity;
        }
        total = Math.round(total * 100) / 100;

        const order = await db.createOrder({
            customer: { name: String(customer.name).trim(), phone },
            address: cleanAddress,
            note: note ? String(note).trim().slice(0, 500) : "",
            items: cleanItems,
            total,
            status: "Pending",
            orderType,
            paymentMethod
        });

        console.log(`🔔 NEW ORDER ${order._id} (${orderType}) — ${order.customer.name}, total ₹${order.total}`);
        res.status(201).json({ message: "Order placed successfully", order });
    } catch (error) {
        console.error("Create order error:", error);
        res.status(500).json({ message: "Failed to place order" });
    }
});

app.get("/api/orders", requireAdmin, async (req, res) => {
    try {
        res.json(await db.listOrders());
    } catch (error) {
        console.error("Get orders error:", error);
        res.status(500).json({ message: "Failed to fetch orders" });
    }
});

app.get("/api/orders/:id", requireAdmin, async (req, res) => {
    try {
        const order = await db.getOrder(req.params.id);
        if (!order) return res.status(404).json({ message: "Order not found" });
        res.json(order);
    } catch (error) {
        if (error.name === "CastError") return res.status(404).json({ message: "Order not found" });
        console.error("Get order error:", error);
        res.status(500).json({ message: "Failed to fetch order" });
    }
});

app.put("/api/orders/:id/status", requireAdmin, async (req, res) => {
    try {
        const { status } = req.body || {};
        const allowedStatuses = ["Pending", "Preparing", "Ready", "Delivered", "Cancelled"];
        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({ message: "Invalid order status" });
        }
        const order = await db.updateOrderStatus(req.params.id, status);
        if (!order) return res.status(404).json({ message: "Order not found" });
        res.json({ message: "Order status updated successfully", order });
    } catch (error) {
        if (error.name === "CastError") return res.status(404).json({ message: "Order not found" });
        console.error("Update order status error:", error);
        res.status(500).json({ message: "Failed to update order status" });
    }
});

app.delete("/api/orders/:id", requireAdmin, async (req, res) => {
    try {
        const order = await db.deleteOrder(req.params.id);
        if (!order) return res.status(404).json({ message: "Order not found" });
        res.json({ message: "Order deleted successfully" });
    } catch (error) {
        if (error.name === "CastError") return res.status(404).json({ message: "Order not found" });
        console.error("Delete order error:", error);
        res.status(500).json({ message: "Failed to delete order" });
    }
});

/* ============================================================
   ROOT + 404 + ERRORS
   ============================================================ */

app.get("/", (req, res) => res.redirect("/frontend/"));

app.use("/api", (req, res) => {
    res.status(404).json({ message: "API route not found" });
});

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Invalid JSON in request" });
    }
    console.error("Server error:", error);
    res.status(500).json({ message: "Something went wrong" });
});

/* ============================================================
   START
   ============================================================ */

if (!DEMO_MODE) {
    if (!process.env.MONGODB_URI) {
        console.error("⚠️  MONGODB_URI is not set. Copy backend/.env.example to backend/.env and fill it in, or run with DEMO_MODE=true to preview without a database.");
    } else {
        mongoose
            .connect(process.env.MONGODB_URI)
            .then(() => console.log("MongoDB connected successfully!"))
            .catch((error) => console.error("MongoDB connection failed:", error.message));
    }
}

if (require.main === module) {
    app.listen(PORT, "0.0.0.0", () => {
        console.log("=================================");
        console.log("🍔 SHAMS RESTAURANT");
        if (DEMO_MODE) console.log("⚠️  DEMO MODE — in-memory data, nothing is saved to a database");
        console.log(`Server running on port ${PORT}`);
        console.log("Frontend: /frontend/   Admin: /admin/");
        console.log("=================================");
    });
}

module.exports = app;
