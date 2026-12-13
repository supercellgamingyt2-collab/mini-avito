import express from "express";
import multer from "multer";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { db } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;
const JWT_SECRET = "change-me-in-prod";

if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");

app.use(express.json());
app.use(express.static("public"));
app.use("/uploads", express.static("uploads"));

const storage = multer.diskStorage({
  destination: "uploads/",
  filename: (_, file, cb) => cb(null, Date.now() + "-" + file.originalname.replace(/\s/g, "_")),
});
const upload = multer({ storage, limits: { fileSize: 8 * 1024 * 1024 } });

function auth(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Не авторизован" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Токен невалиден" });
  }
}

// ---- Регистрация / вход ----
app.post("/api/register", async (req, res) => {
  const { email, password, name, phone, city } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email и пароль обязательны" });
  const exists = db.prepare("SELECT id FROM users WHERE email=?").get(email);
  if (exists) return res.status(400).json({ error: "Email уже занят" });
  const hash = await bcrypt.hash(password, 10);
  const info = db.prepare(
    "INSERT INTO users (email,password,name,phone,city) VALUES (?,?,?,?,?)"
  ).run(email, hash, name || "", phone || "", city || "");
  const token = jwt.sign({ id: info.lastInsertRowid, email }, JWT_SECRET);
  res.json({ token, user: { id: info.lastInsertRowid, email, name, phone, city } });
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (!user) return res.status(400).json({ error: "Неверный email или пароль" });
  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(400).json({ error: "Неверный email или пароль" });
  const token = jwt.sign({ id: user.id, email }, JWT_SECRET);
  res.json({ token, user: { id: user.id, email: user.email, name: user.name, phone: user.phone, city: user.city } });
});

// ---- Объявления ----
app.get("/api/listings", (req, res) => {
  const { q = "", city = "", category = "", free = "" } = req.query;
  let sql = `SELECT l.*, u.name AS seller_name FROM listings l
             JOIN users u ON u.id=l.user_id WHERE 1=1`;
  const params = [];
  if (q) { sql += " AND (l.title LIKE ? OR l.description LIKE ?)"; params.push(`%${q}%`, `%${q}%`); }
  if (city) { sql += " AND l.city = ?"; params.push(city); }
  if (category) { sql += " AND l.category = ?"; params.push(category); }
  if (free === "1") { sql += " AND l.is_free = 1"; }
  sql += " ORDER BY l.created_at DESC";
  res.json(db.prepare(sql).all(...params));
});

app.get("/api/listings/:id", (req, res) => {
  const l = db.prepare(
    "SELECT l.*, u.name AS seller_name FROM listings l JOIN users u ON u.id=l.user_id WHERE l.id=?"
  ).get(req.params.id);
  if (!l) return res.status(404).json({ error: "Не найдено" });
  res.json(l);
});

app.post("/api/listings", auth, upload.single("image"), (req, res) => {
  const { title, description, price, is_free, category, city, phone } = req.body;
  if (!title) return res.status(400).json({ error: "Название обязательно" });
  const info = db.prepare(`
    INSERT INTO listings (user_id,title,description,price,is_free,category,city,phone,image)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    req.user.id, title, description || "",
    Number(price) || 0, is_free === "1" ? 1 : 0,
    category || "", city || "", phone || "",
    req.file ? `/uploads/${req.file.filename}` : ""
  );
  res.json({ id: info.lastInsertRowid });
});

app.get("/api/my", auth, (req, res) => {
  res.json(db.prepare("SELECT * FROM listings WHERE user_id=? ORDER BY created_at DESC").all(req.user.id));
});

app.delete("/api/listings/:id", auth, (req, res) => {
  const l = db.prepare("SELECT * FROM listings WHERE id=?").get(req.params.id);
  if (!l) return res.status(404).json({ error: "Не найдено" });
  if (l.user_id !== req.user.id) return res.status(403).json({ error: "Нет доступа" });
  db.prepare("DELETE FROM listings WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`🚀 http://localhost:${PORT}`));