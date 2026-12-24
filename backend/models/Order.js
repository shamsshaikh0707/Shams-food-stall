const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
    {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, required: true, min: 1 }
    },
    { _id: false }
);

function requiredForDelivery() {
    return this.orderType !== "Pickup";
}

const orderSchema = new mongoose.Schema(
    {
        customer: {
            name: { type: String, required: true },
            phone: { type: String, required: true }
        },
        address: {
            house: { type: String, required: requiredForDelivery, default: "" },
            street: { type: String, required: requiredForDelivery, default: "" },
            city: { type: String, required: requiredForDelivery, default: "" },
            pincode: { type: String, required: requiredForDelivery, default: "" }
        },
        note: { type: String, default: "" },
        items: { type: [orderItemSchema], required: true },
        total: { type: Number, required: true },
        status: {
            type: String,
            enum: ["Pending", "Preparing", "Ready", "Delivered", "Cancelled"],
            default: "Pending"
        },
        // Additive fields (redesign) — old orders default to Delivery / Cash on Delivery.
        orderType: { type: String, enum: ["Delivery", "Pickup"], default: "Delivery" },
        paymentMethod: {
            type: String,
            enum: ["Cash on Delivery", "Pay at Pickup"],
            default: "Cash on Delivery"
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
