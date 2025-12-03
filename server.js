import express from "express";
import cors from "cors";
import { WebSocketServer } from "ws";
import http from "http";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Rate limiting middleware
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100, // limit each IP to 100 requests per windowMs
  message: "Too many requests from this IP, please try again later.",
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(limiter);

// API Key authentication middleware
const authenticateAPIKey = (req, res, next) => {
  const apiKey = req.headers["x-api-key"];

  if (!apiKey || apiKey !== process.env.API_KEY) {
    return res.status(401).json({ error: "Unauthorized: Invalid API key" });
  }

  next();
};

// JWT authentication middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Unauthorized: No token provided" });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Forbidden: Invalid token" });
    }
    req.user = user;
    next();
  });
};

app.use(express.static("public"));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const OLLAMA_URL =
  process.env.OLLAMA_URL + "/api/generate" ||
  "http://127.0.0.1:11434/api/generate";
const OLLAMA_TAGS_URL =
  process.env.OLLAMA_URL + "/api/tags" || "http://127.0.0.1:11434/api/tags";

// Simple in-memory user storage (In production, use a database)
const users = new Map();
users.set("admin", "admin"); // Default user

// Signup endpoint
app.post("/api/auth/signup", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }

  if (username.length < 3) {
    return res
      .status(400)
      .json({ error: "Username must be at least 3 characters" });
  }

  if (password.length < 6) {
    return res
      .status(400)
      .json({ error: "Password must be at least 6 characters" });
  }

  if (users.has(username)) {
    return res.status(409).json({ error: "Username already exists" });
  }

  // In production, hash the password with bcrypt
  users.set(username, password);

  const token = jwt.sign({ username }, process.env.JWT_SECRET, {
    expiresIn: "24h",
  });

  res.json({ token, message: "Account created successfully" });
});

// Login endpoint
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;

  if (!users.has(username) || users.get(username) !== password) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = jwt.sign({ username }, process.env.JWT_SECRET, {
    expiresIn: "24h",
  });
  res.json({ token });
});

app.get("/api/models", authenticateToken, async (req, res) => {
  try {
    const r = await fetch(OLLAMA_TAGS_URL);
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Rate limiting for WebSocket connections
const wsRateLimits = new Map();

function checkWSRateLimit(clientId) {
  const now = Date.now();
  const limit = wsRateLimits.get(clientId) || {
    count: 0,
    resetTime: now + 60000,
  };

  if (now > limit.resetTime) {
    limit.count = 0;
    limit.resetTime = now + 60000;
  }

  limit.count++;
  wsRateLimits.set(clientId, limit);

  return limit.count <= 20; // Max 20 messages per minute
}

wss.on("connection", (ws, req) => {
  const clientId = req.socket.remoteAddress;
  console.log("Client connected:", clientId);

  ws.on("message", async (data) => {
    // Check rate limit
    if (!checkWSRateLimit(clientId)) {
      ws.send(
        JSON.stringify({ error: "Rate limit exceeded. Please slow down." })
      );
      return;
    }
    try {
      const { message, model = "gemma2:9b" } = JSON.parse(data);

      const r = await fetch(OLLAMA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          prompt: message,
          stream: true,
        }),
      });

      const reader = r.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value);
        const lines = text.split("\n").filter((line) => line.trim());

        for (const line of lines) {
          try {
            const json = JSON.parse(line);
            ws.send(JSON.stringify(json));
          } catch (e) {
            // Ignore parse errors
          }
        }
      }

      ws.send(JSON.stringify({ done: true }));
    } catch (err) {
      ws.send(JSON.stringify({ error: String(err) }));
    }
  });

  ws.on("close", () => {
    console.log("Client disconnected");
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`WebSocket server running on http://localhost:${PORT}`)
);
