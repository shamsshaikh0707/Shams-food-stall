const mongoose = require("mongoose");
require("dotenv").config({ path: "./backend/.env" });

const Product = require("./backend/models/Product");

// Existing dishes — names and prices unchanged.
const products = [
    { name: "Chicken Biryani", price: 150, available: true, image: "", category: "Biryani", isVeg: false, featured: true, description: "Fragrant biryani rice layered with tender chicken." },
    { name: "Chicken Roll", price: 80, available: true, image: "", category: "Rolls & Shawarma", isVeg: false, featured: false, description: "Juicy chicken wrapped in a soft, flaky roll." },
    { name: "Chicken Burger", price: 120, available: true, image: "", category: "Burgers", isVeg: false, featured: true, description: "Crispy chicken burger in a toasted bun." },
    { name: "French Fries", price: 70, available: true, image: "", category: "Sides", isVeg: true, featured: false, description: "Golden, crispy fries, lightly salted." },
    { name: "Chicken Shawarma", price: 130, available: true, image: "", category: "Rolls & Shawarma", isVeg: false, featured: true, description: "Slow-roasted chicken shawarma, wrapped fresh." },
    { name: "Cold Drink", price: 40, available: true, image: "", category: "Drinks", isVeg: true, featured: false, description: "Chilled cold drink to go with your meal." }
];

async function seedDatabase() {
    try {
        console.log("\n=================================");
        console.log("🍔 SHAMS RESTAURANT - SEED");
        console.log("=================================");
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is not set in backend/.env");
        }
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("MongoDB connected successfully!");

        await Product.deleteMany({});
        console.log("Old products removed.");

        const inserted = await Product.insertMany(products);
        console.log(inserted.length + " products added successfully!");
        inserted.forEach((p) => console.log("✓ " + p.name + " - ₹" + p.price));
        console.log("\n✅ DATABASE SEEDED SUCCESSFULLY");
    } catch (error) {
        console.error("\n❌ Seed failed:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.connection.close();
        console.log("MongoDB connection closed.");
    }
}

seedDatabase();
