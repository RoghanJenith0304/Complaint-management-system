import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import Database from "better-sqlite3";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("complaints.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS complaints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    priority TEXT DEFAULT 'medium',
    user_email TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (complaint_id) REFERENCES complaints (id)
  );

  CREATE TABLE IF NOT EXISTS community_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author TEXT NOT NULL,
    content TEXT NOT NULL,
    likes INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS profiles (
    email TEXT PRIMARY KEY,
    name TEXT,
    notifications_updates INTEGER DEFAULT 1,
    notifications_mentions INTEGER DEFAULT 0,
    notifications_summary INTEGER DEFAULT 1
  );
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/complaints", (req, res) => {
    const email = req.query.email;
    let stmt;
    if (email) {
      stmt = db.prepare("SELECT * FROM complaints WHERE user_email = ? ORDER BY created_at DESC");
      res.json(stmt.all(email));
    } else {
      stmt = db.prepare("SELECT * FROM complaints ORDER BY created_at DESC");
      res.json(stmt.all());
    }
  });

  app.get("/api/complaints/:id", (req, res) => {
    const complaint = db.prepare("SELECT * FROM complaints WHERE id = ?").get(req.params.id);
    if (!complaint) return res.status(404).json({ error: "Not found" });
    
    const updates = db.prepare("SELECT * FROM updates WHERE complaint_id = ? ORDER BY created_at ASC").all(req.params.id);
    res.json({ ...complaint, updates });
  });

  app.post("/api/complaints", (req, res) => {
    const { title, description, category, user_email, priority } = req.body;
    const stmt = db.prepare("INSERT INTO complaints (title, description, category, user_email, priority) VALUES (?, ?, ?, ?, ?)");
    const info = stmt.run(title, description, category, user_email, priority || 'medium');
    res.json({ id: info.lastInsertRowid });
  });

  app.patch("/api/complaints/:id", (req, res) => {
    const { status, priority } = req.body;
    const stmt = db.prepare("UPDATE complaints SET status = COALESCE(?, status), priority = COALESCE(?, priority), updated_at = CURRENT_TIMESTAMP WHERE id = ?");
    stmt.run(status, priority, req.params.id);
    res.json({ success: true });
  });

  app.delete("/api/complaints/:id", (req, res) => {
    db.prepare("DELETE FROM updates WHERE complaint_id = ?").run(req.params.id);
    db.prepare("DELETE FROM complaints WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  app.post("/api/complaints/:id/updates", (req, res) => {
    const { message, author } = req.body;
    const stmt = db.prepare("INSERT INTO updates (complaint_id, message, author) VALUES (?, ?, ?)");
    stmt.run(req.params.id, message, author);
    res.json({ success: true });
  });

  // Community Routes
  app.get("/api/community/posts", (req, res) => {
    const stmt = db.prepare("SELECT * FROM community_posts ORDER BY created_at DESC");
    res.json(stmt.all());
  });

  app.post("/api/community/posts", (req, res) => {
    const { author, content } = req.body;
    const stmt = db.prepare("INSERT INTO community_posts (author, content) VALUES (?, ?)");
    const info = stmt.run(author, content);
    res.json({ id: info.lastInsertRowid });
  });

  app.post("/api/community/posts/:id/like", (req, res) => {
    db.prepare("UPDATE community_posts SET likes = likes + 1 WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // Profile Routes
  app.get("/api/profile/:email", (req, res) => {
    let profile = db.prepare("SELECT * FROM profiles WHERE email = ?").get(req.params.email);
    if (!profile) {
      const name = req.params.email.split('@')[0];
      db.prepare("INSERT INTO profiles (email, name) VALUES (?, ?)").run(req.params.email, name);
      profile = db.prepare("SELECT * FROM profiles WHERE email = ?").get(req.params.email);
    }
    res.json({
      ...profile,
      notifications: {
        updates: !!profile.notifications_updates,
        mentions: !!profile.notifications_mentions,
        summary: !!profile.notifications_summary
      }
    });
  });

  app.patch("/api/profile/:email", (req, res) => {
    const { name, notifications } = req.body;
    const stmt = db.prepare(`
      UPDATE profiles 
      SET name = COALESCE(?, name),
          notifications_updates = COALESCE(?, notifications_updates),
          notifications_mentions = COALESCE(?, notifications_mentions),
          notifications_summary = COALESCE(?, notifications_summary)
      WHERE email = ?
    `);
    stmt.run(
      name, 
      notifications?.updates !== undefined ? (notifications.updates ? 1 : 0) : null,
      notifications?.mentions !== undefined ? (notifications.mentions ? 1 : 0) : null,
      notifications?.summary !== undefined ? (notifications.summary ? 1 : 0) : null,
      req.params.email
    );
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
