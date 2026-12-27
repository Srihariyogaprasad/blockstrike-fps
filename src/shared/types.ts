export const FIXED_DT = 1 / 60;
export const SNAPSHOT_INTERVAL_MS = 50;
export const MAX_PLAYERS = 8;
export const PLAYER_WIDTH = 0.7;
export const PLAYER_DEPTH = 0.7;
export const STAND_HEIGHT = 1.8;
export const CROUCH_HEIGHT = 1.15;
export const STAND_EYE_Y = 1.58;
export const CROUCH_EYE_Y = 0.98;
export const HEAD_HEIGHT = 0.45;
export const HEAD_WIDTH = 0.5;
export const MAX_HORIZONTAL_SPEED = 18.5;
export const STEP_HEIGHT = 0.5;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,6}$/;

// --- Combat balance constants (PART 1) ---
// Bot tuning: bots are strictly weaker than humans.
export const BOT_MAX_HP = 60;
export const BOT_SPEED_MULTIPLIER = 0.68;
// Bot hitbox forgiveness (only for target.isBot === true).
export const BOT_BODY_EXTRA_XZ = 0.20;
export const BOT_BODY_EXTRA_Y = 0.10;
export const BOT_HEAD_EXTRA = 0.16;
// Human-vs-human fair competitive hitboxes (identical for both humans).
export const HUMAN_BODY_EXTRA_XZ = 0.08;
export const HUMAN_BODY_EXTRA_Y = 0.05;
export const HUMAN_HEAD_EXTRA_XZ = 0.06;
export const HUMAN_HEAD_EXTRA_Y = 0.04;
// Bot threat behaviour timing.
export const BOT_REACTION_MIN_MS = 450;
export const BOT_REACTION_MAX_MS = 650;
export const BOT_SPREAD_MIN_RAD = 0.065;
export const BOT_SPREAD_MAX_RAD = 0.095;
export const BOT_BURST_MIN = 2;
export const BOT_BURST_MAX = 3;
export const BOT_COVER_MIN_MS = 1_500;
export const BOT_COVER_MAX_MS = 2_500;
// Bot damage multiplier vs humans (capped per shot).
export const BOT_DAMAGE_MULTIPLIER = 0.55;
export const BOT_MAX_DAMAGE_PER_SHOT = 28;
// Knives: reach 3.0 units, +20% speed (handled via KNIFE speed boost in physics).

export type Vec3 = { x: number; y: number; z: number };
export type AABB = { min: Vec3; max: Vec3; material: "floor" | "wall" | "cover" | "crate" | "platform" };
export type MatchPhase = "PLAYING" | "ENDED";
export type ClassId = "triggerman" | "hunter" | "runner";
export type WeaponSlot = "primary" | "knife";

export interface InputPacket {
  type: "input";
  seq: number;
  moveF: number;
  moveR: number;
  jump: boolean;
  crouch: boolean;
  ads: boolean;
  yaw: number;
  pitch: number;
}

export interface ShootPacket {
  type: "shoot";
  yaw: number;
  pitch: number;
  renderServerTime: number;
  ads: boolean;
}

export type ClientMessage =
  | { type: "join"; name: string; classId: ClassId }
  | InputPacket
  | ShootPacket
  | { type: "weapon"; slot: WeaponSlot }
  | { type: "reload" }
  | { type: "class"; classId: ClassId }
  | { type: "ping"; t: number }
  | { type: "pong"; id: number };

export interface PhysicsState {
  position: Vec3;
  velocity: Vec3;
  onGround: boolean;
  crouching: boolean;
  isSliding: boolean;
  coyoteTime: number;
  jumpBuffer: number;
  slideTime: number;
}

export interface PlayerState {
  id: string;
  name: string;
  classId: ClassId;
  queuedClassId: ClassId | null;
  physics: PhysicsState;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  score: number;
  kills: number;
  deaths: number;
  headshots: number;
  streak: number;
  ammo: number;
  reloadingUntil: number;
  respawnAt: number;
  weaponSlot: WeaponSlot;
  lastWeaponSwitchAt: number;
  lastKnifeAt: number;
  lastShotAt: number;
  shotBloom: number;
  lastDamageAt: number;
  spawnedAt: number;
  deadUntil: number;
  alive: boolean;
  lastProcessedSeq: number;
  inputs: InputPacket[];
  heldInput: InputPacket | null;
  history: HistoryFrame[];
  rttMs: number;
  lastKillAt: number;
  multiKills: number;
  bot: boolean;
  botTarget: number;
  botTargetId: string | null;
  botReactionUntil: number;
  botLastKnownPosition: Vec3 | null;
  botLostAt: number;
  botStrafeDirection: number;
  botStrafeUntil: number;
  botNextJumpAt: number;
  botFireAt: number;
  botBurstLeft: number;
  botCoverUntil: number;
  botPeekPauseUntil: number;
  lastKiller: string;
  lastWeapon: string;
  ads: boolean;
}

export interface HistoryFrame {
  time: number;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  isSliding: boolean;
  onGround: boolean;
  alive: boolean;
  spawnedAt: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  classId: ClassId;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  score: number;
  kills: number;
  deaths: number;
  headshots: number;
  streak: number;
  ammo: number;
  weaponSlot: WeaponSlot;
  reloading: boolean;
  reloadProgress: number;
  alive: boolean;
  onGround: boolean;
  crouching: boolean;
  isSliding: boolean;
  spawnShield: boolean;
  deadUntil: number;
  lastKiller: string;
  lastWeapon: string;
  ping: number;
  bot: boolean;
}

export interface KillEvent {
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  multiKill: number;
  streak: number;
  scoreAward: number;
  airOrSlide: boolean;
}

export type ServerMessage =
  | { type: "joined"; id: string; name: string; roomCode: string | null; players: PublicPlayer[]; phase: MatchPhase; timeLeft: number; serverTime: number }
  | { type: "snapshot"; players: PublicPlayer[]; phase: MatchPhase; timeLeft: number; lastProcessedSeq: number; serverTime: number }
  | { type: "playerJoined"; player: PublicPlayer }
  | { type: "playerLeft"; id: string }
  | {
      type: "shot"; shooterId: string; origin: Vec3; end: Vec3; hitPoint: Vec3;
      hitEntityId: string | null; hit: boolean; wallHit: boolean; bot: boolean;
      classId: ClassId; weaponSlot: WeaponSlot; damage: number; headshot: boolean;
      blocked: "shield" | null; isKill: boolean; remainingHp: number | null;
    }
  | { type: "hit"; headshot: boolean; damage: number; weaponSlot: WeaponSlot; blocked: "shield" | null; isKill: boolean }
  | { type: "damage"; damage: number; headshot: boolean; source: Vec3; hitPoint: Vec3; weaponSlot: WeaponSlot }
  | { type: "ammo"; ammo: number; reloading: boolean; reloadProgress: number }
  | { type: "kill"; event: KillEvent }
  | { type: "matchEnd"; podium: PublicPlayer[]; timeLeft: number }
  | { type: "matchStart"; timeLeft: number }
  | { type: "ping"; id: number; serverTime: number }
  | { type: "pong"; t: number; serverTime: number }
  | { type: "error"; message: string };

export const clamp = (value: number, min: number, max: number): number =>
  Number.isNaN(value) ? min : Math.min(max, Math.max(min, value));

export function wrapYaw(yaw: number): number {
  if (!Number.isFinite(yaw)) return 0;
  const wrapped = ((yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return wrapped;
}

export function sanitizeName(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[^a-zA-Z0-9 _-]/g, "").trim().slice(0, 16);
  return cleaned || fallback;
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === "string" && ROOM_CODE_PATTERN.test(value);
}
