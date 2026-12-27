import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { GameRoom } from "./room";
import { isValidRoomCode, sanitizeName, type ClassId, type ClientMessage } from "../shared/types";

const configuredPort = process.env.PORT ? Number(process.env.PORT) : 3000;
if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65_535) {
  console.error(`Invalid PORT "${process.env.PORT}". Set PORT to an integer from 1 to 65535.`);
  process.exit(1);
}
const PORT = configuredPort;
const CLIENT_ROOT = resolve(process.cwd(), "dist/client");
const CLIENT_INDEX = join(CLIENT_ROOT, "index.html");
const IS_DEVELOPMENT = process.env.NODE_ENV === "development";
const SERVE_CLIENT = process.env.SERVE_CLIENT?.toLowerCase() !== "false";
const configuredOrigins = process.env.ALLOWED_ORIGINS?.split(",").map((origin) => origin.trim()).filter(Boolean);
const ALLOWED_ORIGINS = configuredOrigins?.length ? new Set(configuredOrigins) : null;
if (!IS_DEVELOPMENT && SERVE_CLIENT && !existsSync(CLIENT_INDEX)) {
  console.error(`BLOCKSTRIKE client build is missing: ${CLIENT_INDEX}`);
  console.error("Run npm run build before npm start.");
  process.exit(1);
}
const rooms = new Set<GameRoom>();
let shuttingDown = false;
let httpServerClosing = false;
const connections = new Map<WebSocket, {
  room: GameRoom | null;
  playerId: string | null;
  requestedRoomCode: string | null;
  windowStartedAt: number;
  messageCount: number;
  lastPongAt: number;
}>();

const contentTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

function writeJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return ALLOWED_ORIGINS === null;
  if (IS_DEVELOPMENT && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return ALLOWED_ORIGINS === null || ALLOWED_ORIGINS.has(origin);
}

function applyCors(request: IncomingMessage, response: ServerResponse): boolean {
  const origin = request.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    writeJson(response, 403, { error: "Origin is not allowed." });
    return false;
  }
  if (origin) {
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("access-control-allow-methods", "GET, HEAD, OPTIONS");
    response.setHeader("access-control-allow-headers", "content-type");
    response.setHeader("vary", "Origin");
  }
  return true;
}

function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  const title = status === 403 ? "Forbidden" : status === 404 ? "Not Found" : "Bad Request";
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${title}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${message}`);
}

function sendError(socket: WebSocket, message: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: "error", message }));
    socket.close(1008, "Invalid message");
  }
}

function serveStatic(request: IncomingMessage, response: ServerResponse): void {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" }).end();
    return;
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  const relativePath = normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "").replace(/^[/\\]+/, "");
  let filePath = resolve(CLIENT_ROOT, relativePath || "index.html");
  if (!filePath.startsWith(`${CLIENT_ROOT}/`) && filePath !== CLIENT_ROOT) {
    response.writeHead(403).end();
    return;
  }
  if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    if (extname(pathname)) {
      response.writeHead(404, { "x-content-type-options": "nosniff" }).end("Not found");
      return;
    }
    filePath = CLIENT_INDEX;
  }
  if (!existsSync(filePath)) {
    writeJson(response, 503, { error: "Client build not found. Run npm run build first." });
    return;
  }
  response.writeHead(200, {
    "content-type": contentTypes[extname(filePath)] ?? "application/octet-stream",
    "cache-control": filePath.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(filePath).pipe(response);
}

const server = createServer((request, response) => {
  if (!applyCors(request, response)) return;
  if (request.method === "OPTIONS") {
    response.writeHead(204, { allow: "GET, HEAD, OPTIONS" }).end();
    return;
  }
  if (request.url?.split("?")[0] === "/health") {
    writeJson(response, 200, { ok: true, rooms: rooms.size, players: [...rooms].reduce((total, room) => total + room.humanCount, 0) });
    return;
  }
  if (!SERVE_CLIENT) {
    writeJson(response, 503, { error: "The BLOCKSTRIKE frontend is deployed separately." });
    return;
  }
  serveStatic(request, response);
});

const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 2048 });

server.on("upgrade", (request, socket, head) => {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws") {
      rejectUpgrade(socket, 404, "WebSocket endpoint not found.");
      return;
    }
    if (!isOriginAllowed(request.headers.origin)) {
      rejectUpgrade(socket, 403, "Origin is not allowed.");
      return;
    }
    const roomCodes = url.searchParams.getAll("room");
    if (roomCodes.length > 1 || url.searchParams.size > 1
      || (roomCodes.length === 1 && !isValidRoomCode(roomCodes[0]))) {
      rejectUpgrade(socket, 400, "Room code must be 4–6 uppercase letters or numbers.");
      return;
    }
    websocketServer.handleUpgrade(request, socket, head, (websocket) => {
      websocketServer.emit("connection", websocket, request);
    });
  } catch (error) {
    console.error("BLOCKSTRIKE WebSocket upgrade failed:", error);
    rejectUpgrade(socket, 400, "Invalid WebSocket upgrade request.");
  }
});

websocketServer.on("connection", (socket, request) => {
  const requestUrl = new URL(request.url ?? "/", "http://localhost");
  const connection = {
    room: null as GameRoom | null,
    playerId: null as string | null,
    requestedRoomCode: requestUrl.searchParams.get("room"),
    windowStartedAt: Date.now(),
    messageCount: 0,
    lastPongAt: Date.now(),
  };
  connections.set(socket, connection);
  socket.on("pong", () => {
    connection.lastPongAt = Date.now();
  });
  socket.on("message", (data, isBinary) => {
    const now = Date.now();
    if (now - connection.windowStartedAt >= 1_000) {
      connection.windowStartedAt = now;
      connection.messageCount = 0;
    }
    connection.messageCount++;
    if (connection.messageCount > 120) {
      socket.close(1008, "Message rate exceeded");
      return;
    }
    const rawData = Array.isArray(data) ? Buffer.concat(data)
      : Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
    if (isBinary || rawData.byteLength > 2_048) {
      sendError(socket, "Message must be JSON and no larger than 2048 bytes.");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData.toString("utf8"));
    } catch {
      sendError(socket, "Malformed JSON.");
      return;
    }
    const message = validateMessage(parsed);
    if (!message) {
      sendError(socket, "Invalid message schema.");
      return;
    }
    if (message.type === "join") {
      if (connection.room || connection.playerId) {
        sendError(socket, "This connection has already joined.");
        return;
      }
      let room: GameRoom;
      if (connection.requestedRoomCode) {
        room = [...rooms].find((candidate) => candidate.isPrivate
          && candidate.roomCode === connection.requestedRoomCode)
          ?? createRoom(connection.requestedRoomCode);
        if (room.isFull) {
          sendError(socket, "Room is full");
          return;
        }
      } else {
        room = [...rooms].find((candidate) => !candidate.isPrivate
          && candidate.roomCode === null && !candidate.isFull)
          ?? createRoom();
      }
      const guest = `Guest_${Math.floor(1_000 + Math.random() * 9_000)}`;
      const fallbackName = uniqueGuestName(guest);
      let name = sanitizeName(message.name, fallbackName);
      if (/^Guest_\d{4}$/.test(name)) name = uniqueGuestName(name);
      try {
        const player = room.join(socket, name, message.classId);
        connection.room = room;
        connection.playerId = player.id;
      } catch (error) {
        sendError(socket, error instanceof Error ? error.message : "Unable to join a match.");
      }
      return;
    }
    if (!connection.room || !connection.playerId) {
      sendError(socket, "Join a match before sending gameplay messages.");
      return;
    }
    connection.room.receive(connection.playerId, message);
  });
  socket.on("close", () => {
    connection.room?.removeSocket(socket);
    connections.delete(socket);
  });
  socket.on("error", () => {
    connection.room?.removeSocket(socket);
    connections.delete(socket);
  });
});

function createRoom(roomCode: string | null = null): GameRoom {
  const room = new GameRoom((emptyRoom) => rooms.delete(emptyRoom), roomCode);
  rooms.add(room);
  return room;
}

function uniqueGuestName(initial: string): string {
  const isTaken = (name: string): boolean => [...rooms].some((room) => room.hasName(name));
  let name = initial;
  for (let attempt = 0; isTaken(name) && attempt < 9_000; attempt++) {
    name = `Guest_${Math.floor(1_000 + Math.random() * 9_000)}`;
  }
  if (isTaken(name)) throw new Error("No guest names are available.");
  return name;
}

function validateMessage(value: unknown): ClientMessage | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const message = value as Record<string, unknown>;
  const keys = Object.keys(message).sort().join(",");
  const finite = (input: unknown): input is number => typeof input === "number" && Number.isFinite(input);
  switch (message.type) {
    case "join":
      if (keys !== "classId,name,type" || typeof message.name !== "string" || message.name.length > 64
        || !isClassId(message.classId)) return null;
      return { type: "join", name: message.name, classId: message.classId };
    case "input":
      if (keys !== "ads,crouch,jump,moveF,moveR,pitch,seq,type,yaw"
        || !finite(message.seq) || !Number.isSafeInteger(message.seq) || message.seq < 0
        || !finite(message.moveF) || !finite(message.moveR) || !finite(message.yaw) || !finite(message.pitch)
        || typeof message.jump !== "boolean" || typeof message.crouch !== "boolean" || typeof message.ads !== "boolean") return null;
      return {
        type: "input", seq: message.seq,
        moveF: clampNumber(message.moveF, -1, 1), moveR: clampNumber(message.moveR, -1, 1),
        jump: message.jump, crouch: message.crouch, ads: message.ads,
        yaw: wrapNumber(message.yaw), pitch: clampNumber(message.pitch, -1.55, 1.55),
      };
    case "shoot":
      if (keys !== "ads,pitch,renderServerTime,type,yaw" || !finite(message.yaw) || !finite(message.pitch)
        || !finite(message.renderServerTime) || typeof message.ads !== "boolean") return null;
      return {
        type: "shoot", yaw: wrapNumber(message.yaw),
        pitch: clampNumber(message.pitch, -1.55, 1.55),
        renderServerTime: message.renderServerTime, ads: message.ads,
      };
    case "weapon":
      return keys === "slot,type" && (message.slot === "primary" || message.slot === "knife")
        ? { type: "weapon", slot: message.slot } : null;
    case "reload":
      return keys === "type" ? { type: "reload" } : null;
    case "class":
      return keys === "classId,type" && isClassId(message.classId)
        ? { type: "class", classId: message.classId } : null;
    case "ping":
      return keys === "t,type" && finite(message.t) ? { type: "ping", t: message.t } : null;
    case "pong":
      return keys === "id,type" && finite(message.id) && Number.isInteger(message.id)
        ? { type: "pong", id: message.id } : null;
    default:
      return null;
  }
}

function isClassId(value: unknown): value is ClassId {
  return value === "triggerman" || value === "hunter" || value === "runner";
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function wrapNumber(value: number): number {
  return ((value + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}

const heartbeat = setInterval(() => {
  const now = Date.now();
  for (const [socket, connection] of connections) {
    if (now - connection.lastPongAt > 30_000) {
      socket.terminate();
      continue;
    }
    if (socket.readyState === WebSocket.OPEN) socket.ping();
  }
}, 10_000);

websocketServer.on("error", (error) => {
  console.error("BLOCKSTRIKE WebSocket server error:", error);
});

server.on("clientError", (error, socket) => {
  console.warn("Rejected malformed HTTP request:", error.message);
  if (!socket.destroyed) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
});

server.once("error", (error: NodeJS.ErrnoException) => {
  clearInterval(heartbeat);
  if (error.code === "EADDRINUSE") {
    console.error(`BLOCKSTRIKE could not start: port ${PORT} is already in use.`);
    console.error("Stop the process using that port or set PORT to another available port.");
  } else {
    console.error(`BLOCKSTRIKE could not start on port ${PORT}: ${error.message}`);
  }
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : PORT;
  if (SERVE_CLIENT) console.log(`BLOCKSTRIKE ready — open http://localhost:${actualPort}`);
  else console.log(`BLOCKSTRIKE WebSocket server ready — ws://localhost:${actualPort}/ws`);
  console.log(`Health check: http://localhost:${actualPort}/health`);
  console.log(`Listening on 0.0.0.0:${actualPort}`);
});

function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(heartbeat);
  for (const room of rooms) room.dispose();
  for (const socket of connections.keys()) socket.close(1001, "Server shutting down");
  const timeout = setTimeout(() => {
    for (const socket of connections.keys()) socket.terminate();
    closeHttpServer();
  }, 1_500);
  timeout.unref();
  websocketServer.close(() => {
    clearTimeout(timeout);
    closeHttpServer();
  });
}

function closeHttpServer(): void {
  if (httpServerClosing) return;
  httpServerClosing = true;
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
