import { createReadStream, existsSync, realpathSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { GameRoom } from "./room";
import { GAME_MODES, isValidRoomCode, MAP_IDS, MAX_VOICE_PCM_BASE64, sanitizeName, SKIN_IDS, type ClassId, type ClientMessage, type GameMode, type MapId, type SkinId } from "../shared/types";

const PORT = Number(process.env.PORT) || 3000;
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65_535) {
  console.error(`Invalid PORT "${process.env.PORT}". Set PORT to an integer from 1 to 65535.`);
  process.exit(1);
}
const CLIENT_ROOT = resolve(process.cwd(), "dist/client");
const CLIENT_INDEX = join(CLIENT_ROOT, "index.html");
const SERVE_CLIENT = process.env.SERVE_CLIENT?.toLowerCase() !== "false";
const MAX_ACTIVE_ROOMS = 32;
const MAX_ACTIVE_CONNECTIONS = MAX_ACTIVE_ROOMS * 8;
const ALLOWED_ORIGINS = new Set([
  "https://blockstrike-fps.onrender.com",
  "https://blockstrike-server.onrender.com",
]);
for (const origin of process.env.ALLOWED_ORIGINS?.split(",").map((value) => value.trim()).filter(Boolean) ?? []) {
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) throw new Error("Origin must not include a path or trailing slash.");
    ALLOWED_ORIGINS.add(parsed.origin);
  } catch (error) {
    console.warn(`Ignoring invalid ALLOWED_ORIGINS entry "${origin}".`, error);
  }
}
if (SERVE_CLIENT && !existsSync(CLIENT_INDEX)) {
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
  gameplayWindowStartedAt: number;
  gameplayMessageCount: number;
  voiceStateWindowStartedAt: number;
  voiceStateMessageCount: number;
  voiceWindowStartedAt: number;
  voiceMessageCount: number;
  lastPongAt: number;
}>();

const contentTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff": "font/woff",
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
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) return false;
    const hostname = parsed.hostname.toLowerCase();
    if ((parsed.protocol === "http:" || parsed.protocol === "https:")
      && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname)) return true;
    if (parsed.protocol === "https:" && hostname.endsWith(".vercel.app")) return true;
    return ALLOWED_ORIGINS.has(parsed.origin);
  } catch {
    return false;
  }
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
  const title = status === 403 ? "Forbidden" : status === 404 ? "Not Found"
    : status === 503 ? "Service Unavailable" : "Bad Request";
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${title}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${message}`);
}

function sendError(socket: WebSocket, message: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(JSON.stringify({ type: "error", message }));
      socket.close(1008, "Invalid message");
    } catch (error) {
      console.warn("BLOCKSTRIKE could not send a WebSocket error response.", error);
      socket.terminate();
    }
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
  if (pathname.includes("\0")) {
    response.writeHead(400).end("Bad request");
    return;
  }
  let filePath = resolve(CLIENT_ROOT, pathname.replace(/^[/\\]+/, "") || "index.html");
  if (filePath !== CLIENT_ROOT && !filePath.startsWith(`${CLIENT_ROOT}${sep}`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    if (!existsSync(filePath)) {
      response.writeHead(404, { "x-content-type-options": "nosniff" }).end("Not found");
      return;
    }
    if (statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404, { "x-content-type-options": "nosniff" }).end("Not found");
      return;
    }
    const realRoot = realpathSync(CLIENT_ROOT);
    const realFile = realpathSync(filePath);
    const realRelative = relative(realRoot, realFile);
    if (realRelative === ".." || realRelative.startsWith(`..${sep}`) || isAbsolute(realRelative)) {
      response.writeHead(403).end();
      return;
    }
    filePath = realFile;
    response.writeHead(200, {
      "content-type": contentTypes[extname(filePath)] ?? "application/octet-stream",
      "cache-control": filePath === realpathSync(CLIENT_INDEX)
        ? "no-cache" : "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    const stream = createReadStream(filePath);
    stream.on("error", (error) => {
      console.error(`BLOCKSTRIKE static asset read failed (${pathname}):`, error);
      if (response.destroyed) return;
      if (!response.headersSent) {
        const status = "code" in error && error.code === "ENOENT" ? 404 : 500;
        response.writeHead(status, { "x-content-type-options": "nosniff" }).end(status === 404 ? "Not found" : "Unable to serve file");
      } else {
        response.destroy(error);
      }
    });
    response.on("close", () => {
      if (!stream.closed) stream.destroy();
    });
    stream.pipe(response);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      response.writeHead(404, { "x-content-type-options": "nosniff" }).end("Not found");
      return;
    }
    console.error(`BLOCKSTRIKE static request failed (${pathname}):`, error);
    if (!response.headersSent) writeJson(response, 500, { error: "Unable to serve the requested file." });
    else response.destroy(error instanceof Error ? error : undefined);
  }
}

const server = createServer((request, response) => {
  response.on("error", (error) => console.warn("BLOCKSTRIKE HTTP response failed.", error));
  try {
    if (!applyCors(request, response)) return;
    if (request.method === "OPTIONS") {
      response.writeHead(204, { allow: "GET, HEAD, OPTIONS" }).end();
      return;
    }
    const pathname = request.url?.split("?")[0] ?? "/";
    if (pathname === "/health") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { allow: "GET, HEAD, OPTIONS" }).end();
        return;
      }
      const body = JSON.stringify({
        ok: true, rooms: rooms.size,
        players: [...rooms].reduce((total, room) => total + room.humanCount, 0),
      });
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      response.end(request.method === "HEAD" ? undefined : body);
      return;
    }
    if (pathname === "/ws") {
      response.writeHead(426, { upgrade: "websocket", "content-type": "text/plain; charset=utf-8" })
        .end("WebSocket upgrade required.");
      return;
    }
    if (!SERVE_CLIENT) {
      writeJson(response, 503, { error: "The BLOCKSTRIKE frontend is deployed separately." });
      return;
    }
    serveStatic(request, response);
  } catch (error) {
    console.error("BLOCKSTRIKE HTTP request handler failed:", error);
    if (!response.headersSent) writeJson(response, 500, { error: "Internal server error." });
    else response.destroy(error instanceof Error ? error : undefined);
  }
});

// Hard transport cap is slightly above the 16 KB application limit so oversized
// signaling payloads are rejected cleanly by the schema handler instead of crashing the socket.
// Transport cap sits above the 8192-byte voice-data application limit so
// oversized packets are rejected by the schema handler instead of the socket.
const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 16_384 });

server.on("upgrade", (request, socket, head) => {
  try {
    if (shuttingDown) {
      rejectUpgrade(socket, 503, "Server is shutting down.");
      return;
    }
    if (connections.size >= MAX_ACTIVE_CONNECTIONS) {
      rejectUpgrade(socket, 503, "Server is at capacity. Try again shortly.");
      return;
    }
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
  try {
    const requestUrl = new URL(request.url ?? "/", "http://localhost");
    const now = Date.now();
    const connection = {
      room: null as GameRoom | null,
      playerId: null as string | null,
      requestedRoomCode: requestUrl.searchParams.get("room"),
      gameplayWindowStartedAt: now,
      gameplayMessageCount: 0,
      voiceStateWindowStartedAt: now,
      voiceStateMessageCount: 0,
      voiceWindowStartedAt: now,
      voiceMessageCount: 0,
      lastPongAt: now,
    };
    connections.set(socket, connection);
    socket.on("pong", () => {
      connection.lastPongAt = Date.now();
    });
    socket.on("message", (data, isBinary) => {
      try {
        const now = Date.now();
        const rawData = Array.isArray(data) ? Buffer.concat(data)
          : Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        if (isBinary || rawData.byteLength > 16_384) {
          sendError(socket, "Message must be JSON and within size limits.");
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
        if (message.type === "voice-state") {
          // Separate limiter: speaking/mic toggles never collide with gameplay.
          if (now - connection.voiceStateWindowStartedAt >= 1_000) {
            connection.voiceStateWindowStartedAt = now;
            connection.voiceStateMessageCount = 0;
          }
          connection.voiceStateMessageCount++;
          if (connection.voiceStateMessageCount > 60) {
            socket.close(1008, "Voice-state rate exceeded");
            return;
          }
          if (rawData.byteLength > 2_048) {
            sendError(socket, "voice-state message must be no larger than 2048 bytes.");
            return;
          }
        } else if (message.type === "voice-data") {
          // Separate 20 pkt/s limiter, up to 8192 bytes: never shares the
          // input/shoot limiter, so talking while shooting drops neither.
          if (rawData.byteLength > MAX_VOICE_PCM_BASE64 + 512) {
            sendError(socket, "voice-data packet exceeds the 8192 byte limit.");
            return;
          }
          if (now - connection.voiceWindowStartedAt >= 1_000) {
            connection.voiceWindowStartedAt = now;
            connection.voiceMessageCount = 0;
          }
          connection.voiceMessageCount++;
          if (connection.voiceMessageCount > 20) {
            // Voice relay is best-effort: silently drop excess packets to keep calls alive.
            return;
          }
        } else {
          if (now - connection.gameplayWindowStartedAt >= 1_000) {
            connection.gameplayWindowStartedAt = now;
            connection.gameplayMessageCount = 0;
          }
          connection.gameplayMessageCount++;
          if (connection.gameplayMessageCount > 120) {
            socket.close(1008, "Message rate exceeded");
            return;
          }
          if (rawData.byteLength > 2_048) {
            sendError(socket, "Gameplay message must be no larger than 2048 bytes.");
            return;
          }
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
              ?? createRoom(connection.requestedRoomCode, message.mapId ?? "ironworks", message.mode ?? "FFA");
            if (room.isFull) {
              sendError(socket, "Room is full");
              return;
            }
          } else {
            room = [...rooms].find((candidate) => !candidate.isPrivate
              && candidate.roomCode === null && !candidate.isFull)
              ?? createRoom();
          }
          connection.room = room;
          try {
            const guest = `Guest_${Math.floor(1_000 + Math.random() * 9_000)}`;
            const fallbackName = uniqueGuestName(guest);
            let name = sanitizeName(message.name, fallbackName);
            if (/^Guest_\d{4}$/.test(name)) name = uniqueGuestName(name);
            const player = room.join(socket, name, message.classId, message.skinId ?? "slate");
            connection.playerId = player.id;
          } catch (error) {
            if (room.humanCount === 0) {
              room.dispose();
              rooms.delete(room);
              connection.room = null;
            }
            sendError(socket, error instanceof Error ? error.message : "Unable to join a match.");
          }
          return;
        }
        if (!connection.room || !connection.playerId) {
          sendError(socket, "Join a match before sending gameplay messages.");
          return;
        }
        connection.room.receive(connection.playerId, message);
      } catch (error) {
        console.error("BLOCKSTRIKE WebSocket message dispatch failed:", error);
        sendError(socket, "The server could not process this message.");
      }
    });
    socket.on("close", () => {
      try {
        connection.room?.removeSocket(socket);
      } catch (error) {
        console.error("BLOCKSTRIKE disconnect cleanup failed:", error);
      } finally {
        connections.delete(socket);
      }
    });
    socket.on("error", (error) => {
      console.warn("BLOCKSTRIKE WebSocket connection error:", error);
      try {
        connection.room?.removeSocket(socket);
      } catch (cleanupError) {
        console.error("BLOCKSTRIKE socket-error cleanup failed:", cleanupError);
      } finally {
        connections.delete(socket);
      }
    });
  } catch (error) {
    console.error("BLOCKSTRIKE WebSocket connection setup failed:", error);
    socket.terminate();
  }
});

function createRoom(roomCode: string | null = null, mapId: MapId = "ironworks", mode: GameMode = "FFA"): GameRoom {
  if (rooms.size >= MAX_ACTIVE_ROOMS) throw new Error("The server is at room capacity. Try again shortly.");
  const room = new GameRoom((emptyRoom) => rooms.delete(emptyRoom), roomCode, mapId, mode);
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
    case "join": {
      const allowedKeys = new Set(["classId", "mode", "name", "skinId", "mapId", "type"]);
      if (!Object.keys(message).every((k) => allowedKeys.has(k))
        || typeof message.name !== "string" || message.name.length > 64
        || !isClassId(message.classId)) return null;
      if (message.mapId !== undefined && !MAP_IDS.includes(message.mapId as MapId)) return null;
      if (message.mode !== undefined && !GAME_MODES.includes(message.mode as GameMode)) return null;
      if (message.skinId !== undefined && !SKIN_IDS.includes(message.skinId as SkinId)) return null;
      return {
        type: "join", name: message.name, classId: message.classId,
        mapId: message.mapId as MapId | undefined,
        mode: message.mode as GameMode | undefined,
        skinId: message.skinId as SkinId | undefined,
      };
    }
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
    case "grenade":
      if (keys !== "pitch,type,yaw" || !finite(message.yaw) || !finite(message.pitch)) return null;
      return {
        type: "grenade",
        yaw: wrapNumber(message.yaw),
        pitch: clampNumber(message.pitch, -1.55, 1.55),
      };
    case "voice-state":
      if (keys !== "micOn,speaking,type"
        || typeof message.micOn !== "boolean" || typeof message.speaking !== "boolean") return null;
      return { type: "voice-state", micOn: message.micOn, speaking: message.speaking };
    case "voice-data":
      if (keys !== "pcm,type" || typeof message.pcm !== "string"
        || message.pcm.length === 0 || message.pcm.length > MAX_VOICE_PCM_BASE64
        || message.pcm.length % 4 !== 0
        || !/^[A-Za-z0-9+/]+={0,2}$/.test(message.pcm)) return null;
      return { type: "voice-data", pcm: message.pcm };
    case "weapon":
      return keys === "slot,type" && (message.slot === "primary" || message.slot === "knife")
        ? { type: "weapon", slot: message.slot } : null;
    case "reload":
      return keys === "type" ? { type: "reload" } : null;
    case "class":
      return keys === "classId,type" && isClassId(message.classId)
        ? { type: "class", classId: message.classId } : null;
    case "skin":
      return keys === "skinId,type" && SKIN_IDS.includes(message.skinId as SkinId)
        ? { type: "skin", skinId: message.skinId as SkinId } : null;
    case "vote-map":
      return keys === "mapId,type" && MAP_IDS.includes(message.mapId as MapId)
        ? { type: "vote-map", mapId: message.mapId as MapId } : null;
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
  return value === "vanguard" || value === "phantom" || value === "strider"
    || value === "breacher" || value === "marshal" || value === "bastion" || value === "longshot";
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
    try {
      if (now - connection.lastPongAt > 30_000) {
        socket.terminate();
        continue;
      }
      if (socket.readyState === WebSocket.OPEN) socket.ping();
    } catch (error) {
      console.warn("BLOCKSTRIKE WebSocket heartbeat failed; terminating the connection.", error);
      socket.terminate();
    }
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

let shutdownExitCode = 0;

function shutdown(exitCode = 0): void {
  if (exitCode === 1) shutdownExitCode = 1;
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
  server.close(() => process.exit(shutdownExitCode));
}

process.on("SIGINT", () => shutdown());
process.on("SIGTERM", () => shutdown());
process.on("uncaughtException", (error) => {
  console.error("BLOCKSTRIKE uncaught exception; shutting down safely.", error);
  shutdown(1);
});
process.on("unhandledRejection", (reason) => {
  console.error("BLOCKSTRIKE unhandled rejection; shutting down safely.", reason);
  shutdown(1);
});
