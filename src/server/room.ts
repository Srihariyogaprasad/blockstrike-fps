import { randomUUID } from "node:crypto";
import { KILL_PLANE_Y } from "../shared/map";
import { getMap, MAPS, type MapDefinition } from "../shared/maps";
import {
  BOT_BURST_MAX, BOT_BURST_MIN, BOT_BODY_EXTRA_XZ, BOT_BODY_EXTRA_Y, BOT_COVER_MAX_MS,
  BOT_COVER_MIN_MS, BOT_DAMAGE_MULTIPLIER, BOT_GRENADE_COOLDOWN_MS, BOT_HEAD_EXTRA, BOT_MAX_DAMAGE_PER_SHOT,
  BOT_REACTION_MAX_MS, BOT_REACTION_MIN_MS, BOT_SPREAD_MAX_RAD, BOT_SPREAD_MIN_RAD, BOT_SPEED_MULTIPLIER,
  clamp, CROUCH_EYE_Y, FIXED_DT,
  GRENADE_BLAST_RADIUS, GRENADE_COOLDOWN_MS, GRENADE_FUSE_MS, GRENADE_GRAVITY, GRENADE_KILL_SCORE,
  GRENADE_MAX_CARRIED, GRENADE_MAX_DAMAGE, GRENADE_MIN_DAMAGE, GRENADE_RADIUS, GRENADE_RECHARGE_MS,
  GRENADE_RESTITUTION, GRENADE_START_COUNT, GRENADE_THROW_SPEED, GRENADE_THROW_UP,
  MAX_PLAYERS, MAX_VOICE_PCM_BASE64, SNAPSHOT_INTERVAL_MS, STAND_EYE_Y,
  GUNGAME_ORDER, MAP_IDS,
  type ClassId, type ClientMessage, type GameMode, type HistoryFrame, type InputPacket, type KillEvent,
  type MapId, type MatchPhase, type PhysicsState, type PlayerState, type PublicGrenade, type PublicPlayer,
  type ServerMessage, type SkinId, type TeamId, type Vec3, type WeaponSlot,
  wrapYaw,
} from "../shared/types";
import { getAimDirection, playerBodyBoxes, playerShotBoxes, rayAabb, stepPlayerPhysics } from "../shared/physics";
import { CLASS_ORDER, KNIFE_REACH, WEAPONS } from "../shared/weapons";
import WebSocket from "ws";

const MATCH_MS = 240_000;
const END_SCREEN_MS = 12_000;
const TDM_KILL_TARGET = 30;
const SPAWN_SHIELD_MS = 1_500;
const RESPAWN_MS = 3_000;
const HISTORY_MS = 300;
const MAX_HISTORY_FRAMES = 18;
const MAX_REWIND_MS = 220;
const BLOOM_RESET_MS = 180;
const MAX_SHOT_DISTANCE = 115;
const WEAPON_SWITCH_MS = 180;
const KNIFE_COOLDOWN_MS = 420;
const BOT_NAMES = ["[BOT] Alpha", "[BOT] Bravo", "[BOT] Charlie", "[BOT] Delta"];

type RoomClient = { socket: WebSocket; player: PlayerState };
interface ActiveGrenade {
  id: string;
  ownerId: string;
  position: Vec3;
  velocity: Vec3;
  thrownAt: number;
  fuseEndsAt: number;
}

function emptyPhysics(position: Vec3): PhysicsState {
  return {
    position: { ...position },
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    crouching: false,
    isSliding: false,
    coyoteTime: 0,
    jumpBuffer: 0,
    slideTime: 0,
  };
}

function publicPlayer(player: PlayerState, now: number): PublicPlayer {
  const weapon = WEAPONS[player.classId] ?? WEAPONS.triggerman;
  return {
    id: player.id,
    name: player.name,
    classId: player.classId,
    position: { ...player.physics.position },
    velocity: { ...player.physics.velocity },
    yaw: player.yaw,
    pitch: player.pitch,
    health: player.health,
    maxHealth: player.maxHealth,
    score: player.score,
    kills: player.kills,
    deaths: player.deaths,
    headshots: player.headshots,
    streak: player.streak,
    ammo: player.ammo,
    weaponSlot: player.weaponSlot,
    reloading: player.reloadingUntil > now,
    reloadProgress: player.reloadingUntil > now
      ? clamp(1 - (player.reloadingUntil - now) / weapon.reloadMs, 0, 1) : 0,
    grenades: clamp(player.grenades, 0, GRENADE_MAX_CARRIED),
    grenadeRechargeProgress: player.grenades < GRENADE_MAX_CARRIED && player.grenadeRechargeAt > now
      ? clamp(1 - (player.grenadeRechargeAt - now) / GRENADE_RECHARGE_MS, 0, 1) : 0,
    alive: player.alive,
    onGround: player.physics.onGround,
    crouching: player.physics.crouching,
    isSliding: player.physics.isSliding,
    spawnShield: player.alive && now - player.spawnedAt < SPAWN_SHIELD_MS,
    deadUntil: player.deadUntil,
    lastKiller: player.lastKiller,
    lastWeapon: player.lastWeapon,
    ping: player.rttMs,
    bot: player.bot,
    speaking: player.speaking && player.micOn,
    team: player.team,
    skinId: player.skinId,
    gunTier: player.gunTier,
    shotsFired: player.shotsFired,
    shotsHit: player.shotsHit,
  };
}

function makePlayer(name: string, classId: ClassId, bot = false): PlayerState {
  const id = bot ? `bot-${randomUUID()}` : randomUUID();
  const weapon = WEAPONS[classId];
  return {
    id, name, classId, queuedClassId: null, physics: emptyPhysics({ x: 0, y: 0, z: 0 }),
    yaw: 0, pitch: 0, health: weapon.maxHealth, maxHealth: weapon.maxHealth,
    score: 0, kills: 0, deaths: 0, headshots: 0, streak: 0,
    ammo: weapon.magazine, reloadingUntil: 0, respawnAt: 0,
    weaponSlot: "primary", lastWeaponSwitchAt: -Infinity, lastKnifeAt: -Infinity, lastShotAt: -Infinity,
    shotBloom: 0,
    grenades: GRENADE_START_COUNT, grenadeRechargeAt: 0, lastGrenadeAt: -Infinity,
    lastDamageAt: 0, spawnedAt: 0, deadUntil: 0, alive: true,
    lastProcessedSeq: 0, inputs: [], heldInput: null, history: [], rttMs: 0,
    lastKillAt: -Infinity, multiKills: 0, bot, botTarget: 0,
    botTargetId: null, botReactionUntil: 0, botLastKnownPosition: null, botLostAt: 0,
    botStrafeDirection: 1, botStrafeUntil: 0, botNextJumpAt: 0, botFireAt: 0,
    botBurstLeft: 0, botCoverUntil: 0, botPeekPauseUntil: 0,
    botNextGrenadeAt: 0, botTargetSeenSince: 0,
    speaking: false, micOn: false,
    team: null, skinId: "tactical", gunTier: 0, shotsFired: 0, shotsHit: 0,
    lastKiller: "", lastWeapon: "", ads: false,
  };
}

export class GameRoom {
  readonly id = randomUUID();
  readonly roomCode: string | null;
  readonly isPrivate: boolean;
  private readonly clients = new Map<string, RoomClient>();
  private phase: MatchPhase = "PLAYING";
  private phaseEndsAt = Date.now() + MATCH_MS;
  private tickHandle: NodeJS.Timeout;
  private lastSnapshotAt = 0;
  private pingSequence = 0;
  private readonly pendingPings = new Map<string, Map<number, number>>();
  private disposed = false;
  private waitingTimeLeft: number | null = null;
  private consecutiveTickErrors = 0;
  private mapDef: MapDefinition;
  private readonly mapVotes = new Map<string, MapId>();
  private pendingWinnerId: string | null = null;

  constructor(
    private readonly onEmpty: (room: GameRoom) => void,
    roomCode: string | null = null,
    mapId: MapId = "outpost",
    readonly mode: GameMode = "FFA",
  ) {
    this.roomCode = roomCode;
    this.isPrivate = roomCode !== null;
    this.mapDef = MAPS[mapId] ?? getMap("outpost");
    this.tickHandle = setInterval(() => this.runTick(), 1000 / 60);
  }

  get mapId(): MapId {
    return this.mapDef.id;
  }

  private sameTeam(a: PlayerState, b: PlayerState): boolean {
    return this.mode === "TDM" && a.team !== null && a.team === b.team;
  }

  private teamKills(team: TeamId): number {
    return this.getAllPlayers()
      .filter((p) => p.team === team)
      .reduce((total, p) => total + Math.max(0, p.kills || 0), 0);
  }

  private assignTeams(): void {
    if (this.mode !== "TDM") {
      for (const p of this.getAllPlayers()) p.team = null;
      return;
    }
    let red = 0;
    let blue = 0;
    for (const p of this.getAllPlayers()) {
      if (red <= blue) {
        p.team = "red";
        red++;
      } else {
        p.team = "blue";
        blue++;
      }
    }
  }

  get humanCount(): number {
    return this.clients.size;
  }

  get isFull(): boolean {
    return this.humanCount >= MAX_PLAYERS;
  }

  private get isWaitingForPlayers(): boolean {
    return this.isPrivate && this.humanCount < 2;
  }

  private timeLeft(now: number): number {
    if (this.isWaitingForPlayers) return clamp(this.waitingTimeLeft ?? MATCH_MS, 0, MATCH_MS);
    if (!Number.isFinite(this.phaseEndsAt)) return MATCH_MS;
    return clamp(this.phaseEndsAt - now, 0, this.phase === "ENDED" ? END_SCREEN_MS : MATCH_MS);
  }

  hasName(name: string): boolean {
    return this.getAllPlayers().some((player) => player.name === name);
  }

  join(socket: WebSocket, name: string, classId: ClassId, skinId: SkinId = "tactical"): PlayerState {
    if (this.isFull) throw new Error("Room is full");
    const wasWaiting = this.isWaitingForPlayers;
    const now = Date.now();
    const player = makePlayer(name, classId);
    player.skinId = skinId;
    this.clients.set(player.id, { socket, player });
    this.pendingPings.set(player.id, new Map());
    this.syncBots();
    this.assignTeams();
    this.spawn(player, now);
    const startedMatch = wasWaiting && !this.isWaitingForPlayers;
    if (startedMatch) {
      const remaining = clamp(this.waitingTimeLeft ?? MATCH_MS, 0, MATCH_MS);
      this.waitingTimeLeft = null;
      this.phase = "PLAYING";
      this.phaseEndsAt = now + remaining;
    } else if (this.isWaitingForPlayers) {
      this.enterWaitingState(now);
    }
    this.send(socket, {
      type: "joined", id: player.id, name: player.name, roomCode: this.roomCode,
      players: this.getAllPlayers().map((entry) => publicPlayer(entry, now)),
      grenades: this.publicGrenades(),
      phase: this.phase,
      timeLeft: this.timeLeft(now), serverTime: now,
      mapId: this.mapDef.id, mode: this.mode,
    });
    this.broadcast({ type: "playerJoined", player: publicPlayer(player, Date.now()) }, socket);
    if (startedMatch) this.broadcast({
      type: "matchStart", timeLeft: clamp(this.phaseEndsAt - now, 0, MATCH_MS),
      mapId: this.mapDef.id, mode: this.mode,
    }, socket);
    return player;
  }

  receive(playerId: string, message: ClientMessage): void {
    const player = this.clients.get(playerId)?.player;
    if (!player) return;
    const now = Date.now();
    switch (message.type) {
      case "input":
        if (player.inputs.length >= 8) player.inputs.shift();
        player.inputs.push(message);
        break;
      case "shoot":
        this.shoot(player, message.yaw, message.pitch, message.renderServerTime, message.ads, now);
        break;
      case "grenade":
        this.throwGrenade(player, message.yaw, message.pitch, now);
        break;
      case "voice-state": {
        player.micOn = message.micOn;
        player.speaking = message.micOn && message.speaking;
        const senderSocket = this.clients.get(player.id)?.socket;
        this.broadcast({
          type: "voice-state", fromId: player.id, micOn: player.micOn, speaking: player.speaking,
        }, senderSocket);
        break;
      }
      case "voice-data":
        this.relayVoiceData(player, message.pcm);
        break;
      case "weapon":
        this.switchWeapon(player, message.slot, now);
        break;
      case "reload":
        this.beginReload(player, now);
        break;
      case "class":
        if (this.mode !== "GUNGAME") player.queuedClassId = message.classId;
        break;
      case "skin":
        player.skinId = message.skinId;
        break;
      case "vote-map":
        this.mapVotes.set(player.id, message.mapId);
        this.broadcastMapVotes();
        break;
      case "ping":
        {
          const socket = this.clients.get(playerId)?.socket;
          if (socket) this.send(socket, { type: "pong", t: message.t, serverTime: now });
        }
        break;
      case "pong":
        this.acceptPong(player, message.id, now);
        break;
      case "join":
        break;
    }
  }

  removeSocket(socket: WebSocket): void {
    for (const [id, client] of this.clients) {
      if (client.socket !== socket) continue;
      this.clients.delete(id);
      this.mapVotes.delete(id);
      client.player.inputs.length = 0;
      client.player.heldInput = null;
      this.pendingPings.delete(id);
      if (this.disposed) {
        if (this.clients.size === 0) this.onEmpty(this);
        return;
      }
      for (const bot of this.bots) {
        if (bot.botTargetId === id) {
          bot.botTargetId = null;
          bot.botLastKnownPosition = null;
          bot.botLostAt = Date.now();
        }
      }
      this.broadcast({ type: "playerLeft", id });
      this.syncBots();
      if (this.isPrivate && this.humanCount < 2) this.enterWaitingState(Date.now());
      if (this.clients.size === 0) {
        this.dispose();
        this.onEmpty(this);
      }
      return;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.tickHandle);
    this.pendingPings.clear();
  }

  private getAllPlayers(): PlayerState[] {
    return [
      ...[...this.clients.values()].map(({ player }) => player),
      ...this.bots,
    ];
  }

  private bots: PlayerState[] = [];
  private grenades: ActiveGrenade[] = [];

  private broadcastMapVotes(): void {
    const votes: Partial<Record<MapId, number>> = {};
    for (const mapId of this.mapVotes.values()) votes[mapId] = (votes[mapId] ?? 0) + 1;
    this.broadcast({ type: "mapVotes", votes });
  }

  private syncBots(): void {
    const desired = this.isPrivate ? 0
      : Math.max(0, 5 - this.clients.size);
    let changed = false;
    while (this.bots.length > desired) {
      const removed = this.bots.pop();
      changed = true;
      if (removed) {
        for (const bot of this.bots) if (bot.botTargetId === removed.id) bot.botTargetId = null;
      }
    }
    while (this.bots.length < desired) {
      const index = this.bots.length;
      const classId = CLASS_ORDER[index % CLASS_ORDER.length] ?? "triggerman";
      const botName = BOT_NAMES[index] ?? `[BOT] Unit-${index + 1}`;
      const bot = makePlayer(botName, classId, true);
      bot.botTarget = (index * 4) % this.mapDef.waypoints.length;
      bot.botNextGrenadeAt = Date.now() + 8_000 + Math.random() * 10_000;
      this.spawn(bot, Date.now());
      this.bots.push(bot);
      changed = true;
    }
    if (changed) this.assignTeams();
  }

  private spawn(player: PlayerState, now: number): void {
    if (this.mode === "GUNGAME") {
      player.classId = GUNGAME_ORDER[Math.min(player.gunTier, GUNGAME_ORDER.length - 1)] ?? "triggerman";
    } else if (player.queuedClassId && isClassId(player.queuedClassId)) {
      player.classId = player.queuedClassId;
    }
    player.queuedClassId = null;
    if (!isClassId(player.classId)) player.classId = "triggerman";
    const enemies = this.getAllPlayers().filter((other) => other !== player && other.alive);
    let spawnPool = this.mapDef.spawns;
    if (this.mode === "TDM" && player.team) {
      const teamSide = spawnPool.filter((p) => (player.team === "red" ? p.x <= 0 : p.x >= 0));
      if (teamSide.length >= 2) spawnPool = teamSide;
    }
    const candidates = spawnPool.map((point) => {
      const nearest = enemies.reduce((distance, enemy) => Math.min(distance, Math.hypot(
        enemy.physics.position.x - point.x, enemy.physics.position.z - point.z,
      )), Number.POSITIVE_INFINITY);
      const occupied = enemies.some((enemy) =>
        Math.abs(enemy.physics.position.x - point.x) < 1
        && Math.abs(enemy.physics.position.z - point.z) < 1,
      );
      return { point, nearest, occupied };
    });
    const safeCandidates = candidates.filter((candidate) => !candidate.occupied);
    const pool = safeCandidates.length ? safeCandidates : candidates;
    const safest = pool.reduce((distance, candidate) => Math.max(distance, candidate.nearest), -Infinity);
    const tied = pool.filter((candidate) => candidate.nearest >= safest - 0.01);
    const selected = tied[Math.floor(Math.random() * tied.length)]?.point ?? this.mapDef.spawns[0]!;
    player.physics = emptyPhysics(selected);
    player.yaw = Math.atan2(selected.x, selected.z);
    player.pitch = 0;
    const weapon = WEAPONS[player.classId];
    player.health = weapon.maxHealth;
    player.maxHealth = weapon.maxHealth;
    player.ammo = weapon.magazine;
    player.reloadingUntil = 0;
    player.respawnAt = 0;
    player.weaponSlot = this.mode === "GUNGAME" && player.gunTier >= GUNGAME_ORDER.length ? "knife" : "primary";
    player.lastWeaponSwitchAt = -Infinity;
    player.lastKnifeAt = -Infinity;
    player.lastShotAt = -Infinity;
    player.shotBloom = 0;
    player.grenades = Math.max(player.grenades, GRENADE_START_COUNT);
    player.grenadeRechargeAt = player.grenades < GRENADE_MAX_CARRIED ? now + GRENADE_RECHARGE_MS : 0;
    player.lastGrenadeAt = -Infinity;
    player.lastDamageAt = now;
    player.spawnedAt = now;
    player.deadUntil = 0;
    player.alive = true;
    player.ads = false;
    player.inputs.length = 0;
    player.heldInput = null;
    player.history.length = 0;
    player.botTargetId = null;
    player.botReactionUntil = now;
    player.botFireAt = 0;
    player.botLastKnownPosition = null;
    player.botLostAt = 0;
    player.botBurstLeft = 0;
    player.botCoverUntil = 0;
    player.botPeekPauseUntil = 0;
    player.botTargetSeenSince = 0;
  }

  private beginReload(player: PlayerState, now: number): void {
    const weapon = WEAPONS[player.classId];
    if (this.phase !== "PLAYING" || !player.alive || player.ammo >= weapon.magazine
      || player.reloadingUntil > now) return;
    player.reloadingUntil = now + weapon.reloadMs;
    this.sendAmmo(player, now);
  }

  private switchWeapon(player: PlayerState, slot: WeaponSlot, now: number): void {
    if (this.mode === "GUNGAME" && player.gunTier >= GUNGAME_ORDER.length) return;
    if (this.phase !== "PLAYING" || !player.alive || player.weaponSlot === slot) return;
    if (now - player.lastWeaponSwitchAt < WEAPON_SWITCH_MS) return;
    player.weaponSlot = slot;
    player.lastWeaponSwitchAt = now;
    player.reloadingUntil = 0;
  }

  private shoot(
    player: PlayerState,
    rawYaw: number,
    rawPitch: number,
    renderServerTime: number,
    ads: boolean,
    now: number,
  ): void {
    if (this.phase !== "PLAYING" || !player.alive
      || ![rawYaw, rawPitch, renderServerTime, now].every(Number.isFinite)) return;
    player.yaw = wrapYaw(rawYaw);
    player.pitch = clamp(rawPitch, -1.55, 1.55);
    player.ads = ads;
    const weapon = WEAPONS[player.classId] ?? WEAPONS.triggerman;
    const magazine = weapon.magazine;
    player.ammo = clamp(Number.isFinite(player.ammo) ? player.ammo : 0, 0, magazine);
    if (!Number.isFinite(player.reloadingUntil)) {
      player.ammo = magazine;
      player.reloadingUntil = 0;
    } else if (player.reloadingUntil > 0 && now >= player.reloadingUntil) {
      player.ammo = magazine;
      player.reloadingUntil = 0;
    }
    if (player.reloadingUntil > now) return;
    if (player.weaponSlot === "knife") {
      this.knifeAttack(player, player.yaw, player.pitch, now);
      return;
    }
    if (player.ammo <= 0) {
      this.beginReload(player, now);
      return;
    }
    if (Number.isFinite(player.lastShotAt) && now - player.lastShotAt < weapon.fireIntervalMs * 0.85) return;

    const timeSinceLastShot = now - player.lastShotAt;
    player.lastShotAt = now;
    player.ammo = Math.max(0, player.ammo - 1);
    player.spawnedAt = Math.min(player.spawnedAt, now - SPAWN_SHIELD_MS);
    if (player.ammo === 0) this.beginReload(player, now);

    if (timeSinceLastShot >= BLOOM_RESET_MS) player.shotBloom = 0;
    const maxSpread = ads ? weapon.maxAdsSpread : weapon.maxHipSpread;
    const spread = Math.min(maxSpread, weapon.firstShotSpread + player.shotBloom);
    player.shotBloom = Math.min(
      Math.max(0, maxSpread - weapon.firstShotSpread),
      player.shotBloom + weapon.bloomPerShot,
    );
    const yaw = player.yaw;
    const pitch = player.pitch;
    const forward = getAimDirection(yaw, pitch);
    const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
    const up = { x: Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch) };
    const eyeY = player.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y;
    const origin = { ...player.physics.position, y: player.physics.position.y + eyeY };
    // Full server-side rewind: what you see on screen is what you hit.
    const rewindMs = clamp(now - renderServerTime, 0, MAX_REWIND_MS);
    const rewindTime = now - rewindMs;
    const pellets = Math.max(1, Math.min(8, weapon.pellets || 1));
    player.shotsFired++;
    let anyHit = false;
    for (let pellet = 0; pellet < pellets; pellet++) {
      const spreadAngle = Math.random() * Math.PI * 2;
      const spreadRadius = Math.sqrt(Math.random()) * spread;
      // Shotgun cone: golden-angle pellet offsets inside pelletSpread.
      let pelletH = 0;
      let pelletV = 0;
      if (pellets > 1) {
        const pa = pellet * 2.399963 + Math.random() * 0.6;
        const pr = weapon.pelletSpread * Math.sqrt((pellet + 0.5) / pellets);
        pelletH = Math.cos(pa) * pr;
        pelletV = Math.sin(pa) * pr;
      }
      const horizontalOffset = Math.cos(spreadAngle) * spreadRadius + pelletH;
      const verticalOffset = Math.sin(spreadAngle) * spreadRadius + pelletV;
      const direction = {
        x: forward.x + right.x * horizontalOffset + up.x * verticalOffset,
        y: forward.y + up.y * verticalOffset,
        z: forward.z + right.z * horizontalOffset + up.z * verticalOffset,
      };
      const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
      direction.x /= length;
      direction.y /= length;
      direction.z /= length;
      // Validate this pellet against walls FIRST so it can never pass through.
      const wallDist = this.mapDef.blocks.reduce((nearest, block) => {
        const distance = rayAabb(origin, direction, block, MAX_SHOT_DISTANCE);
        return distance === null ? nearest : Math.min(nearest, distance);
      }, Number.POSITIVE_INFINITY);
      let target: PlayerState | null = null;
      let targetDistance = Math.min(wallDist, MAX_SHOT_DISTANCE);
      let headshot = false;
      let targetProtectedAtRenderTime = false;
      for (const other of this.getAllPlayers()) {
        if (other === player || !other.alive || this.sameTeam(player, other)) continue;
        const frame = this.positionAt(other, rewindTime);
        if (!frame || !frame.alive) continue;
        const boxes = other.bot
          ? playerShotBoxes(frame.position, frame.crouching, {
            bodyHorizontal: BOT_BODY_EXTRA_XZ, bodyVertical: BOT_BODY_EXTRA_Y,
            headHorizontal: BOT_HEAD_EXTRA, headVertical: BOT_HEAD_EXTRA,
          })
          : playerShotBoxes(frame.position, frame.crouching);
        const headDist = rayAabb(origin, direction, boxes.head, MAX_SHOT_DISTANCE);
        const bodyDist = rayAabb(origin, direction, boxes.body, MAX_SHOT_DISTANCE);
        const hitHead = headDist !== null && (bodyDist === null || headDist <= bodyDist);
        const distance = hitHead ? headDist : bodyDist;
        if (distance !== null && distance < targetDistance) {
          target = other;
          targetDistance = distance;
          headshot = hitHead;
          targetProtectedAtRenderTime = rewindTime - frame.spawnedAt < SPAWN_SHIELD_MS;
        }
      }
      const shotDistance = target ? targetDistance : Math.min(wallDist, MAX_SHOT_DISTANCE);
      const end = {
        x: origin.x + direction.x * shotDistance,
        y: origin.y + direction.y * shotDistance,
        z: origin.z + direction.z * shotDistance,
      };
      let damageResult = null as ReturnType<GameRoom["applyDamage"]>;
      if (target) {
        // Fair shotgun falloff: full damage close, tapering at long range.
        const falloff = pellets > 1 && targetDistance > 25
          ? Math.max(0.5, 1 - (targetDistance - 25) / 150)
          : 1;
        const rawDamage = (headshot ? weapon.headDamage : weapon.bodyDamage) * falloff;
        damageResult = this.applyDamage(
          player, target, rawDamage, headshot, origin, end, now, "primary", targetProtectedAtRenderTime,
        );
        if (damageResult && damageResult.damage > 0) anyHit = true;
      }
      this.broadcast({
        type: "shot", shooterId: player.id, origin, end, hitPoint: end,
        hitEntityId: target?.id ?? null, hit: target !== null,
        wallHit: target === null && wallDist <= MAX_SHOT_DISTANCE,
        bot: player.bot, classId: player.classId, weaponSlot: "primary",
        damage: damageResult?.damage ?? 0, headshot: target ? headshot : false,
        blocked: damageResult?.blocked ?? null, isKill: damageResult?.isKill ?? false,
        remainingHp: target ? damageResult?.remainingHp ?? target.health : null,
      });
    }
    if (anyHit) player.shotsHit++;
    this.sendAmmo(player, now);
  }

  private knifeAttack(player: PlayerState, rawYaw: number, rawPitch: number, now: number): void {
    if (this.phase !== "PLAYING" || !player.alive || player.reloadingUntil > now
      || ![rawYaw, rawPitch, now].every(Number.isFinite)
      || (Number.isFinite(player.lastKnifeAt) && now - player.lastKnifeAt < KNIFE_COOLDOWN_MS)) return;
    player.lastKnifeAt = now;
    player.spawnedAt = Math.min(player.spawnedAt, now - SPAWN_SHIELD_MS);
    const yaw = wrapYaw(rawYaw);
    const pitch = clamp(rawPitch, -1.55, 1.55);
    const direction = getAimDirection(yaw, pitch);
    const origin = {
      ...player.physics.position,
      y: player.physics.position.y + (player.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y),
    };
    const wallDist = this.mapDef.blocks.reduce((nearest, block) => {
      const distance = rayAabb(origin, direction, block, KNIFE_REACH);
      return distance === null ? nearest : Math.min(nearest, distance);
    }, Number.POSITIVE_INFINITY);
    let target: PlayerState | null = null;
    let targetDistance = Math.min(KNIFE_REACH, wallDist);
    let headshot = false;
    for (const other of this.getAllPlayers()) {
      if (other === player || !other.alive || this.sameTeam(player, other)) continue;
      const boxes = playerBodyBoxes(other.physics.position, other.physics.crouching);
      const headDist = rayAabb(origin, direction, boxes.head, KNIFE_REACH);
      const bodyDist = rayAabb(origin, direction, boxes.body, KNIFE_REACH);
      const hitHead = headDist !== null && (bodyDist === null || headDist <= bodyDist);
      const distance = hitHead ? headDist : bodyDist;
      if (distance !== null && distance < targetDistance && distance < wallDist) {
        target = other;
        targetDistance = distance;
        headshot = hitHead;
      }
    }
    const endDistance = target ? targetDistance : Math.min(KNIFE_REACH, wallDist);
    const end = {
      x: origin.x + direction.x * endDistance,
      y: origin.y + direction.y * endDistance,
      z: origin.z + direction.z * endDistance,
    };
    const damageResult = target
      ? this.applyDamage(player, target, headshot ? 110 : 60, headshot, origin, end, now, "knife")
      : null;
    this.broadcast({
      type: "shot", shooterId: player.id, origin, end, hitPoint: end,
      hitEntityId: target?.id ?? null, hit: target !== null,
      wallHit: target === null && wallDist <= KNIFE_REACH,
      bot: player.bot, classId: player.classId, weaponSlot: "knife",
      damage: damageResult?.damage ?? 0, headshot: target ? headshot : false,
      blocked: damageResult?.blocked ?? null, isKill: damageResult?.isKill ?? false,
      remainingHp: target ? damageResult?.remainingHp ?? target.health : null,
    });
  }

  private throwGrenade(player: PlayerState, rawYaw: number, rawPitch: number, now: number): void {
    if (this.phase !== "PLAYING" || !player.alive
      || ![rawYaw, rawPitch, now].every(Number.isFinite)) return;
    if (player.grenades <= 0) return;
    if (Number.isFinite(player.lastGrenadeAt) && now - player.lastGrenadeAt < GRENADE_COOLDOWN_MS) return;

    player.yaw = wrapYaw(rawYaw);
    player.pitch = clamp(rawPitch, -1.55, 1.55);
    player.lastGrenadeAt = now;
    player.grenades = Math.max(0, player.grenades - 1);
    if (player.grenades < GRENADE_MAX_CARRIED && player.grenadeRechargeAt <= now) {
      player.grenadeRechargeAt = now + GRENADE_RECHARGE_MS;
    }
    // Break thrower's spawn shield immediately on throw
    player.spawnedAt = Math.min(player.spawnedAt, now - SPAWN_SHIELD_MS);

    const aimDir = getAimDirection(player.yaw, player.pitch);
    const eyeY = player.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y;
    const origin: Vec3 = {
      x: player.physics.position.x + aimDir.x * 0.55,
      y: player.physics.position.y + eyeY - 0.12 + aimDir.y * 0.35,
      z: player.physics.position.z + aimDir.z * 0.55,
    };
    const velocity: Vec3 = {
      x: aimDir.x * GRENADE_THROW_SPEED + player.physics.velocity.x * 0.2,
      y: aimDir.y * GRENADE_THROW_SPEED + GRENADE_THROW_UP + player.physics.velocity.y * 0.12,
      z: aimDir.z * GRENADE_THROW_SPEED + player.physics.velocity.z * 0.2,
    };
    this.grenades.push({
      id: randomUUID(),
      ownerId: player.id,
      position: origin,
      velocity,
      thrownAt: now,
      fuseEndsAt: now + GRENADE_FUSE_MS,
    });
  }

  private tickGrenades(now: number): void {
    const dt = FIXED_DT;
    for (let index = this.grenades.length - 1; index >= 0; index--) {
      const g = this.grenades[index]!;
      g.velocity.y -= GRENADE_GRAVITY * dt;

      // Move axis-by-axis with bounce against map blocks
      const nextX = g.position.x + g.velocity.x * dt;
      if (this.grenadeCollides({ x: nextX, y: g.position.y, z: g.position.z })) {
        g.velocity.x = -g.velocity.x * GRENADE_RESTITUTION;
        g.velocity.z *= 0.85;
      } else {
        g.position.x = nextX;
      }

      const nextZ = g.position.z + g.velocity.z * dt;
      if (this.grenadeCollides({ x: g.position.x, y: g.position.y, z: nextZ })) {
        g.velocity.z = -g.velocity.z * GRENADE_RESTITUTION;
        g.velocity.x *= 0.85;
      } else {
        g.position.z = nextZ;
      }

      const nextY = g.position.y + g.velocity.y * dt;
      if (this.grenadeCollides({ x: g.position.x, y: nextY, z: g.position.z })) {
        if (Math.abs(g.velocity.y) < 1.3) {
          g.velocity.y = 0;
        } else {
          g.velocity.y = -g.velocity.y * GRENADE_RESTITUTION;
        }
        // Ground rolling damping
        g.velocity.x *= 0.86;
        g.velocity.z *= 0.86;
      } else {
        g.position.y = nextY;
      }

      if (g.position.y < KILL_PLANE_Y) {
        this.grenades.splice(index, 1);
        continue;
      }

      if (now >= g.fuseEndsAt) {
        this.grenades.splice(index, 1);
        this.detonateGrenade(g, now);
      }
    }
  }

  private grenadeCollides(pos: Vec3): boolean {
    const r = GRENADE_RADIUS;
    return this.mapDef.blocks.some((box) =>
      pos.x + r > box.min.x && pos.x - r < box.max.x
      && pos.y + r > box.min.y && pos.y - r < box.max.y
      && pos.z + r > box.min.z && pos.z - r < box.max.z,
    );
  }

  private detonateGrenade(grenade: ActiveGrenade, now: number): void {
    this.broadcast({
      type: "explosion",
      id: grenade.id,
      ownerId: grenade.ownerId,
      position: { ...grenade.position },
      radius: GRENADE_BLAST_RADIUS,
    });
    if (this.phase !== "PLAYING") return;

    const owner = this.getAllPlayers().find((p) => p.id === grenade.ownerId) ?? null;
    for (const target of this.getAllPlayers()) {
      if (!target.alive) continue;
      if (owner && target.id !== owner.id && this.sameTeam(owner, target)) continue;
      const targetCenter: Vec3 = {
        x: target.physics.position.x,
        y: target.physics.position.y + (target.physics.crouching ? 0.58 : 0.9),
        z: target.physics.position.z,
      };
      const dx = targetCenter.x - grenade.position.x;
      const dy = targetCenter.y - grenade.position.y;
      const dz = targetCenter.z - grenade.position.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance > GRENADE_BLAST_RADIUS) continue;

      const t = clamp(distance / GRENADE_BLAST_RADIUS, 0, 1);
      let damage = GRENADE_MAX_DAMAGE + (GRENADE_MIN_DAMAGE - GRENADE_MAX_DAMAGE) * t;

      // Strict wall occlusion: ray-vs-AABB from blast center to target center mass
      if (distance > 0.2 && !this.hasLineOfSight(grenade.position, targetCenter, distance)) {
        damage *= 0.2;
      }

      // Self-damage capped at 0.5x max so players can't glitch kills
      const isSelf = owner !== null && target.id === owner.id;
      if (isSelf) {
        damage = Math.min(damage * 0.5, GRENADE_MAX_DAMAGE * 0.5);
        // Never self-kill directly to prevent abuse
        if (target.health - damage <= 0) damage = Math.max(0, target.health - 1);
      }
      damage = Math.round(damage);
      if (damage <= 0) continue;

      if (owner && !isSelf) {
        this.applyDamage(owner, target, damage, false, grenade.position, targetCenter, now, "grenade");
      } else {
        // Apply self damage without kill credit
        target.health = Math.max(1, target.health - damage);
        target.lastDamageAt = now;
        const victimSocket = this.clients.get(target.id)?.socket;
        if (victimSocket) {
          this.send(victimSocket, {
            type: "damage",
            damage,
            headshot: false,
            source: grenade.position,
            hitPoint: targetCenter,
            weaponSlot: "grenade",
          });
        }
      }
    }
  }

  private publicGrenades(): PublicGrenade[] {
    return this.grenades.map((g) => ({
      id: g.id,
      ownerId: g.ownerId,
      position: { ...g.position },
      velocity: { ...g.velocity },
      fuseEndsAt: g.fuseEndsAt,
      thrownAt: g.thrownAt,
    }));
  }

  private applyDamage(
    shooter: PlayerState, target: PlayerState, damage: number, headshot: boolean,
    origin: Vec3, hitPoint: Vec3, now: number, weaponSlot: WeaponSlot | "grenade", protectedAtShot = false,
  ): { damage: number; blocked: "shield" | null; isKill: boolean; remainingHp: number } | null {
    if (!target.alive || this.phase !== "PLAYING") return null;
    // Friendly fire is strictly OFF in TDM (server never trusts clients on this).
    if (shooter !== target && this.sameTeam(shooter, target)) {
      return { damage: 0, blocked: null, isKill: false, remainingHp: target.health };
    }
    const targetMaxHealth = (WEAPONS[target.classId] ?? WEAPONS.triggerman).maxHealth;
    target.maxHealth = targetMaxHealth;
    if (protectedAtShot || now - target.spawnedAt < SPAWN_SHIELD_MS) {
      const shooterSocket = this.clients.get(shooter.id)?.socket;
      if (shooterSocket) this.send(shooterSocket, {
        type: "hit", headshot, damage: 0, weaponSlot, blocked: "shield", isKill: false,
      });
      return { damage: 0, blocked: "shield", isKill: false, remainingHp: target.health };
    }
    const health = Number.isFinite(target.health) ? clamp(target.health, 0, targetMaxHealth) : targetMaxHealth;
    // Equal & fair damage rules for humans and bots alike (BOT_DAMAGE_MULTIPLIER = 1.0).
    let appliedDamage = Math.max(0, Number.isFinite(damage) ? damage : 0);
    if (shooter.bot && !target.bot) {
      appliedDamage = Math.min(Math.max(0, Number.isFinite(damage) ? damage * BOT_DAMAGE_MULTIPLIER : 0),
        BOT_MAX_DAMAGE_PER_SHOT);
    }
    target.health = Math.max(0, health - appliedDamage);
    target.lastDamageAt = now;
    const shooterSocket = this.clients.get(shooter.id)?.socket;
    const isKill = target.health === 0;
    if (shooterSocket) this.send(shooterSocket, {
      type: "hit", headshot, damage: appliedDamage, weaponSlot, blocked: null, isKill,
    });
    const victimSocket = this.clients.get(target.id)?.socket;
    if (victimSocket) this.send(victimSocket, {
      type: "damage", damage: appliedDamage, headshot, source: origin, hitPoint, weaponSlot,
    });
    if (isKill) this.kill(shooter, target, headshot, now, weaponSlot);
    return { damage: appliedDamage, blocked: null, isKill, remainingHp: target.health };
  }

  private sendAmmo(player: PlayerState, now: number): void {
    const socket = this.clients.get(player.id)?.socket;
    if (!socket) return;
    const weapon = WEAPONS[player.classId];
    this.send(socket, {
      type: "ammo",
      ammo: clamp(Number.isFinite(player.ammo) ? player.ammo : 0, 0, weapon.magazine),
      reloading: player.reloadingUntil > now,
      reloadProgress: player.reloadingUntil > now
        ? clamp(1 - (player.reloadingUntil - now) / weapon.reloadMs, 0, 1) : 0,
    });
  }

  private positionAt(player: PlayerState, at: number): HistoryFrame | null {
    const frames = player.history;
    if (!frames.length) return {
      time: at, position: { ...player.physics.position },
      velocity: { ...player.physics.velocity }, yaw: player.yaw, pitch: player.pitch,
      crouching: player.physics.crouching, isSliding: player.physics.isSliding,
      onGround: player.physics.onGround, alive: player.alive, spawnedAt: player.spawnedAt,
    };
    let before = frames[0]!;
    for (const after of frames) {
      if (after.time >= at) {
        if (after === before || after.time <= before.time) return after;
        const fraction = clamp((at - before.time) / (after.time - before.time), 0, 1);
        return {
          time: at,
          position: {
            x: before.position.x + (after.position.x - before.position.x) * fraction,
            y: before.position.y + (after.position.y - before.position.y) * fraction,
            z: before.position.z + (after.position.z - before.position.z) * fraction,
          },
          velocity: {
            x: before.velocity.x + (after.velocity.x - before.velocity.x) * fraction,
            y: before.velocity.y + (after.velocity.y - before.velocity.y) * fraction,
            z: before.velocity.z + (after.velocity.z - before.velocity.z) * fraction,
          },
          yaw: wrapYaw(before.yaw + wrapYaw(after.yaw - before.yaw) * fraction),
          pitch: before.pitch + (after.pitch - before.pitch) * fraction,
          crouching: fraction < 0.5 ? before.crouching : after.crouching,
          isSliding: fraction < 0.5 ? before.isSliding : after.isSliding,
          onGround: fraction < 0.5 ? before.onGround : after.onGround,
          alive: fraction < 0.5 ? before.alive : after.alive,
          spawnedAt: fraction < 0.5 ? before.spawnedAt : after.spawnedAt,
        };
      }
      before = after;
    }
    return frames[frames.length - 1] ?? null;
  }

  private kill(killer: PlayerState, victim: PlayerState, headshot: boolean, now: number, weaponSlot: WeaponSlot | "grenade"): void {
    if (!victim.alive || killer === victim || this.phase !== "PLAYING") return;
    victim.alive = false;
    victim.respawnAt = now + RESPAWN_MS;
    victim.deadUntil = victim.respawnAt;
    const weapon = WEAPONS[killer.classId] ?? WEAPONS.triggerman;
    const multiKills = Number.isFinite(killer.multiKills) ? Math.max(0, killer.multiKills) : 0;
    const multiKill = Number.isFinite(killer.lastKillAt) && now - killer.lastKillAt <= 5_000
      ? multiKills + 1 : 1;
    killer.lastKillAt = now;
    killer.multiKills = Math.max(0, multiKill);
    killer.kills = Math.max(0, (Number.isFinite(killer.kills) ? killer.kills : 0) + 1);
    killer.streak = Math.max(0, (Number.isFinite(killer.streak) ? killer.streak : 0) + 1);
    const airOrSlide = !killer.physics.onGround || killer.physics.isSliding;
    const baseScore = weaponSlot === "grenade" ? GRENADE_KILL_SCORE : weaponSlot === "knife" ? 125 : 100;
    const scoreAward = baseScore + (headshot ? 50 : 0) + (airOrSlide ? 25 : 0);
    killer.score = Math.max(0, (Number.isFinite(killer.score) ? killer.score : 0) + scoreAward);
    if (headshot) {
      const headshots = Number.isFinite(killer.headshots) ? killer.headshots : 0;
      killer.headshots = Math.max(0, headshots + 1);
    }
    victim.deaths = Math.max(0, (Number.isFinite(victim.deaths) ? victim.deaths : 0) + 1);
    victim.streak = 0;
    const weaponLabel = weaponSlot === "grenade" ? "[BOMB]" : weaponSlot === "knife" ? "[KNIFE]" : weapon.weaponName;
    victim.lastKiller = killer.name;
    victim.lastWeapon = weaponLabel;
    victim.inputs.length = 0;
    victim.heldInput = null;
    const distance = Math.hypot(
      killer.physics.position.x - victim.physics.position.x,
      killer.physics.position.y - victim.physics.position.y,
      killer.physics.position.z - victim.physics.position.z,
    );
    const noScope = weaponSlot === "primary" && killer.classId === "hunter" && !killer.ads;
    const event: KillEvent = {
      killer: killer.name, victim: victim.name, weapon: weaponLabel,
      headshot, multiKill, streak: killer.streak, scoreAward, airOrSlide, distance, noScope,
    };
    this.broadcast({ type: "kill", event });
    // GunGame ladder: every kill advances one tier; a knife kill on the final
    // tier (after Sniper) wins the match instantly.
    if (this.mode === "GUNGAME") {
      if (killer.gunTier >= GUNGAME_ORDER.length) {
        if (weaponSlot === "knife") this.pendingWinnerId = killer.id;
      } else {
        killer.gunTier = Math.min(GUNGAME_ORDER.length, killer.gunTier + 1);
        killer.classId = GUNGAME_ORDER[Math.min(killer.gunTier, GUNGAME_ORDER.length - 1)] ?? "hunter";
        killer.ammo = WEAPONS[killer.classId].magazine;
        killer.reloadingUntil = 0;
        killer.weaponSlot = killer.gunTier >= GUNGAME_ORDER.length ? "knife" : "primary";
        killer.health = Math.max(killer.health, Math.min(WEAPONS[killer.classId].maxHealth, killer.health + 25));
        killer.maxHealth = WEAPONS[killer.classId].maxHealth;
      }
    }
  }

  private runTick(): void {
    if (this.disposed) return;
    try {
      this.tick();
      this.consecutiveTickErrors = 0;
    } catch (error) {
      this.consecutiveTickErrors++;
      console.error(`BLOCKSTRIKE room ${this.id} tick failed (${this.consecutiveTickErrors}/3):`, error);
      if (this.consecutiveTickErrors >= 3) {
        this.failRoom();
        return;
      }
      try {
        const now = Date.now();
        for (const player of this.getAllPlayers()) {
          if (!isClassId(player.classId)) player.classId = "triggerman";
          if (!player.physics?.position || !player.physics?.velocity) {
            player.physics = emptyPhysics(this.mapDef.spawns[0]!);
          }
          player.botTarget = Number.isSafeInteger(player.botTarget)
            ? ((player.botTarget % this.mapDef.waypoints.length) + this.mapDef.waypoints.length) % this.mapDef.waypoints.length : 0;
          if (!isWeaponSlot(player.weaponSlot)) player.weaponSlot = "primary";
        }
        if (this.isWaitingForPlayers) this.enterWaitingState(now);
        else this.resetMatch(now);
      } catch (recoveryError) {
        console.error(`BLOCKSTRIKE room ${this.id} recovery failed:`, recoveryError);
        this.failRoom();
      }
    }
  }

  private failRoom(): void {
    this.dispose();
    this.onEmpty(this);
    for (const { socket } of this.clients.values()) {
      try {
        socket.close(1011, "Match state could not be recovered");
      } catch (error) {
        console.warn("Could not close a failed match connection cleanly.", error);
        socket.terminate();
      }
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = Date.now();
    this.syncBots();
    if (this.waitingTimeLeft !== null && !Number.isFinite(this.waitingTimeLeft)) {
      this.waitingTimeLeft = MATCH_MS;
    }
    if (this.waitingTimeLeft !== null) this.waitingTimeLeft = clamp(this.waitingTimeLeft, 0, MATCH_MS);
    if (!Number.isFinite(this.phaseEndsAt)) {
      this.phaseEndsAt = now + (this.phase === "ENDED" ? END_SCREEN_MS : MATCH_MS);
    } else if (this.phaseEndsAt > now + (this.phase === "ENDED" ? END_SCREEN_MS : MATCH_MS)) {
      this.phaseEndsAt = now + (this.phase === "ENDED" ? END_SCREEN_MS : MATCH_MS);
    }
    const tdmDecided = this.mode === "TDM" && this.phase === "PLAYING" && !this.isWaitingForPlayers
      && (this.teamKills("red") >= TDM_KILL_TARGET || this.teamKills("blue") >= TDM_KILL_TARGET);
    if (!this.isWaitingForPlayers && (now >= this.phaseEndsAt || tdmDecided || this.pendingWinnerId !== null)) {
      if (this.phase === "PLAYING") {
        this.endMatch(now);
      } else {
        this.resetMatch(now);
      }
    }

    if (this.phase === "PLAYING") {
      for (const player of this.getAllPlayers()) this.tickPlayer(player, now);
      this.tickGrenades(now);
    }

    for (const player of this.getAllPlayers()) {
      player.history.push({
        time: now, position: { ...player.physics.position },
        velocity: { ...player.physics.velocity }, yaw: player.yaw, pitch: player.pitch,
        crouching: player.physics.crouching, isSliding: player.physics.isSliding,
        onGround: player.physics.onGround, alive: player.alive, spawnedAt: player.spawnedAt,
      });
      while (player.history.length > MAX_HISTORY_FRAMES
        || (player.history.length > 1 && now - player.history[0]!.time > HISTORY_MS)) player.history.shift();
    }
    this.sendServerPings(now);
    if (now - this.lastSnapshotAt >= SNAPSHOT_INTERVAL_MS) {
      this.lastSnapshotAt = now;
      const players = this.getAllPlayers().map((player) => publicPlayer(player, now));
      const grenades = this.publicGrenades();
      for (const { socket, player } of this.clients.values()) {
        this.send(socket, {
          type: "snapshot", players, grenades, phase: this.phase,
          timeLeft: this.timeLeft(now),
          lastProcessedSeq: player.lastProcessedSeq, serverTime: now,
          mapId: this.mapDef.id, mode: this.mode,
        });
      }
    }
  }

  private tickPlayer(player: PlayerState, now: number): void {
    if (!isClassId(player.classId)) player.classId = "triggerman";
    if (!player.physics?.position || !player.physics?.velocity) {
      this.spawn(player, now);
      return;
    }
    player.maxHealth = WEAPONS[player.classId].maxHealth;
    // Auto-recharge frag grenades
    if (player.grenades < GRENADE_MAX_CARRIED) {
      if (player.grenadeRechargeAt <= 0) {
        player.grenadeRechargeAt = now + GRENADE_RECHARGE_MS;
      } else if (now >= player.grenadeRechargeAt) {
        player.grenades = Math.min(GRENADE_MAX_CARRIED, player.grenades + 1);
        player.grenadeRechargeAt = player.grenades < GRENADE_MAX_CARRIED ? now + GRENADE_RECHARGE_MS : 0;
      }
    } else {
      player.grenadeRechargeAt = 0;
    }
    if (!Number.isFinite(player.spawnedAt)) player.spawnedAt = now - SPAWN_SHIELD_MS;
    else if (player.spawnedAt > now) player.spawnedAt = now;
    if (!Number.isFinite(player.lastDamageAt)) player.lastDamageAt = now;
    else if (player.lastDamageAt > now) player.lastDamageAt = now;
    if (!Number.isFinite(player.lastShotAt) && player.lastShotAt !== Number.NEGATIVE_INFINITY) {
      player.lastShotAt = Number.NEGATIVE_INFINITY;
    }
    else if (player.lastShotAt > now) player.lastShotAt = now;
    if (!Number.isFinite(player.lastKnifeAt) && player.lastKnifeAt !== Number.NEGATIVE_INFINITY) {
      player.lastKnifeAt = Number.NEGATIVE_INFINITY;
    }
    else if (player.lastKnifeAt > now) player.lastKnifeAt = now;
    if (!Number.isFinite(player.lastWeaponSwitchAt)
      && player.lastWeaponSwitchAt !== Number.NEGATIVE_INFINITY) player.lastWeaponSwitchAt = 0;
    else if (player.lastWeaponSwitchAt > now) player.lastWeaponSwitchAt = now;
    if (!Number.isFinite(player.shotBloom)) player.shotBloom = 0;
    if (!Number.isSafeInteger(player.lastProcessedSeq) || player.lastProcessedSeq < 0) player.lastProcessedSeq = 0;
    if (!Number.isFinite(player.rttMs) || player.rttMs < 0) player.rttMs = 0;
    player.score = Math.max(0, Number.isFinite(player.score) ? player.score : 0);
    player.kills = Math.max(0, Number.isFinite(player.kills) ? player.kills : 0);
    player.deaths = Math.max(0, Number.isFinite(player.deaths) ? player.deaths : 0);
    player.headshots = Math.max(0, Number.isFinite(player.headshots) ? player.headshots : 0);
    player.streak = Math.max(0, Number.isFinite(player.streak) ? player.streak : 0);
    player.multiKills = Math.max(0, Number.isFinite(player.multiKills) ? player.multiKills : 0);
    const position = player.physics.position;
    if (![position.x, position.y, position.z].every(Number.isFinite) || position.y < KILL_PLANE_Y) {
      this.spawn(player, now);
      return;
    }
    for (const axis of ["x", "y", "z"] as const) {
      if (!Number.isFinite(player.physics.velocity[axis])) player.physics.velocity[axis] = 0;
      player.physics.velocity[axis] = clamp(player.physics.velocity[axis], -40, 40);
    }
    player.yaw = wrapYaw(player.yaw);
    player.pitch = clamp(player.pitch, -1.55, 1.55);
    if (!isWeaponSlot(player.weaponSlot)) player.weaponSlot = "primary";
    if (!player.alive) {
      if (!Number.isFinite(player.respawnAt) || player.respawnAt <= 0
        || now >= player.respawnAt) {
        this.spawn(player, now);
      } else {
        player.respawnAt = Math.min(player.respawnAt, now + RESPAWN_MS);
        player.deadUntil = player.respawnAt;
      }
      return;
    }
    player.health = clamp(Number.isFinite(player.health) ? player.health : player.maxHealth, 0, player.maxHealth);
    if (player.health <= 0) {
      player.alive = false;
      player.respawnAt = now + RESPAWN_MS;
      player.deadUntil = player.respawnAt;
      return;
    }
    player.ammo = clamp(Number.isFinite(player.ammo) ? player.ammo : 0, 0, WEAPONS[player.classId].magazine);
    player.score = Math.max(0, Number.isFinite(player.score) ? player.score : 0);
    const hadReloadDeadline = player.reloadingUntil > 0;
    if (Number.isFinite(player.reloadingUntil)
      && player.reloadingUntil > now + WEAPONS[player.classId].reloadMs) {
      player.reloadingUntil = now + WEAPONS[player.classId].reloadMs;
    }
    const reloadFinished = !Number.isFinite(player.reloadingUntil)
      || (player.reloadingUntil > 0 && now >= player.reloadingUntil);
    if (reloadFinished) {
      player.ammo = WEAPONS[player.classId].magazine;
      player.reloadingUntil = 0;
      if (hadReloadDeadline) this.sendAmmo(player, now);
    }
    if (player.health < player.maxHealth && now - player.lastDamageAt >= 4_500) {
      player.health = Math.min(player.maxHealth, player.health + 15 * FIXED_DT);
    }

    const input = player.bot ? this.botInput(player, now) : this.consumeInput(player);
    if (input) {
      player.yaw = input.yaw;
      player.pitch = input.pitch;
      player.ads = input.ads;
      stepPlayerPhysics(player.physics, input, player.classId, FIXED_DT, player.weaponSlot, this.mapDef.world);
    }
    if (![player.physics.position.x, player.physics.position.y, player.physics.position.z].every(Number.isFinite)
      || player.physics.position.y < KILL_PLANE_Y) {
      this.spawn(player, now);
      return;
    }
    if (player.bot) this.botFire(player, now);
  }

  private consumeInput(player: PlayerState): InputPacket | null {
    const next = player.inputs.shift();
    if (next) {
      player.heldInput = next;
      player.lastProcessedSeq = next.seq;
      return next;
    }
    if (!player.heldInput) return null;
    return { ...player.heldInput, jump: false };
  }

  private botInput(player: PlayerState, now: number): InputPacket {
    if (!Number.isSafeInteger(player.botTarget)) player.botTarget = 0;
    player.botTarget = ((player.botTarget % this.mapDef.waypoints.length) + this.mapDef.waypoints.length) % this.mapDef.waypoints.length;
    if (![player.botStrafeDirection, player.botStrafeUntil, player.botNextJumpAt,
      player.botFireAt, player.botReactionUntil, player.botLostAt, player.botCoverUntil,
      player.botPeekPauseUntil, player.botBurstLeft]
      .every(Number.isFinite)) {
      player.botStrafeDirection = 1;
      player.botStrafeUntil = 0;
      player.botNextJumpAt = 0;
      player.botFireAt = 0;
      player.botReactionUntil = now;
      player.botCoverUntil = 0;
      player.botPeekPauseUntil = 0;
      player.botLostAt = 0;
      player.botBurstLeft = 0;
    }
    for (const timestamp of ["botStrafeUntil", "botNextJumpAt", "botFireAt",
      "botReactionUntil", "botCoverUntil", "botPeekPauseUntil"] as const) {
      if (player[timestamp] > now + 6_000) player[timestamp] = now;
    }
    if (player.botLostAt > now) player.botLostAt = now;
    player.botBurstLeft = clamp(Math.floor(player.botBurstLeft), 0, BOT_BURST_MAX);
    if (player.botLastKnownPosition
      && ![player.botLastKnownPosition.x, player.botLastKnownPosition.y, player.botLastKnownPosition.z].every(Number.isFinite)) {
      player.botLastKnownPosition = null;
    }
    const eyeY = player.physics.position.y + STAND_EYE_Y;
    const visibleEnemies = this.getAllPlayers()
      .filter((other) => other !== player && !(player.bot && other.bot) && !this.sameTeam(player, other)
        && other.alive && now - other.spawnedAt >= SPAWN_SHIELD_MS)
      .map((other) => ({
        player: other,
        distance: Math.sqrt(distanceSquared(other.physics.position, player.physics.position)),
      }))
      .filter(({ player: other, distance }) => distance <= 45
        && this.hasLineOfSight(
          { x: player.physics.position.x, y: eyeY, z: player.physics.position.z },
          { x: other.physics.position.x, y: other.physics.position.y + (other.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y), z: other.physics.position.z },
          distance,
        ))
      .sort((a, b) => a.distance - b.distance);
    const current = visibleEnemies.find(({ player: enemy }) => enemy.id === player.botTargetId);
    const nearest = visibleEnemies[0];
    const selected = current && (!nearest || current.distance <= nearest.distance * 1.2)
      ? current : nearest;
    let target = selected?.player;
    if (target?.id !== player.botTargetId) {
      player.botTargetId = target?.id ?? null;
      // Bots wait 320–450ms after gaining line of sight before firing their first shot.
      player.botReactionUntil = now + BOT_REACTION_MIN_MS + Math.random() * (BOT_REACTION_MAX_MS - BOT_REACTION_MIN_MS);
      player.botBurstLeft = 0;
      player.botCoverUntil = 0;
      player.botTargetSeenSince = target ? now : 0;
    }
    if (target) {
      player.botLastKnownPosition = { ...target.physics.position };
      player.botLostAt = 0;
    } else if (player.botTargetId) {
      player.botTargetId = null;
      player.botLostAt = now;
    }

    let moveF = 0;
    let moveR = 0;
    let jump = false;
    let aimX = player.physics.position.x;
    let aimY = eyeY;
    let aimZ = player.physics.position.z;
    if (target) {
      const dx = target.physics.position.x - player.physics.position.x;
      const dz = target.physics.position.z - player.physics.position.z;
      const distance = Math.hypot(dx, dz);
      aimX = target.physics.position.x;
      aimY = target.physics.position.y + (target.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y);
      aimZ = target.physics.position.z;
      const desiredSlot: WeaponSlot = distance <= KNIFE_REACH ? "knife" : "primary";
      if (player.weaponSlot !== desiredSlot && now - player.lastWeaponSwitchAt >= WEAPON_SWITCH_MS) {
        player.weaponSlot = desiredSlot;
        player.lastWeaponSwitchAt = now;
        player.reloadingUntil = 0;
      }
      // Bot movement: 0.68x human speed with calmer, smoother strafing.
      // Bots briefly pause (0.35s–0.55s) during their peek burst so aiming
      // feels crisp, and back off to cover while reloading after a burst.
      const inCover = now < player.botCoverUntil;
      const peekPause = !inCover && now < player.botPeekPauseUntil;
      if (inCover) {
        moveF = -0.45;
        moveR = player.botStrafeDirection * 0.2;
      } else if (peekPause) {
        moveF = 0;
        moveR = 0;
      } else {
        moveF = distance > 16 ? 0.65 : distance > KNIFE_REACH ? 0.35 : -0.1;
        if (now >= player.botStrafeUntil) {
          player.botStrafeDirection = Math.random() < 0.5 ? -1 : 1;
          player.botStrafeUntil = now + 900 + Math.random() * 900;
        }
        moveR = player.botStrafeDirection * 0.5;
      }
      if (now >= player.botNextJumpAt) {
        jump = true;
        player.botNextJumpAt = now + 1_800 + Math.random() * 1_400;
      }
    } else if (player.botLastKnownPosition && now - player.botLostAt < 700) {
      aimX = player.botLastKnownPosition.x;
      aimY = player.botLastKnownPosition.y + STAND_EYE_Y;
      aimZ = player.botLastKnownPosition.z;
      moveF = 0.8;
    } else {
      const waypoint = this.mapDef.waypoints[player.botTarget]!;
      const dx = waypoint.x - player.physics.position.x;
      const dz = waypoint.z - player.physics.position.z;
      if (Math.hypot(dx, dz) < 2) player.botTarget = (player.botTarget + 1) % this.mapDef.waypoints.length;
      const next = this.mapDef.waypoints[player.botTarget]!;
      aimX = next.x;
      aimZ = next.z;
      moveF = 1;
    }
    const dx = aimX - player.physics.position.x;
    const dy = aimY - eyeY;
    const dz = aimZ - player.physics.position.z;
    const desiredYaw = Math.atan2(-dx, -dz);
    const desiredPitch = Math.atan2(dy, Math.max(0.001, Math.hypot(dx, dz)));
    return {
      type: "input", seq: 0, moveF: moveF * BOT_SPEED_MULTIPLIER, moveR: moveR * BOT_SPEED_MULTIPLIER, jump, crouch: false, ads: false,
      yaw: rotateToward(player.yaw, desiredYaw, 3.2 * FIXED_DT),
      pitch: player.pitch + clamp(desiredPitch - player.pitch, -2.2 * FIXED_DT, 2.2 * FIXED_DT),
    };
  }

  private botFire(bot: PlayerState, now: number): void {
    const target = this.getAllPlayers().find((player) => player.id === bot.botTargetId);
    if (!target || (bot.bot && target.bot) || this.sameTeam(bot, target) || !target.alive || now - target.spawnedAt < SPAWN_SHIELD_MS) return;
    // Peeking again after a cover cycle: apply a fresh LOS reaction delay.
    if (bot.botCoverUntil > 0 && now >= bot.botCoverUntil) {
      bot.botCoverUntil = 0;
      bot.botReactionUntil = now + BOT_REACTION_MIN_MS + Math.random() * (BOT_REACTION_MAX_MS - BOT_REACTION_MIN_MS);
    }
    if (now < bot.botCoverUntil || now < bot.botReactionUntil || now < bot.botFireAt) return;
    const origin = { ...bot.physics.position, y: bot.physics.position.y + STAND_EYE_Y };
    const aim = {
      x: target.physics.position.x,
      y: target.physics.position.y + (target.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y),
      z: target.physics.position.z,
    };
    const distance = Math.sqrt(distanceSquared(origin, aim));
    if (distance > 45 || !this.hasLineOfSight(origin, aim, distance)) return;
    const weapon = WEAPONS[bot.classId];
    // Fire short bursts of 2–3 shots with realistic spread, then move to cover 1.5–2.5s to reload.
    if (bot.botBurstLeft <= 0) {
      bot.botBurstLeft = BOT_BURST_MIN + Math.floor(Math.random() * (BOT_BURST_MAX - BOT_BURST_MIN + 1));
      // Brief peek pause (0.35s–0.55s) so shots land crisply while the bot holds still.
      bot.botPeekPauseUntil = now + 350 + Math.random() * 200;
    }
    bot.botBurstLeft -= 1;
    bot.botFireAt = now + (bot.weaponSlot === "knife" ? KNIFE_COOLDOWN_MS : weapon.fireIntervalMs * 0.75);
    if (bot.botBurstLeft <= 0) {
      bot.botCoverUntil = now + BOT_COVER_MIN_MS + Math.random() * (BOT_COVER_MAX_MS - BOT_COVER_MIN_MS);
    }
    // Occasional smart frag grenade toss if player lingers at mid range
    if (bot.grenades > 0 && now >= bot.botNextGrenadeAt && distance >= 8 && distance <= 26
      && bot.botTargetSeenSince > 0 && now - bot.botTargetSeenSince > 2_500) {
      bot.botNextGrenadeAt = now + BOT_GRENADE_COOLDOWN_MS + Math.random() * 6_000;
      const arcPitch = clamp(bot.pitch + 0.22, -0.5, 0.85);
      this.throwGrenade(bot, bot.yaw, arcPitch, now);
    }
    const spread = BOT_SPREAD_MIN_RAD + Math.random() * (BOT_SPREAD_MAX_RAD - BOT_SPREAD_MIN_RAD);
    this.shoot(
      bot,
      bot.yaw + (Math.random() * 2 - 1) * spread,
      bot.pitch + (Math.random() * 2 - 1) * spread,
      now,
      false,
      now,
    );
  }

  private hasLineOfSight(origin: Vec3, target: Vec3, distance: number): boolean {
    if (distance <= 0.001) return true;
    const direction = {
      x: (target.x - origin.x) / distance,
      y: (target.y - origin.y) / distance,
      z: (target.z - origin.z) / distance,
    };
    const nearestWall = this.mapDef.blocks.reduce((nearest, block) => {
      const hit = rayAabb(origin, direction, block);
      return hit === null ? nearest : Math.min(nearest, hit);
    }, Number.POSITIVE_INFINITY);
    return nearestWall >= distance - 0.25;
  }

  private sendServerPings(now: number): void {
    if (Math.floor(now / 1000) === Math.floor((now - FIXED_DT * 1000) / 1000)) return;
    for (const [id, { socket }] of this.clients) {
      const idMap = this.pendingPings.get(id)!;
      const pingId = ++this.pingSequence;
      idMap.set(pingId, now);
      for (const [oldId, sentAt] of idMap) if (now - sentAt > 5_000) idMap.delete(oldId);
      this.send(socket, { type: "ping", id: pingId, serverTime: now });
    }
  }

  private acceptPong(player: PlayerState, pingId: number, now: number): void {
    const pending = this.pendingPings.get(player.id);
    const sentAt = pending?.get(pingId);
    if (sentAt === undefined || !pending) return;
    pending.delete(pingId);
    const sample = clamp(now - sentAt, 0, 2_000);
    player.rttMs = player.rttMs === 0 ? sample : player.rttMs * 0.8 + sample * 0.2;
  }

  private enterWaitingState(now: number): void {
    if (this.waitingTimeLeft === null) {
      this.waitingTimeLeft = this.phase === "PLAYING" && Number.isFinite(this.phaseEndsAt)
        ? clamp(this.phaseEndsAt - now, 0, MATCH_MS) : MATCH_MS;
    }
    this.phase = "PLAYING";
    this.phaseEndsAt = now + this.waitingTimeLeft;
  }

  private endMatch(now: number): void {
    this.phase = "ENDED";
    this.phaseEndsAt = now + END_SCREEN_MS;
    const sorted = [...this.getAllPlayers()].sort((a, b) => b.score - a.score || b.kills - a.kills);
    const podium = sorted.map((player) => publicPlayer(player, now));
    let winnerTeam: TeamId | null = null;
    if (this.mode === "TDM") {
      const red = this.teamKills("red");
      const blue = this.teamKills("blue");
      winnerTeam = red === blue ? null : red > blue ? "red" : "blue";
    }
    const winnerId = this.pendingWinnerId ?? sorted.find((p) => !p.bot)?.id ?? sorted[0]?.id ?? null;
    this.broadcast({
      type: "matchEnd", podium, timeLeft: END_SCREEN_MS, maps: [...MAP_IDS],
      winnerTeam, winnerId, mode: this.mode,
    });
    this.pendingWinnerId = null;
  }

  private pickNextMap(): MapId {
    if (this.mapVotes.size > 0) {
      const counts = new Map<MapId, number>();
      for (const mapId of this.mapVotes.values()) counts.set(mapId, (counts.get(mapId) ?? 0) + 1);
      const max = Math.max(...counts.values());
      const tied = [...counts.entries()].filter(([, n]) => n === max).map(([id]) => id);
      return tied[Math.floor(Math.random() * tied.length)] ?? this.mapDef.id;
    }
    if (this.isPrivate) return this.mapDef.id;
    const idx = MAP_IDS.indexOf(this.mapDef.id);
    return MAP_IDS[(idx + 1) % MAP_IDS.length] ?? "outpost";
  }

  private resetMatch(now: number, announce = true): void {
    this.mapDef = getMap(this.pickNextMap());
    this.mapVotes.clear();
    this.pendingWinnerId = null;
    this.grenades.length = 0;
    this.syncBots();
    this.assignTeams();
    this.phase = "PLAYING";
    this.phaseEndsAt = now + MATCH_MS;
    for (const player of this.getAllPlayers()) {
      player.score = 0;
      player.kills = 0;
      player.deaths = 0;
      player.headshots = 0;
      player.streak = 0;
      player.lastKillAt = -Infinity;
      player.multiKills = 0;
      player.gunTier = 0;
      player.shotsFired = 0;
      player.shotsHit = 0;
      if (this.mode === "GUNGAME") player.classId = GUNGAME_ORDER[0]!;
      player.health = WEAPONS[player.classId].maxHealth;
      player.maxHealth = WEAPONS[player.classId].maxHealth;
      player.ammo = WEAPONS[player.classId].magazine;
      player.reloadingUntil = 0;
      player.botTarget = 0;
      this.spawn(player, now);
    }
    // Bots keep their chosen classes in FFA/TDM across rounds; GunGame matched above.
    this.syncBots();
    this.assignTeams();
    if (announce) this.broadcast({ type: "matchStart", timeLeft: MATCH_MS, mapId: this.mapDef.id, mode: this.mode });
  }

  private relayVoiceData(sender: PlayerState, pcm: string): void {
    // One symmetric path for every device: relay only other humans in this
    // exact room. Never relay bots, a muted mic (leak guard), or closed sockets.
    try {
      if (sender.bot || !sender.micOn) return;
      if (!pcm || pcm.length === 0 || pcm.length > MAX_VOICE_PCM_BASE64) return;
      for (const { socket, player } of this.clients.values()) {
        if (player.id === sender.id || player.bot) continue;
        if (socket.readyState !== WebSocket.OPEN) continue;
        this.send(socket, { type: "voice-data", fromId: sender.id, pcm });
      }
    } catch {
      // Malformed voice must never crash the room.
    }
  }

  private broadcast(message: ServerMessage, except?: WebSocket): void {
    for (const { socket } of this.clients.values()) this.send(socket, message, except);
  }

  private send(socket: WebSocket, message: ServerMessage, except?: WebSocket): void {
    if (socket === except || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify(message));
    } catch (error) {
      console.warn("BLOCKSTRIKE could not send a room message; terminating the connection.", error);
      socket.terminate();
    }
  }
}

function isClassId(value: unknown): value is ClassId {
  return value === "triggerman" || value === "hunter" || value === "runner"
    || value === "vince" || value === "detective" || value === "commando" || value === "marksman";
}

function isWeaponSlot(value: unknown): value is WeaponSlot {
  return value === "primary" || value === "knife";
}

function distanceSquared(a: Vec3, b: Vec3): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

function rotateToward(current: number, target: number, maxStep: number): number {
  return wrapYaw(current + clamp(wrapYaw(target - current), -maxStep, maxStep));
}

