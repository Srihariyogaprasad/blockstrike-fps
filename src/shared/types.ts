export const FIXED_DT = 1 / 60;
export const SNAPSHOT_INTERVAL_MS = 40;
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
export const LADDER_CLIMB_SPEED = 6.5;
export const MAX_VOICE_PCM_BASE64 = 8192;

// --- Frag Grenade constants ---
export const GRENADE_MAX_CARRIED = 2;
export const GRENADE_START_COUNT = 1;
export const GRENADE_RECHARGE_MS = 18_000;
export const GRENADE_COOLDOWN_MS = 700;
export const GRENADE_FUSE_MS = 2_200;
export const GRENADE_BLAST_RADIUS = 8.5;
export const GRENADE_MAX_DAMAGE = 105;
export const GRENADE_MIN_DAMAGE = 20;
export const GRENADE_RESTITUTION = 0.45;
export const GRENADE_THROW_SPEED = 21;
export const GRENADE_THROW_UP = 5.5;
export const GRENADE_GRAVITY = 20;
export const GRENADE_KILL_SCORE = 125;
export const GRENADE_RADIUS = 0.16;
export const BOT_GRENADE_COOLDOWN_MS = 18_000;

// --- Combat balance constants (Equal & fair competitive tuning) ---
// Bots share the same class HP pool, movement speed, and weapon damage rules as humans.
export const BOT_SPEED_MULTIPLIER = 1.0;
// Bot hitbox forgiveness (small & fair; human-vs-human stays strictly symmetrical).
export const BOT_BODY_EXTRA_XZ = 0.08;
export const BOT_BODY_EXTRA_Y = 0.05;
export const BOT_HEAD_EXTRA = 0.06;
// Human-vs-human fair competitive hitboxes (identical for both humans).
export const HUMAN_BODY_EXTRA_XZ = 0.08;
export const HUMAN_BODY_EXTRA_Y = 0.05;
export const HUMAN_HEAD_EXTRA_XZ = 0.06;
export const HUMAN_HEAD_EXTRA_Y = 0.04;
// Bot threat behaviour timing (human-like, fair).
export const BOT_REACTION_MIN_MS = 320;
export const BOT_REACTION_MAX_MS = 450;
export const BOT_SPREAD_MIN_RAD = 0.04;
export const BOT_SPREAD_MAX_RAD = 0.065;
export const BOT_BURST_MIN = 2;
export const BOT_BURST_MAX = 4;
export const BOT_COVER_MIN_MS = 1_100;
export const BOT_COVER_MAX_MS = 1_900;
// Equal damage multiplier (1.0 = identical weapons & damage rules for all players).
export const BOT_DAMAGE_MULTIPLIER = 1.0;
export const BOT_MAX_DAMAGE_PER_SHOT = 120;
// Knives: reach 3.0 units, +20% speed (handled via KNIFE speed boost in physics).

export type Vec3 = { x: number; y: number; z: number };
export type AABB = { min: Vec3; max: Vec3; material: "floor" | "wall" | "cover" | "crate" | "platform" };
export interface LadderZone {
  id: string;
  min: Vec3;
  max: Vec3;
  normal: Vec3; // outward normal facing climber
}
export interface JumpPad {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  launchVy: number;
  boostX: number;
  boostZ: number;
}
export interface PublicGrenade {
  id: string;
  ownerId: string;
  position: Vec3;
  velocity: Vec3;
  fuseEndsAt: number;
  thrownAt: number;
}
export type MatchPhase = "PLAYING" | "ENDED";
export type ClassId = "triggerman" | "hunter" | "runner" | "vince" | "detective" | "commando" | "marksman";
export type WeaponSlot = "primary" | "knife";
export type GameMode = "FFA" | "TDM" | "GUNGAME";
export type MapId = "outpost" | "sandstorm" | "neonyard";
export type SkinId = "tactical" | "carbon" | "solar" | "crimson" | "arctic";
export type TeamId = "red" | "blue";
export const GAME_MODES: GameMode[] = ["FFA", "TDM", "GUNGAME"];
export const MAP_IDS: MapId[] = ["outpost", "sandstorm", "neonyard"];
export const SKIN_IDS: SkinId[] = ["tactical", "carbon", "solar", "crimson", "arctic"];
export const GUNGAME_ORDER: ClassId[] = ["triggerman", "runner", "marksman", "vince", "detective", "commando", "hunter"];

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

export interface GrenadePacket {
  type: "grenade";
  yaw: number;
  pitch: number;
}

export type VoiceStateMessage = { type: "voice-state"; micOn: boolean; speaking: boolean };

export type VoiceDataMessage = { type: "voice-data"; pcm: string };

export type ClientMessage =
  | { type: "join"; name: string; classId: ClassId; mapId?: MapId; mode?: GameMode; skinId?: SkinId }
  | InputPacket
  | ShootPacket
  | GrenadePacket
  | { type: "weapon"; slot: WeaponSlot }
  | { type: "reload" }
  | { type: "class"; classId: ClassId }
  | { type: "skin"; skinId: SkinId }
  | { type: "vote-map"; mapId: MapId }
  | { type: "ping"; t: number }
  | { type: "pong"; id: number }
  | VoiceDataMessage
  | VoiceStateMessage;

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
  grenades: number;
  grenadeRechargeAt: number;
  lastGrenadeAt: number;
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
  botNextGrenadeAt: number;
  botTargetSeenSince: number;
  speaking: boolean;
  micOn: boolean;
  team: TeamId | null;
  skinId: SkinId;
  gunTier: number;
  shotsFired: number;
  shotsHit: number;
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
  grenades: number;
  grenadeRechargeProgress: number;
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
  speaking: boolean;
  team: TeamId | null;
  skinId: SkinId;
  gunTier: number;
  shotsFired: number;
  shotsHit: number;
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
  distance: number;
  noScope: boolean;
}

export type ServerMessage =
  | { type: "joined"; id: string; name: string; roomCode: string | null; players: PublicPlayer[]; grenades: PublicGrenade[]; phase: MatchPhase; timeLeft: number; serverTime: number; mapId: MapId; mode: GameMode }
  | { type: "snapshot"; players: PublicPlayer[]; grenades: PublicGrenade[]; phase: MatchPhase; timeLeft: number; lastProcessedSeq: number; serverTime: number; mapId: MapId; mode: GameMode }
  | { type: "playerJoined"; player: PublicPlayer }
  | { type: "playerLeft"; id: string }
  | {
      type: "shot"; shooterId: string; origin: Vec3; end: Vec3; hitPoint: Vec3;
      hitEntityId: string | null; hit: boolean; wallHit: boolean; bot: boolean;
      classId: ClassId; weaponSlot: WeaponSlot; damage: number; headshot: boolean;
      blocked: "shield" | null; isKill: boolean; remainingHp: number | null;
    }
  | { type: "explosion"; id: string; ownerId: string; position: Vec3; radius: number }
  | { type: "hit"; headshot: boolean; damage: number; weaponSlot: WeaponSlot | "grenade"; blocked: "shield" | null; isKill: boolean }
  | { type: "damage"; damage: number; headshot: boolean; source: Vec3; hitPoint: Vec3; weaponSlot: WeaponSlot | "grenade" }
  | { type: "ammo"; ammo: number; reloading: boolean; reloadProgress: number }
  | { type: "kill"; event: KillEvent }
  | { type: "matchEnd"; podium: PublicPlayer[]; timeLeft: number; maps: MapId[]; winnerTeam: TeamId | null; winnerId: string | null; mode: GameMode }
  | { type: "matchStart"; timeLeft: number; mapId: MapId; mode: GameMode }
  | { type: "mapVotes"; votes: Partial<Record<MapId, number>> }
  | { type: "ping"; id: number; serverTime: number }
  | { type: "pong"; t: number; serverTime: number }
  | { type: "voice-state"; fromId: string; micOn: boolean; speaking: boolean }
  | { type: "voice-data"; fromId: string; pcm: string }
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
