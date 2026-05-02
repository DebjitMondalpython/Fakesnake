const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const DEFAULT_PORT = Number(process.env.PORT) || 5050;
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "scores.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DATA_FILE)) {
    const initialData = {
      bestScore: 0,
      games: []
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2));
  }
}

function readScores() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed.games)) {
      parsed.games = [];
    }

    if (typeof parsed.bestScore !== "number") {
      parsed.bestScore = 0;
    }

    return parsed;
  } catch (error) {
    return { bestScore: 0, games: [] };
  }
}

function writeScores(data) {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload));
}

function collectRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk.toString();
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large"));
        request.destroy();
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function saveGameResult(score, durationMs) {
  const existing = readScores();
  const entry = {
    id: Date.now(),
    score,
    durationMs,
    playedAt: new Date().toISOString()
  };

  existing.games.unshift(entry);
  existing.games = existing.games.slice(0, 20);
  existing.bestScore = Math.max(existing.bestScore, score);

  writeScores(existing);
  return existing;
}

function serveFile(response, filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[extension] || "application/octet-stream";

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    response.writeHead(200, { "Content-Type": contentType });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  const pathname = requestUrl.pathname;

  if (request.method === "GET" && pathname === "/api/scores") {
    sendJson(response, 200, readScores());
    return;
  }

  if (request.method === "POST" && pathname === "/api/scores") {
    try {
      const rawBody = await collectRequestBody(request);
      const payload = JSON.parse(rawBody || "{}");
      const score = Number(payload.score);
      const durationMs = Number(payload.durationMs) || 0;

      if (!Number.isFinite(score) || score < 0) {
        sendJson(response, 400, { error: "A valid non-negative score is required." });
        return;
      }

      const updated = saveGameResult(score, durationMs);
      sendJson(response, 201, updated);
    } catch (error) {
      sendJson(response, 400, { error: "Invalid request body." });
    }
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  let filePath = path.join(PUBLIC_DIR, relativePath);
  filePath = path.normalize(filePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  serveFile(response, filePath);
});

function startServer(port) {
  server
    .listen(port, () => {
      console.log(`Snake game server is running at http://localhost:${port}`);
    })
    .once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        startServer(port + 1);
        return;
      }

      throw error;
    });
}

ensureDataFile();
startServer(DEFAULT_PORT);
