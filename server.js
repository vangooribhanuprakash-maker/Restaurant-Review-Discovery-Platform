const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");

const app = express();
app.use(express.json());
app.use(cors());

const jwt = require("jsonwebtoken");

// Load environment variables from .env file
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-this";

// Load admin credentials from environment variables
const ADMIN_USER = {
  username: process.env.ADMIN_USERNAME || "admin",
  password: process.env.ADMIN_PASSWORD || "admin123",
};

// -------------------------------
// 📌 DATABASE CONNECTION
// -------------------------------
const db = mysql.createConnection({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "restaurant"
});

db.connect((err) => {
  if (err) throw err;
  console.log("MySQL Connected!");
});

// -------------------------------
// 📌 GET ALL DISHES (WITH PAGINATION + AVG RATING + SEARCH/SORT)
// -------------------------------
app.get("/dishes", (req, res) => {
  let page = parseInt(req.query.page) || 1;
  let limit = parseInt(req.query.limit) || 4;
  let offset = (page - 1) * limit;
  const search = req.query.search || "";
  const sort = req.query.sort || "id-desc";

  let whereClause = "";
  let queryParams = [];

  if (search) {
    whereClause = "WHERE d.name LIKE ?";
    queryParams.push(`%${search}%`);
  }

  // Count total dishes (with search filter)
  const countQuery = `SELECT COUNT(DISTINCT d.dish_id) AS total FROM dishes d ${whereClause}`;

  db.query(countQuery, queryParams, (countErr, countResult) => {
    if (countErr) return res.status(500).json({ error: "Failed to count dishes", details: countErr.message });

    const totalItems = countResult[0].total;
    const totalPages = Math.ceil(totalItems / limit);

    // FIXED: Use whitelist approach to prevent SQL injection
    const sortOptions = {
      "rating-high": "avg_rating DESC, d.dish_id DESC",
      "rating-low": "avg_rating ASC, d.dish_id DESC",
      "name-asc": "d.name ASC",
      "name-desc": "d.name DESC",
      "id-desc": "d.dish_id DESC",
      "id-asc": "d.dish_id ASC"
    };

    // Use whitelist to get orderBy clause, default to id-desc if invalid
    const orderBy = sortOptions[sort] || sortOptions["id-desc"];

    // Fetch paginated dishes with average rating, search, and sort
    const dishQuery = `
      SELECT d.*, 
      ROUND(AVG(r.rating), 1) AS avg_rating
      FROM dishes d
      LEFT JOIN reviews r ON d.dish_id = r.dish_id
      ${whereClause}
      GROUP BY d.dish_id
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `;

    // Add limit and offset to query parameters
    queryParams.push(limit, offset);

    db.query(dishQuery, queryParams, (err, dishes) => {
      if (err) return res.status(500).json({ error: "Failed to fetch dishes", details: err.message });

      res.json({
        dishes,
        totalItems,
        totalPages,
        currentPage: page,
      });
    });
  });
});

// -------------------------------
// 📌 ADD REVIEW
// -------------------------------
app.post("/reviews", (req, res) => {
  const { dish_id, rating, review_text } = req.body;

  if (!dish_id || !rating) {
    return res.status(400).json({ error: "Dish ID and rating are required" });
  }

  // FIXED: Validate rating is between 1 and 5
  const ratingNum = parseInt(rating);
  if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({ error: "Rating must be between 1 and 5" });
  }

  const sql = `INSERT INTO reviews (dish_id, rating, review_text) VALUES (?, ?, ?)`;
  db.query(sql, [dish_id, ratingNum, review_text], (err, result) => {
    if (err) return res.status(500).json({ error: "Failed to add review", details: err.message });

    const couponMessage = "Review added successfully! Your coupon code is 'COUNTER25' for 25% off your current order.";

    res.json({
      message: "Review added successfully!",
      coupon: couponMessage
    });
  });
});

// -------------------------------
// 📌 GET SINGLE DISH WITH RATING
// -------------------------------
app.get("/dish/:dish_id", (req, res) => {
  const dishId = req.params.dish_id;

  const sql = `
    SELECT d.*, ROUND(AVG(r.rating),1) AS avg_rating
    FROM dishes d
    LEFT JOIN reviews r ON d.dish_id = r.dish_id
    WHERE d.dish_id = ?
    GROUP BY d.dish_id
  `;

  db.query(sql, [dishId], (err, result) => {
    if (err) return res.status(500).json({ error: "Failed to fetch dish", details: err.message });
    if (!result || result.length === 0) {
      return res.status(404).json({ error: "Dish not found" });
    }
    res.json(result[0]);
  });
});

// -------------------------------
// 📌 GET REVIEWS FOR A DISH
// -------------------------------
app.get("/reviews/:dish_id", (req, res) => {
  const dishId = req.params.dish_id;

  const sql = `
    SELECT review_id, rating, review_text, created_at
    FROM reviews
    WHERE dish_id = ?
    ORDER BY created_at DESC
  `;

  db.query(sql, [dishId], (err, results) => {
    if (err) return res.status(500).json({ error: "Failed to fetch reviews", details: err.message });
    res.json(results);
  });
});

// -------------------------------
// 📌 ADD DISH (Protected)
// -------------------------------
app.post("/dishes", verifyAdminToken, (req, res) => {
  const { name, description, image_url } = req.body;

  if (!name || !description) {
    return res.status(400).json({ error: "Name and description required" });
  }

  const sql = "INSERT INTO dishes (name, description, image_url) VALUES (?, ?, ?)";
  db.query(sql, [name, description, image_url], (err, result) => {
    if (err) return res.status(500).json({ error: "Failed to add dish", details: err.message });
    
    res.status(201).json({ 
      message: "Dish added successfully",
      id: result.insertId 
    });
  });
});

// -------------------------------
// 📌 GET SINGLE DISH BY ID
// -------------------------------
app.get("/dishes/:dish_id", (req, res) => {
  const { dish_id } = req.params;
  db.query("SELECT * FROM dishes WHERE dish_id = ?", [dish_id], (err, results) => {
    if (err) return res.status(500).json({ error: "Failed to fetch dish", details: err.message });
    if (results.length === 0) return res.status(404).json({ error: "Dish not found" });
    res.json(results[0]);
  });
});

// -------------------------------
// 📌 UPDATE DISH (Protected)
// -------------------------------
app.put("/dishes/:dish_id", verifyAdminToken, (req, res) => {
  const { dish_id } = req.params;
  const { name, description, image_url } = req.body;

  if (!name || !description) {
    return res.status(400).json({ error: "Name and description required" });
  }

  const sql = `
    UPDATE dishes
    SET name = ?, description = ?, image_url = ?
    WHERE dish_id = ?
  `;

  db.query(sql, [name, description, image_url, dish_id], (err, result) => {
    if (err) return res.status(500).json({ error: "Failed to update dish", details: err.message });
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Dish not found" });
    }
    res.json({ message: "Dish updated successfully" });
  });
});

// -------------------------------
// 📌 DELETE DISH (Protected) - FIXED: Added missing endpoint
// -------------------------------
app.delete("/dishes/:dish_id", verifyAdminToken, (req, res) => {
  const { dish_id } = req.params;

  const sql = "DELETE FROM dishes WHERE dish_id = ?";
  
  db.query(sql, [dish_id], (err, result) => {
    if (err) return res.status(500).json({ error: "Failed to delete dish", details: err.message });
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Dish not found" });
    }
    res.json({ message: "Dish deleted successfully" });
  });
});

// -------------------------------
// 📌 ADMIN LOGIN
// -------------------------------
app.post("/api/admin/login", (req, res) => {
  const { username, password } = req.body;

  if (username !== ADMIN_USER.username || password !== ADMIN_USER.password) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  // Create JWT payload
  const payload = {
    role: "admin",
    username: ADMIN_USER.username,
  };

  // Sign token (valid for 2 hours)
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: "2h" });

  res.json({
    message: "Login successful",
    token,
  });
});

// -------------------------------
// 📌 MIDDLEWARE: Verify Admin Token
// -------------------------------
function verifyAdminToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader) {
    return res.status(401).json({ error: "No token provided" });
  }

  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Invalid auth header format" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== "admin") {
      return res.status(403).json({ error: "Not an admin" });
    }
    req.admin = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// -------------------------------
// 📌 SERVER START
// -------------------------------
app.listen(5000, () => {
  console.log("Server running on port 5000");
});
