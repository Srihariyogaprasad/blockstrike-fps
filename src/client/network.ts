import { stepPlayerPhysics } from "../shared/physics";
import { clamp, isValidRoomCode, type ClassId, type InputPacket, type PhysicsState, type PublicPlayer, type ServerMessage, type WeaponSlot } from "../shared/types";
import type { InputSnapshot } from "./input";

export type ConnectionStatus = "connecting" | "connected" | "disconnected" | "error";
const REMOTE_RENDER_DELAY_MS = 100;

function makePhysics(player: PublicPlayer): PhysicsState {
  return {
    position: { ...player.position },
    velocity: { ...player.velocity },
    onGround: player.onGround,
    crouching: player.crouching,
    isSliding: player.isSliding,
    coyoteTime: 0,
    jumpBuffer: 0,
    slideTime: 0,
  };
}

export class NetworkClient {
  private socket: WebSocket | null = null;
  private name = "Guest_0000";
  private classId: ClassId = "triggerman";
  private roomCode: string | null = null;
  private activeClassId: ClassId = "triggerman";
  private activeWeaponSlot: WeaponSlot = "primary";
  private lastWeaponSwitchAt = -Infinity;
  private playerId: string | null = null;
  private sequence = 0;
  private pendingInputs: InputPacket[] = [];
  private prediction: PhysicsState | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempts = 0;
  private stopped = false;
  private playerList: PublicPlayer[] = [];
  private serverTimeOffset = 0;
  private hasServerTimeOffset = false;

  constructor(
    private readonly onMessage: (message: ServerMessage) => void,
    private readonly onStatus: (status: ConnectionStatus) => void,
    private readonly onError: (message: string) => void,
  ) {}

  get isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN && this.playerId !== null;
  }

  get id(): string | null {
    return this.playerId;
  }

  get players(): PublicPlayer[] {
    return this.playerList;
  }

  get estimatedServerTime(): number {
    return Date.now() + this.serverTimeOffset;
  }

  get renderServerTime(): number {
    return this.estimatedServerTime - REMOTE_RENDER_DELAY_MS;
  }

  get predictedPosition(): { x: number; y: number; z: number } | null {
    return this.prediction ? { ...this.prediction.position } : null;
  }

  get selectedClass(): ClassId {
    return this.classId;
  }

  get weaponSlot(): WeaponSlot {
    return this.activeWeaponSlot;
  }

  connect(name: string, classId: ClassId, roomCode: string | null): void {
    this.name = name;
    this.classId = classId;
    this.roomCode = roomCode;
    this.lastWeaponSwitchAt = -Infinity;
    this.serverTimeOffset = 0;
    this.hasServerTimeOffset = false;
    this.stopped = false;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  chooseClass(classId: ClassId): void {
    this.classId = classId;
    this.send({ type: "class", classId });
  }

  sendInput(input: InputSnapshot): void {
    if (!this.isConnected) return;
    const packet: InputPacket = { type: "input", seq: ++this.sequence, ...input };
    this.pendingInputs.push(packet);
    if (this.prediction) stepPlayerPhysics(this.prediction, packet, this.activeClassId, undefined, this.activeWeaponSlot);
    this.send(packet);
  }

  shoot(yaw: number, pitch: number, ads: boolean): void {
    this.send({ type: "shoot", yaw, pitch, ads, renderServerTime: this.renderServerTime });
  }

  toggleWeapon(): void {
    const now = performance.now();
    if (now - this.lastWeaponSwitchAt < 180) return;
    this.lastWeaponSwitchAt = now;
    this.activeWeaponSlot = this.activeWeaponSlot === "primary" ? "knife" : "primary";
    this.send({ type: "weapon", slot: this.activeWeaponSlot });
  }

  reload(): void {
    this.send({ type: "reload" });
  }

  neutralInput(yaw = 0, pitch = 0): void {
    this.sendInput({
      moveF: 0, moveR: 0, jump: false, crouch: false, ads: false, yaw, pitch,
    });
  }

  reconnectNow(): void {
    this.stopped = false;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.socket && this.socket.readyState < WebSocket.CLOSING) this.socket.close();
    this.reconnectTimer = window.setTimeout(() => this.openSocket(), 100);
  }

  disconnect(): void {
    this.stopped = true;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.socket?.close(1000, "Client closed");
  }

  private openSocket(): void {
    if (this.stopped) return;
    if (this.socket && this.socket.readyState < WebSocket.CLOSING) return;
    this.onStatus("connecting");
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.buildSocketUrl());
    } catch (error) {
      this.stopped = true;
      console.error("BLOCKSTRIKE WebSocket URL is invalid.", error);
      this.onStatus("error");
      this.onError(error instanceof Error ? error.message : "The configured WebSocket URL is invalid.");
      return;
    }
    this.socket = socket;

    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this.onStatus("connected");
      this.send({ type: "join", name: this.name, classId: this.classId });
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send({ type: "ping", t: performance.now() });
      }, 1_000);
    });
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      if (typeof event.data !== "string") return;
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        this.onStatus("error");
        return;
      }
      if (message.type === "error") {
        this.stopped = true;
        this.onStatus("error");
      }
      if (message.type === "joined") {
        this.observeServerTime(message.serverTime);
        this.playerId = message.id;
        this.playerList = message.players;
        const local = message.players.find((player) => player.id === this.playerId);
        if (local) {
          this.prediction = makePhysics(local);
          this.activeClassId = local.classId;
          this.activeWeaponSlot = local.weaponSlot;
        }
        this.pendingInputs = [];
        this.sequence = 0;
      } else if (message.type === "snapshot") {
        this.playerList = message.players;
        const local = message.players.find((player) => player.id === this.playerId);
        this.observeServerTime(message.serverTime, local?.ping ?? 0);
        this.reconcile(message);
      } else if (message.type === "playerJoined") {
        this.playerList = [...this.playerList.filter((player) => player.id !== message.player.id), message.player];
      } else if (message.type === "playerLeft") {
        this.playerList = this.playerList.filter((player) => player.id !== message.id);
      } else if (message.type === "ammo") {
        if (this.playerId) {
          this.playerList = this.playerList.map((player) => player.id === this.playerId
            ? { ...player, ammo: message.ammo, reloading: message.reloading, reloadProgress: message.reloadProgress }
            : player);
        }
      } else if (message.type === "ping") {
        this.send({ type: "pong", id: message.id });
      }
      this.onMessage(message);
    });
    socket.addEventListener("close", () => {
      if (this.socket !== socket) return;
      this.playerId = null;
      this.prediction = null;
      this.activeWeaponSlot = "primary";
      this.playerList = [];
      this.pendingInputs = [];
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      if (!this.stopped) {
        this.onStatus("disconnected");
        this.scheduleReconnect();
      }
    });
    socket.addEventListener("error", () => this.onStatus("error"));
  }

  private reconcile(snapshot: Extract<ServerMessage, { type: "snapshot" }>): void {
    const local = snapshot.players.find((player) => player.id === this.playerId);
    if (!local) return;
    this.activeClassId = local.classId;
    this.activeWeaponSlot = local.weaponSlot;
    this.pendingInputs = this.pendingInputs.filter((input) => input.seq > snapshot.lastProcessedSeq);
    const authoritative = makePhysics(local);
    if (!this.prediction) {
      this.prediction = authoritative;
    } else {
      const error = {
        x: this.prediction.position.x - authoritative.position.x,
        y: this.prediction.position.y - authoritative.position.y,
        z: this.prediction.position.z - authoritative.position.z,
      };
      const distance = Math.hypot(error.x, error.y, error.z);
      if (distance > 0.25) {
        this.prediction = authoritative;
      } else {
        const blend = clamp(distance * 0.7, 0.08, 0.65);
        this.prediction.position.x -= error.x * blend;
        this.prediction.position.y -= error.y * blend;
        this.prediction.position.z -= error.z * blend;
        this.prediction.velocity = authoritative.velocity;
        this.prediction.onGround = authoritative.onGround;
        this.prediction.crouching = authoritative.crouching;
      }

    }
    for (const input of this.pendingInputs) {
      stepPlayerPhysics(this.prediction, input, this.activeClassId, undefined, this.activeWeaponSlot);
    }
  }

  private observeServerTime(serverTime: number, roundTripMs = 0): void {
    if (!Number.isFinite(serverTime)) return;
    const oneWayEstimate = clamp(roundTripMs / 2, 0, 110);
    const observedOffset = serverTime + oneWayEstimate - Date.now();
    if (!this.hasServerTimeOffset) {
      this.serverTimeOffset = observedOffset;
      this.hasServerTimeOffset = true;
      return;
    }
    this.serverTimeOffset += clamp(observedOffset - this.serverTimeOffset, -30, 30) * 0.12;
  }

  private buildSocketUrl(): string {
    if (this.roomCode !== null && !isValidRoomCode(this.roomCode)) {
      throw new Error("Room codes must contain 4–6 uppercase letters or numbers.");
    }
    const configured = import.meta.env.VITE_WS_URL?.trim();
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const url = configured
      ? new URL(configured, location.href)
      : new URL(`${protocol}//${location.host}/ws`);
    if (url.protocol === "https:") url.protocol = "wss:";
    else if (url.protocol === "http:") url.protocol = "ws:";
    if (url.protocol !== "ws:" && url.protocol !== "wss:") {
      throw new Error("VITE_WS_URL must use ws://, wss://, http://, or https://.");
    }
    const path = url.pathname.replace(/\/+$/, "");
    if (!path.endsWith("/ws")) url.pathname = `${path}/ws` || "/ws";
    if (this.roomCode) url.searchParams.set("room", this.roomCode);
    return url.toString();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    const delay = Math.min(8_000, 500 * 2 ** this.reconnectAttempts);
    this.reconnectAttempts++;
    this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
  }

  private send(message: unknown): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}
