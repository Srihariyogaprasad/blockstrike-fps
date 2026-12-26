import { randomUUID } from "node:crypto";
import { ARENA_BLOCKS, BOT_WAYPOINTS, KILL_PLANE_Y, SPAWN_POINTS } from "../shared/map";
import {
  clamp, CROUCH_EYE_Y, FIXED_DT, MAX_PLAYERS, STAND_EYE_Y,
  type ClassId, type ClientMessage, type HistoryFrame, type InputPacket, type KillEvent,
  type MatchPhase, type PhysicsState, type PlayerState, type PublicPlayer, type ServerMessage, type Vec3,
  wrapYaw,
} from "../shared/types";
import { playerBodyBoxes, rayAabb, stepPlayerPhysics } from "../shared/physics";
import { WEAPONS } from "../shared/weapons";
import type WebSocket from "ws";

const MATCH_MS = 240_000;
const END_SCREEN_MS = 10_000;
const SPAWN_SHIELD_MS = 1_500;
const RESPAWN_MS = 3_000;
const HISTORY_MS = 200;

type RoomClient = { socket: WebSocket; player: PlayerState };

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
  const weapon = WEAPONS[player.classId];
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
    reloading: player.reloadingUntil > now,
    reloadProgress: player.reloadingUntil > now
      ? clamp(1 - (player.reloadingUntil - now) / weapon.reloadMs, 0, 1) : 0,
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
  };
}

function makePlayer(name: string, classId: ClassId, bot = false): PlayerState {
  const id = bot ? `bot-${randomUUID()}` : randomUUID();
  const weapon = WEAPONS[classId];
  return {
    id, name, classId, queuedClassId: null, physics: emptyPhysics({ x: 0, y: 0, z: 0 }),
    yaw: 0, pitch: 0, health: weapon.maxHealth, maxHealth: weapon.maxHealth,
    score: 0, kills: 0, deaths: 0, headshots: 0, streak: 0,
    ammo: weapon.magazine, reloadingUntil: 0, lastShotAt: -Infinity,
    lastDamageAt: 0, spawnedAt: 0, deadUntil: 0, alive: true,
    lastProcessedSeq: 0, inputs: [], heldInput: null, history: [], rttMs: 0,
    lastKillAt: -Infinity, multiKills: 0, bot, botTarget: 0,
    botTargetId: null, botReactionUntil: 0, botLastKnownPosition: null, botLostAt: 0,
    botStrafeDirection: 1, botStrafeUntil: 0, botNextJumpAt: 0, botFireAt: 0,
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

  constructor(private readonly onEmpty: (room: GameRoom) => void, roomCode: string | null = null) {
    this.roomCode = roomCode;
    this.isPrivate = roomCode !== null;
    this.tickHandle = setInterval(() => this.tick(), 1000 / 60);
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
    return this.isWaitingForPlayers ? MATCH_MS : Math.max(0, this.phaseEndsAt - now);
  }

  hasName(name: string): boolean {
    return this.getAllPlayers().some((player) => player.name === name);
  }

  join(socket: WebSocket, name: string, classId: ClassId): PlayerState {
    if (this.isFull) throw new Error("Room is full");
    const wasWaiting = this.isWaitingForPlayers;
    const now = Date.now();
    const player = makePlayer(name, classId);
    this.clients.set(player.id, { socket, player });
    this.pendingPings.set(player.id, new Map());
    this.spawn(player, now);
    this.maintainBots();
    const startedMatch = wasWaiting && !this.isWaitingForPlayers;
    if (startedMatch) this.resetMatch(now, false);
    this.send(socket, {
      type: "joined", id: player.id, name: player.name, roomCode: this.roomCode,
      players: this.getAllPlayers().map((entry) => publicPlayer(entry, now)), phase: this.phase,
      timeLeft: this.timeLeft(now),
    });
    this.broadcast({ type: "playerJoined", player: publicPlayer(player, Date.now()) }, socket);
    if (startedMatch) this.broadcast({ type: "matchStart", timeLeft: MATCH_MS }, socket);
    return player;
  }

  receive(playerId: string, message: ClientMessage): void {
    const player = this.clients.get(playerId)?.player;
    if (!player) return;
    const now = Date.now();
    switch (message.type) {
      case "input":
        if (player.inputs.length === 8) player.inputs.shift();
        player.inputs.push(message);
        break;
      case "shoot":
        this.shoot(player, message.yaw, message.pitch, now);
        break;
      case "reload":
        this.beginReload(player, now);
        break;
      case "class":
        player.queuedClassId = message.classId;
        break;
      case "ping":
        this.send(this.clients.get(playerId)!.socket, { type: "pong", t: message.t, serverTime: now });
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
      this.pendingPings.delete(id);
      this.broadcast({ type: "playerLeft", id });
      this.maintainBots();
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

  private maintainBots(): void {
    const desired = this.isPrivate ? 0
      : this.clients.size === 1 ? 2 : this.clients.size === 2 ? 1 : 0;
    while (this.bots.length > desired) this.bots.pop();
    while (this.bots.length < desired) {
      const index = this.bots.length;
      const bot = makePlayer(index === 0 ? "[BOT] Alpha" : "[BOT] Bravo", "triggerman", true);
      bot.botTarget = index * 4;
      this.spawn(bot, Date.now());
      this.bots.push(bot);
    }
  }

  private spawn(player: PlayerState, now: number): void {
    if (player.queuedClassId) {
      player.classId = player.queuedClassId;
      player.queuedClassId = null;
    }
    const enemies = this.getAllPlayers().filter((other) => other !== player && other.alive);
    const candidates = SPAWN_POINTS.map((point) => {
      const nearest = enemies.reduce((distance, enemy) => Math.min(distance, Math.hypot(
        enemy.physics.position.x - point.x, enemy.physics.position.z - point.z,
      )), Number.POSITIVE_INFINITY);
      const occupied = enemies.some((enemy) =>
        Math.abs(enemy.physics.position.x - point.x) < 1
        && Math.abs(enemy.physics.position.z - point.z) < 1,
      );
      return { point, nearest: occupied ? -1 : nearest };
    }).sort((a, b) => b.nearest - a.nearest);
    const safest = candidates[0]?.nearest ?? -1;
    const tied = candidates.filter((candidate) => candidate.nearest >= safest - 0.01);
    const selected = tied[Math.floor(Math.random() * tied.length)]?.point ?? SPAWN_POINTS[0]!;
    player.physics = emptyPhysics(selected);
    player.yaw = Math.atan2(selected.x, selected.z);
    player.pitch = 0;
    const weapon = WEAPONS[player.classId];
    player.health = weapon.maxHealth;
    player.maxHealth = weapon.maxHealth;
    player.ammo = weapon.magazine;
    player.reloadingUntil = 0;
    player.lastShotAt = -Infinity;
    player.lastDamageAt = now;
    player.spawnedAt = now;
    player.deadUntil = 0;
    player.alive = true;
    player.inputs.length = 0;
    player.heldInput = null;
    player.history.length = 0;
    player.botTargetId = null;
    player.botReactionUntil = now;
    player.botLastKnownPosition = null;
    player.botLostAt = 0;
  }

  private beginReload(player: PlayerState, now: number): void {
    const weapon = WEAPONS[player.classId];
    if (this.phase !== "PLAYING" || !player.alive || player.ammo >= weapon.magazine
      || player.reloadingUntil > now) return;
    player.reloadingUntil = now + weapon.reloadMs;
  }

  private shoot(player: PlayerState, rawYaw: number, rawPitch: number, now: number): void {
    if (this.phase !== "PLAYING" || !player.alive) return;
    const weapon = WEAPONS[player.classId];
    if (player.reloadingUntil > now) return;
    if (player.ammo <= 0) {
      this.beginReload(player, now);
      return;
    }
    if (now - player.lastShotAt < weapon.fireIntervalMs * 0.92) return;

    player.lastShotAt = now;
    player.ammo--;
    player.spawnedAt = Math.min(player.spawnedAt, now - SPAWN_SHIELD_MS);
    if (player.ammo === 0) this.beginReload(player, now);

    const yaw = wrapYaw(rawYaw);
    const pitch = clamp(rawPitch, -1.55, 1.55);
    const spread = player.ads ? weapon.adsSpread : weapon.hipSpread;
    const direction = {
      x: -Math.sin(yaw) * Math.cos(pitch) + (Math.random() * 2 - 1) * spread,
      y: Math.sin(pitch) + (Math.random() * 2 - 1) * spread,
      z: -Math.cos(yaw) * Math.cos(pitch) + (Math.random() * 2 - 1) * spread,
    };
    const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
    direction.x /= length;
    direction.y /= length;
    direction.z /= length;
    const eyeY = player.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y;
    const origin = { ...player.physics.position, y: player.physics.position.y + eyeY };
    const wallDist = ARENA_BLOCKS.reduce((nearest, block) => {
      const distance = rayAabb(origin, direction, block);
      return distance === null ? nearest : Math.min(nearest, distance);
    }, Number.POSITIVE_INFINITY);
    let target: PlayerState | null = null;
    let targetDistance = wallDist;
    let headshot = false;
    const rewindTime = now - clamp(player.rttMs * 0.5, 0, 120);

    for (const other of this.getAllPlayers()) {
      if (other === player || !other.alive) continue;
      const frame = this.positionAt(other, rewindTime);
      if (!frame || !frame.alive || rewindTime - other.spawnedAt < SPAWN_SHIELD_MS) continue;
      const boxes = playerBodyBoxes(frame.position, frame.crouching);
      const headDist = rayAabb(origin, direction, boxes.head);
      const bodyDist = rayAabb(origin, direction, boxes.body);
      const hitHead = headDist !== null && (bodyDist === null || headDist <= bodyDist);
      const distance = hitHead ? headDist : bodyDist;
      if (distance !== null && distance < targetDistance) {
        target = other;
        targetDistance = distance;
        headshot = hitHead;
      }
    }

    const maxTracerDistance = 80;
    const shotDistance = target ? targetDistance : Math.min(wallDist, maxTracerDistance);
    const end = {
      x: origin.x + direction.x * shotDistance,
      y: origin.y + direction.y * shotDistance,
      z: origin.z + direction.z * shotDistance,
    };
    this.broadcast({
      type: "shot", shooterId: player.id, origin, end, hit: target !== null,
      wallHit: target === null && wallDist <= maxTracerDistance,
      bot: player.bot, classId: player.classId,
    });
    if (!target) return;
    const damage = headshot ? weapon.headDamage : weapon.bodyDamage;
    target.health = Math.max(0, target.health - damage);
    target.lastDamageAt = now;
    const shooterSocket = this.clients.get(player.id)?.socket;
    if (shooterSocket) this.send(shooterSocket, { type: "hit", headshot, damage });
    const victimSocket = this.clients.get(target.id)?.socket;
    if (victimSocket) this.send(victimSocket, { type: "damage", damage, headshot, source: origin });
    if (target.health === 0) this.kill(player, target, headshot, now);
  }

  private positionAt(player: PlayerState, at: number): HistoryFrame | null {
    const frames = player.history;
    if (!frames.length) return {
      time: at, position: { ...player.physics.position },
      crouching: player.physics.crouching, alive: player.alive,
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
          crouching: fraction < 0.5 ? before.crouching : after.crouching,
          alive: fraction < 0.5 ? before.alive : after.alive,
        };
      }
      before = after;
    }
    return frames[frames.length - 1] ?? null;
  }

  private kill(killer: PlayerState, victim: PlayerState, headshot: boolean, now: number): void {
    const weapon = WEAPONS[killer.classId];
    const multiKill = now - killer.lastKillAt <= 5_000 ? killer.multiKills + 1 : 1;
    killer.lastKillAt = now;
    killer.multiKills = multiKill;
    killer.kills++;
    killer.streak++;
    const airOrSlide = !killer.physics.onGround || killer.physics.isSliding;
    const scoreAward = 100 + (headshot ? 50 : 0) + (airOrSlide ? 25 : 0);
    killer.score += scoreAward;
    if (headshot) killer.headshots++;
    victim.deaths++;
    victim.streak = 0;
    victim.alive = false;
    victim.deadUntil = now + RESPAWN_MS;
    victim.lastKiller = killer.name;
    victim.lastWeapon = weapon.weaponName;
    victim.inputs.length = 0;
    victim.heldInput = null;
    const event: KillEvent = {
      killer: killer.name, victim: victim.name, weapon: weapon.weaponName,
      headshot, multiKill, streak: killer.streak, scoreAward, airOrSlide,
    };
    this.broadcast({ type: "kill", event });
  }

  private tick(): void {
    if (this.disposed) return;
    const now = Date.now();
    if (!this.isWaitingForPlayers && now >= this.phaseEndsAt) {
      if (this.phase === "PLAYING") {
        this.phase = "ENDED";
        this.phaseEndsAt = now + END_SCREEN_MS;
        const podium = this.getAllPlayers().sort((a, b) => b.score - a.score).slice(0, 3)
          .map((player) => publicPlayer(player, now));
        this.broadcast({ type: "matchEnd", podium, timeLeft: END_SCREEN_MS });
      } else {
        this.resetMatch(now);
      }
    }

    if (this.phase === "PLAYING") {
      for (const player of this.getAllPlayers()) this.tickPlayer(player, now);
    }

    for (const player of this.getAllPlayers()) {
      player.history.push({
        time: now, position: { ...player.physics.position },
        crouching: player.physics.crouching, alive: player.alive,
      });
      while (player.history.length > 1 && now - player.history[0]!.time > HISTORY_MS) player.history.shift();
    }
    this.sendServerPings(now);
    if (now - this.lastSnapshotAt >= 50) {
      this.lastSnapshotAt = now;
      const players = this.getAllPlayers().map((player) => publicPlayer(player, now));
      for (const { socket, player } of this.clients.values()) {
        this.send(socket, {
          type: "snapshot", players, phase: this.phase,
          timeLeft: this.timeLeft(now),
          lastProcessedSeq: player.lastProcessedSeq, serverTime: now,
        });
      }
    }
  }

  private tickPlayer(player: PlayerState, now: number): void {
    if (!player.alive) {
      if (now >= player.deadUntil) this.spawn(player, now);
      return;
    }
    if (player.reloadingUntil > 0 && now >= player.reloadingUntil) {
      player.ammo = WEAPONS[player.classId].magazine;
      player.reloadingUntil = 0;
    }
    if (player.health < player.maxHealth && now - player.lastDamageAt >= 4_500) {
      player.health = Math.min(player.maxHealth, player.health + 15 * FIXED_DT);
    }

    const input = player.bot ? this.botInput(player, now) : this.consumeInput(player);
    if (input) {
      player.yaw = input.yaw;
      player.pitch = input.pitch;
      player.ads = input.ads;
      stepPlayerPhysics(player.physics, input, player.classId);
    }
    if (player.physics.position.y < KILL_PLANE_Y) {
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
    const eyeY = player.physics.position.y + STAND_EYE_Y;
    const visibleEnemies = this.getAllPlayers()
      .filter((other) => other !== player && other.alive && now - other.spawnedAt >= SPAWN_SHIELD_MS)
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
      player.botReactionUntil = now + 250 + Math.random() * 200;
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
      moveF = distance > 16 ? 0.65 : distance < 7 ? -0.4 : 0;
      if (now >= player.botStrafeUntil) {
        player.botStrafeDirection = Math.random() < 0.5 ? -1 : 1;
        player.botStrafeUntil = now + 550 + Math.random() * 500;
      }
      moveR = player.botStrafeDirection * 0.75;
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
      const waypoint = BOT_WAYPOINTS[player.botTarget % BOT_WAYPOINTS.length]!;
      const dx = waypoint.x - player.physics.position.x;
      const dz = waypoint.z - player.physics.position.z;
      if (Math.hypot(dx, dz) < 2) player.botTarget = (player.botTarget + 1) % BOT_WAYPOINTS.length;
      const next = BOT_WAYPOINTS[player.botTarget % BOT_WAYPOINTS.length]!;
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
      type: "input", seq: 0, moveF, moveR, jump, crouch: false, ads: false,
      yaw: rotateToward(player.yaw, desiredYaw, 3.2 * FIXED_DT),
      pitch: player.pitch + clamp(desiredPitch - player.pitch, -2.2 * FIXED_DT, 2.2 * FIXED_DT),
    };
  }

  private botFire(bot: PlayerState, now: number): void {
    const target = this.getAllPlayers().find((player) => player.id === bot.botTargetId);
    if (!target || !target.alive || now - target.spawnedAt < SPAWN_SHIELD_MS
      || now < bot.botReactionUntil || now < bot.botFireAt) return;
    const origin = { ...bot.physics.position, y: bot.physics.position.y + STAND_EYE_Y };
    const aim = {
      x: target.physics.position.x,
      y: target.physics.position.y + (target.physics.crouching ? CROUCH_EYE_Y : STAND_EYE_Y),
      z: target.physics.position.z,
    };
    const distance = Math.sqrt(distanceSquared(origin, aim));
    if (distance > 45 || !this.hasLineOfSight(origin, aim, distance)) return;
    const weapon = WEAPONS[bot.classId];
    bot.botFireAt = now + weapon.fireIntervalMs;
    const spread = 0.045 + Math.random() * 0.03;
    this.shoot(
      bot,
      bot.yaw + (Math.random() * 2 - 1) * spread,
      bot.pitch + (Math.random() * 2 - 1) * spread,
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
    const nearestWall = ARENA_BLOCKS.reduce((nearest, block) => {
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
    this.phase = "PLAYING";
    this.phaseEndsAt = now + MATCH_MS;
  }

  private resetMatch(now: number, announce = true): void {
    this.maintainBots();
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
      this.spawn(player, now);
    }
    if (announce) this.broadcast({ type: "matchStart", timeLeft: MATCH_MS });
  }

  private broadcast(message: ServerMessage, except?: WebSocket): void {
    for (const { socket } of this.clients.values()) this.send(socket, message, except);
  }

  private send(socket: WebSocket, message: ServerMessage, except?: WebSocket): void {
    if (socket === except || socket.readyState !== 1) return;
    socket.send(JSON.stringify(message));
  }
}

function distanceSquared(a: Vec3, b: Vec3): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

function rotateToward(current: number, target: number, maxStep: number): number {
  return wrapYaw(current + clamp(wrapYaw(target - current), -maxStep, maxStep));
}

