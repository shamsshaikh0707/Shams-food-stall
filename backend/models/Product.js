const mongoose = require("mongoose");

const productSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    available: { type: Boolean, default: true },
    image: { type: String, default: "" },
    // Additive fields (redesign) — old products without them still work.
    description: { type: String, default: "", trim: true },
    category: { type: String, default: "", trim: true },
    isVeg: { type: Boolean, default: null },
    featured: { type: Boolean, default: false }
});

module.exports = mongoose.model("Product", productSchema);
