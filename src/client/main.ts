import "./style.css";
import { getMap } from "../shared/maps";
import type { GameMode, MapId } from "../shared/types";
import { getAimDirection, playerBodyBoxes, rayAabb } from "../shared/physics";
import { CROUCH_EYE_Y, FIXED_DT, STAND_EYE_Y, type ClassId, type KillEvent, type PublicPlayer, type ServerMessage } from "../shared/types";
import { CLASS_ORDER, WEAPONS } from "../shared/weapons";
import { GameAudio } from "./audio";
import { GameHud } from "./hud";
import { InputController, isTouchDevice } from "./input";
import { NetworkClient } from "./network";
import { GameRenderer } from "./renderer";
import { loadSettings, saveSettings } from "./settings";
import { VoiceManager } from "./voice";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("The application root element is missing.");

const sceneContainer = document.createElement("div");
sceneContainer.className = "scene-container";
const hudRoot = document.createElement("div");
hudRoot.className = "hud-root";
app.append(sceneContainer, hudRoot);

const touchMode = isTouchDevice();
let playerSettings = loadSettings();
const audio = new GameAudio();
audio.setMasterVolume(playerSettings.masterVolume / 100);
audio.setMuted(playerSettings.muted);
let renderer: GameRenderer;
try {
  renderer = new GameRenderer(sceneContainer, touchMode);
  renderer.setTimeOfDay(playerSettings.timeOfDay);
  renderer.setBaseFov(playerSettings.fov);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[BLOCKSTRIKE renderer] 3D arena initialization failed: ${message}. The UI remains usable, but the arena will not render.`);
  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.width = Math.max(1, sceneContainer.clientWidth);
  canvas.height = Math.max(1, sceneContainer.clientHeight);
  sceneContainer.append(canvas);
  const noop = (): void => undefined;
  renderer = {
    canvas,
    setTimeOfDay: noop,
    setBaseFov: noop,
    setPlayers: noop,
    update: noop,
    dispose: noop,
    getRenderedPlayers: (): PublicPlayer[] => [],
    projectPoint: (): { x: number; y: number } | null => null,
    noteDamage: noop,
    noteShot: noop,
    noteKnifeAttack: noop,
    noteJumpPad: noop,
    setGrenades: noop,
    spawnExplosion: noop,
    setSpeakingIds: noop,
    addShotEvent: noop,
    addHitFeedback: noop,
    setMap: noop,
    setGraphicsQuality: noop,
    setLocalSkin: noop,
    inspectWeapon: noop,
    setMenuParallax: noop,
    beginDiveIn: noop,
    currentMapId: "ironworks",
  } as unknown as GameRenderer;
}
let input: InputController;
let localName = "Guest_0000";
let previousFrame = 0;
let accumulator = 0;
let frameCount = 0;
let fps = 0;
let fpsWindowStart = performance.now();
let nextAutomaticShot = 0;
let nextKnifeAttack = 0;
let nextGrenadeAt = 0;
let nextGrenadeBeepAt = 0;
let nextFootstep = 0;
let wasSliding = false;
let wasOnGround = true;
let wasReloading = false;
let previousFallSpeed = 0;
let localWasAlive = false;
let latestPhase: "PLAYING" | "ENDED" = "PLAYING";
let latestTimeLeft = 240_000;

const network = new NetworkClient(handleServerMessage, (status) => {
  hud.setConnectionStatus(status);
  if (status === "disconnected") {
    renderer.setPlayers([], null);
    renderer.setGrenades([]);
    voice.teardownAll();
  }
}, (message) => hud.showServerError(message));

const voice = new VoiceManager(
  (pcm) => network.sendVoiceData(pcm),
  (micOn, speaking) => network.sendVoiceState(micOn, speaking),
  (toast) => hud.showToast(toast),
  () => syncVoiceHud(),
);

function syncVoiceHud(): void {
  const speakingIds = new Set<string>();
  for (const player of network.players) {
    if (player.speaking || voice.isPlayerSpeaking(player.id)) speakingIds.add(player.id);
  }
  // Every mic/speaker button (HUD, pause, lobby, mobile) renders from this
  // single snapshot so labels can never disagree with the audio paths.
  const state = voice.getState();
  hud.setVoiceState(
    state.micOn,
    state.voiceMuted,
    speakingIds,
    state.status,
    voice.needsAudioUnlock,
  );
  renderer.setSpeakingIds(speakingIds);
}

const hud = new GameHud(hudRoot, audio, {
  play: (name, classId, roomCode, mapId, mode) => {
    audio.unlock();
    audio.uiLaunch();
    voice.unlockPlayback();
    renderer.beginDiveIn();
    localName = name;
    network.setPreferred(mapId, mode);
    network.connect(name, classId, roomCode, playerSettings.skinId);
    if (!touchMode) input.requestPointerLock();
  },
  reconnect: () => network.reconnectNow(),
  resume: () => {
    audio.uiLaunch();
    renderer.beginDiveIn();
    if (touchMode) {
      hud.setPaused(false);
      syncMobileInput();
    } else {
      input.requestPointerLock();
    }
  },
  classSelect: selectClass,
  pause: (paused) => {
    if (touchMode && paused) input.setMobileActive(false);
  },
  settingsChanged: (settings) => {
    playerSettings = settings;
    saveSettings(settings);
    // SFX mute single source of truth: settings.muted -> master gain (0/volume).
    audio.setMuted(settings.muted);
    audio.setMasterVolume(settings.masterVolume / 100);
    input.setSensitivity(settings.lookSensitivity, settings.adsSensitivity, settings.fireDragSensitivity);
    renderer.setTimeOfDay(settings.timeOfDay);
    renderer.setBaseFov(settings.fov);
    renderer.setGraphicsQuality(settings.graphicsQuality);
    renderer.setLocalSkin(settings.skinId);
    network.sendSkin(settings.skinId);
    hud.refreshWeaponPreviews();
  },
  swapWeapon: () => network.toggleWeapon(),
  throwGrenade: () => attemptGrenade(),
  toggleMic: () => {
    void toggleMicWithToast();
  },
  toggleSpeaker: () => {
    toggleSpeakerWithToast();
  },
  unlockVoice: () => {
    voice.unlockPlayback();
  },
  voteMap: (mapId) => {
    network.voteMap(mapId);
  },
  weaponPreview: (classId, skinId) => renderer.captureWeaponPreview(classId, skinId),
  micLevel: () => voice.getMicLevel(),
  leaveToLobby: () => {
    hud.showLobby();
    network.disconnect();
    voice.teardownAll();
  },
}, playerSettings);

renderer.setGraphicsQuality(playerSettings.graphicsQuality);
renderer.setLocalSkin(playerSettings.skinId);

let lastMicToggleAt = -Infinity;
let lastSpeakerToggleAt = -Infinity;

async function toggleMicWithToast(): Promise<void> {
  // Debounce duplicate synthetic events: one tap must toggle exactly once.
  const now = performance.now();
  if (now - lastMicToggleAt < 300) return;
  lastMicToggleAt = now;
  // Resume both AudioContexts synchronously inside the tap/key gesture.
  audio.unlock();
  voice.unlockPlayback();
  const wasEnabled = voice.isMicEnabled;
  const nowEnabled = await voice.toggleMic();
  if (nowEnabled !== wasEnabled) {
    hud.showToast(nowEnabled ? "MIC ON" : "MIC OFF");
  }
}

function toggleSpeakerWithToast(): void {
  const now = performance.now();
  if (now - lastSpeakerToggleAt < 300) return;
  lastSpeakerToggleAt = now;
  audio.unlock();
  voice.unlockPlayback();
  const muted = voice.toggleSpeakerMute();
  hud.showToast(muted ? "VOICE MUTED" : "VOICE ON");
}

input = new InputController(renderer.canvas, {
  shoot: () => attemptShot(),
  reload: () => {
    network.reload();
  },
  classSelect: selectClass,
  scoreboard: (visible) => hud.showScoreboard(visible),
  reset: () => network.neutralInput(input.snapshot().yaw, input.snapshot().pitch),
  unlocked: () => hud.setPaused(true),
  locked: () => hud.setPaused(false),
  jump: () => audio.jump(),
  switchWeapon: () => network.toggleWeapon(),
  throwGrenade: () => attemptGrenade(),
  toggleVoice: () => {
    void toggleMicWithToast();
  },
  toggleSpeaker: () => {
    toggleSpeakerWithToast();
  },
  inspect: () => {
    renderer.inspectWeapon();
  },
}, hud.touchControls);
input.setSensitivity(
  playerSettings.lookSensitivity,
  playerSettings.adsSensitivity,
  playerSettings.fireDragSensitivity,
);

renderer.canvas.addEventListener("click", () => {
  if (!touchMode && network.isConnected && !input.isLocked) input.requestPointerLock();
});

// Desktop menu mouse parallax (±1 normalized) for the cinematic orbit.
if (!touchMode) {
  window.addEventListener("mousemove", (event) => {
    if (input.isLocked) return;
    renderer.setMenuParallax(
      (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1,
    );
  }, { passive: true });
}

function applyMap(mapId: MapId, mode: GameMode): void {
  const def = getMap(mapId);
  if (renderer.currentMapId !== mapId) renderer.setMap(mapId);
  hud.setMapData(def.blocks, def.size, def.jumpPads);
  hud.setMode(mode);
  hud.setPauseInfo(def.name, mode);
}

function handleServerMessage(message: ServerMessage): void {
  if (message.type === "joined") {
    latestPhase = message.phase;
    latestTimeLeft = message.timeLeft;
    applyMap(message.mapId, message.mode);
    localName = message.name;
    hud.joined(message.id, message.name, message.roomCode);
    voice.setLocalPlayer(message.id);
    voice.syncPeers(message.players.filter((p) => !p.bot).map((p) => p.id));
    const local = message.players.find((player) => player.id === message.id);
    if (local) {
      input.setAim(local.yaw, local.pitch);
      localWasAlive = local.alive;
    }
    renderer.setPlayers(message.players, message.id, message.serverTime);
    renderer.setGrenades(message.grenades, message.serverTime);
    hud.setPaused(false);
    audio.matchStart();
    syncMobileInput();
    syncVoiceHud();
  } else if (message.type === "snapshot") {
    latestPhase = message.phase;
    latestTimeLeft = message.timeLeft;
    applyMap(message.mapId, message.mode);
    hud.setMinimapGrenades(message.grenades);
    const local = message.players.find((player) => player.id === network.id);
    if (local && !localWasAlive && local.alive) input.setAim(local.yaw, local.pitch);
    if (local) localWasAlive = local.alive;
    voice.syncPeers(message.players.filter((p) => !p.bot).map((p) => p.id));
    renderer.setPlayers(message.players, network.id, message.serverTime);
    renderer.setGrenades(message.grenades, message.serverTime);
    syncMobileInput();
    syncVoiceHud();
  } else if (message.type === "playerJoined") {
    renderer.setPlayers(
      [...network.players.filter((player) => player.id !== message.player.id), message.player],
      network.id,
      network.estimatedServerTime,
    );
    if (!message.player.bot) {
      voice.syncPeers(network.players.filter((p) => !p.bot).map((p) => p.id));
    }
  } else if (message.type === "playerLeft") {
    voice.removePeer(message.id);
    renderer.setPlayers(network.players, network.id, network.estimatedServerTime);
    syncVoiceHud();
  } else if (message.type === "explosion") {
    renderer.spawnExplosion(message.position, message.radius);
    const local = localPlayer();
    const distance = local
      ? Math.hypot(local.position.x - message.position.x, local.position.y - message.position.y, local.position.z - message.position.z)
      : 0;
    const pan = local && distance > 0
      ? ((message.position.x - local.position.x) * Math.cos(local.yaw)
        - (message.position.z - local.position.z) * Math.sin(local.yaw)) / distance
      : 0;
    audio.explosion(distance, pan);
  } else if (message.type === "voice-state") {
    voice.handleVoiceState(message.fromId, message.micOn, message.speaking);
    syncVoiceHud();
  } else if (message.type === "voice-data") {
    voice.handleVoiceData(message.fromId, message.pcm);
    syncVoiceHud();
  } else if (message.type === "hit") {
    hud.showHit(message.headshot, message.blocked);
    if (message.weaponSlot === "knife") audio.knifeImpact();
    else audio.hit(message.headshot);
  } else if (message.type === "damage") {
    hud.showDamage(message.source);
    renderer.noteDamage(message.source);
    if (message.weaponSlot === "knife") audio.knifeImpact();
    audio.damage();
  } else if (message.type === "shot") {
    renderer.addShotEvent(
      message.shooterId, message.origin, message.end, message.hit, message.wallHit,
      message.classId, message.weaponSlot,
    );
    renderer.addHitFeedback(message.hitEntityId, message.remainingHp, message.hitPoint, message.blocked);
    if (message.hitEntityId) {
      hud.showFloatingDamage(
        renderer.projectPoint(message.hitPoint),
        message.damage,
        message.headshot,
        message.isKill,
        message.blocked,
      );
    }
    if (message.shooterId !== network.id) {
      hud.noteFiring(message.shooterId);
      const local = localPlayer();
      const distance = local
        ? Math.hypot(local.position.x - message.origin.x, local.position.y - message.origin.y, local.position.z - message.origin.z)
        : 0;
      const pan = local && distance > 0
        ? ((message.origin.x - local.position.x) * Math.cos(local.yaw)
          - (message.origin.z - local.position.z) * Math.sin(local.yaw)) / distance
        : 0;
      if (message.weaponSlot === "knife") audio.knifeSlash(distance, true, pan);
      else audio.shot(message.classId, distance, true, pan);
    }
  } else if (message.type === "error") {
    hud.showServerError(message.message);
  } else if (message.type === "kill") {
    const event: KillEvent = message.event;
    hud.addKill(event, localName);
    if (event.killer === localName) audio.killConfirm(event.headshot, event.multiKill);
    if (event.victim === localName) audio.death();
  } else if (message.type === "matchEnd") {
    latestPhase = "ENDED";
    latestTimeLeft = message.timeLeft;
    hud.setPodiumInfo(message.maps, message.winnerTeam, message.winnerId, message.mode);
    input.setMobileActive(false);
    audio.matchEnd();
  } else if (message.type === "matchStart") {
    latestPhase = "PLAYING";
    latestTimeLeft = message.timeLeft;
    applyMap(message.mapId, message.mode);
    syncMobileInput();
    audio.matchStart();
  } else if (message.type === "mapVotes") {
    hud.setMapVotes(message.votes);
  }
}

function localPlayer(): PublicPlayer | undefined {
  return network.players.find((player) => player.id === network.id);
}

function selectClass(index: number): void {
  hud.queueClass(index);
  const classId = CLASS_ORDER[index] as ClassId | undefined;
  if (classId) network.chooseClass(classId);
}

function syncMobileInput(): void {
  if (!touchMode) return;
  const local = localPlayer();
  input.setMobileActive(latestPhase === "PLAYING" && Boolean(local?.alive) && !hud.isPaused);
}

function aimSnapshot() {
  let aim = input.snapshot();
  const local = localPlayer();
  if (!touchMode || !playerSettings.mobileAimAssist || !local?.alive || !network.isConnected) return aim;
  const origin = {
    ...local.position,
    y: local.position.y + (local.crouching ? CROUCH_EYE_Y : STAND_EYE_Y),
  };
  const aimDirection = getAimDirection(aim.yaw, aim.pitch);
  let closest: { yaw: number; pitch: number; error: number } | null = null;
  for (const target of renderer.getRenderedPlayers(network.renderServerTime)) {
    if (target.id === local.id || !target.alive || target.spawnShield) continue;
    const boxes = playerBodyBoxes(target.position, target.crouching);
    const points = [
      {
        x: (boxes.body.min.x + boxes.body.max.x) / 2,
        y: boxes.body.min.y + (boxes.body.max.y - boxes.body.min.y) * 0.62,
        z: (boxes.body.min.z + boxes.body.max.z) / 2,
      },
      {
        x: (boxes.head.min.x + boxes.head.max.x) / 2,
        y: (boxes.head.min.y + boxes.head.max.y) / 2,
        z: (boxes.head.min.z + boxes.head.max.z) / 2,
      },
    ];
    for (const point of points) {
      const dx = point.x - origin.x;
      const dy = point.y - origin.y;
      const dz = point.z - origin.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance < 0.01 || distance > 30) continue;
      const direction = { x: dx / distance, y: dy / distance, z: dz / distance };
      const targetYaw = Math.atan2(-dx, -dz);
      const targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
      const dot = aimDirection.x * direction.x + aimDirection.y * direction.y + aimDirection.z * direction.z;
      const error = Math.acos(Math.max(-1, Math.min(1, dot)));
      if (error > 0.055 || (closest && error >= closest.error)) continue;
      const wallDistance = getMap(network.currentMapId).blocks.reduce((nearest, block) => {
        const hitDistance = rayAabb(origin, direction, block, distance);
        return hitDistance === null ? nearest : Math.min(nearest, hitDistance);
      }, Number.POSITIVE_INFINITY);
      if (wallDistance < distance - 0.04) continue;
      closest = { yaw: targetYaw, pitch: targetPitch, error };
    }
  }
  if (!closest) return aim;
  const strength = 0.16 * (1 - closest.error / 0.055);
  input.setAim(
    aim.yaw + clampAngle(wrapAngle(closest.yaw - aim.yaw) * strength, 0.03),
    aim.pitch + clampAngle((closest.pitch - aim.pitch) * strength, 0.03),
  );
  aim = input.snapshot();
  return aim;
}

function attemptGrenade(): void {
  if (!network.isConnected || latestPhase !== "PLAYING") return;
  const player = localPlayer();
  if (!player || !player.alive || player.grenades <= 0) return;
  const now = performance.now();
  if (now < nextGrenadeAt) return;
  nextGrenadeAt = now + 700;
  const aim = input.snapshot();
  network.throwGrenade(aim.yaw, aim.pitch);
  audio.grenadeThrow();
}

function attemptShot(): void {
  if (!network.isConnected) return;
  const aim = aimSnapshot();
  const player = localPlayer();
  if (!player) return;
  if (network.weaponSlot === "knife") {
    if (performance.now() < nextKnifeAttack) return;
    nextKnifeAttack = performance.now() + 420;
    network.shoot(aim.yaw, aim.pitch, aim.ads);
    audio.knifeSlash();
    renderer.noteKnifeAttack(network.id);
    return;
  }
  if (player.reloading) return;
  if (player.ammo <= 0) {
    network.shoot(aim.yaw, aim.pitch, aim.ads);
    return;
  }
  network.shoot(aim.yaw, aim.pitch, aim.ads);
  if (WEAPONS[player.classId].automatic) {
    nextAutomaticShot = performance.now() + WEAPONS[player.classId].fireIntervalMs;
  }
  audio.shot(player.classId);
  renderer.noteShot(player.classId);
}

let lastFrameErrorAt = -Infinity;

function frame(now: number): void {
  const safeNow = Number.isFinite(now) ? now : performance.now();
  try {
    updateFrame(safeNow);
  } catch (error) {
    if (safeNow - lastFrameErrorAt >= 5_000) {
      lastFrameErrorAt = safeNow;
      console.error("BLOCKSTRIKE recovered from a client frame error.", error);
      hud.showServerError("A game update was interrupted. The arena is recovering.");
    }
  }
  requestAnimationFrame(frame);
}

function updateFrame(now: number): void {
  const delta = previousFrame ? Math.min((now - previousFrame) / 1_000, 0.05) : 0;
  previousFrame = now;
  accumulator += delta;

  while (accumulator >= FIXED_DT) {
    const snapshot = aimSnapshot();
    network.sendInput(snapshot);
    const player = localPlayer();
    if (input.isFiring && player) {
      if (network.weaponSlot === "knife" && now >= nextKnifeAttack) attemptShot();
      else if (network.weaponSlot === "primary" && WEAPONS[player.classId].automatic && now >= nextAutomaticShot) {
        attemptShot();
      }
    }
    accumulator -= FIXED_DT;
  }

  if (network.consumeJumpPadEvent()) {
    audio.jumpPad();
    renderer.noteJumpPad();
  }

  // Subtle accelerating grenade fuse beep for active nearby grenades
  const beepNow = performance.now();
  if (network.grenades.length > 0 && beepNow >= nextGrenadeBeepAt) {
    const serverNow = network.estimatedServerTime;
    let soonest = Infinity;
    for (const g of network.grenades) {
      const rem = g.fuseEndsAt - serverNow;
      if (rem > 0 && rem < soonest) soonest = rem;
    }
    if (Number.isFinite(soonest)) {
      const urgency = Math.max(0, Math.min(1, 1 - soonest / 2_200));
      audio.grenadeBeep(urgency);
      nextGrenadeBeepAt = beepNow + (soonest < 650 ? 130 : soonest < 1_300 ? 240 : 420);
    }
  }

  const player = localPlayer();
  if (player) {
    if (player.reloading && !wasReloading) audio.reload(WEAPONS[player.classId].reloadMs);
    wasReloading = player.reloading;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    if (player.isSliding && !wasSliding) audio.slide(speed);
    if (player.onGround && speed > 2.5 && now >= nextFootstep) {
      audio.footstep(player.isSliding);
      nextFootstep = now + (player.isSliding ? 280 : 410);
    }
    if (!player.onGround && player.velocity.y < 0) {
      previousFallSpeed = Math.max(previousFallSpeed, Math.abs(player.velocity.y));
    }
    if (player.onGround && !wasOnGround) {
      audio.land(previousFallSpeed);
      previousFallSpeed = 0;
    }
    wasOnGround = player.onGround;
    wasSliding = player.isSliding;
  }

  frameCount++;
  if (now - fpsWindowStart >= 500) {
    fps = frameCount * 1_000 / (now - fpsWindowStart);
    frameCount = 0;
    fpsWindowStart = now;
  }
  const aim = aimSnapshot();
  const alpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));
  const smoothPos = network.getInterpolatedPosition(alpha, delta) ?? network.predictedPosition;
  if (player) hud.setLocalPose(player.position.x, player.position.z, aim.yaw);
  const mobileActive = hud.update(network.players, latestPhase, latestTimeLeft, fps, aim.ads);
  input.setMobileActive(mobileActive);
  renderer.update(
    now, delta, player, smoothPos,
    aim.yaw, aim.pitch, aim.ads, input.isLocked,
    network.renderServerTime,
  );
}

requestAnimationFrame(frame);

function wrapAngle(angle: number): number {
  return ((angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}

function clampAngle(angle: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, angle));
}

window.addEventListener("beforeunload", () => {
  input.dispose();
  voice.dispose();
  network.disconnect();
  renderer.dispose();
});
