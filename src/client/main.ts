import "./style.css";
import { CROUCH_EYE_Y, FIXED_DT, STAND_EYE_Y, type ClassId, type KillEvent, type PublicPlayer, type ServerMessage } from "../shared/types";
import { CLASS_ORDER, WEAPONS } from "../shared/weapons";
import { GameAudio } from "./audio";
import { GameHud } from "./hud";
import { InputController, isTouchDevice } from "./input";
import { NetworkClient } from "./network";
import { GameRenderer } from "./renderer";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("The application root element is missing.");

const sceneContainer = document.createElement("div");
sceneContainer.className = "scene-container";
const hudRoot = document.createElement("div");
hudRoot.className = "hud-root";
app.append(sceneContainer, hudRoot);

const touchMode = isTouchDevice();
const audio = new GameAudio();
const renderer = new GameRenderer(sceneContainer, touchMode);
let input: InputController;
let localName = "Guest_0000";
let previousFrame = 0;
let accumulator = 0;
let frameCount = 0;
let fps = 0;
let fpsWindowStart = performance.now();
let nextAutomaticShot = 0;
let nextFootstep = 0;
let wasSliding = false;
let localWasAlive = false;
let latestPhase: "PLAYING" | "ENDED" = "PLAYING";
let latestTimeLeft = 240_000;

const network = new NetworkClient(handleServerMessage, (status) => {
  hud.setConnectionStatus(status);
  if (status === "disconnected") renderer.setPlayers([], null);
}, (message) => hud.showServerError(message));
const hud = new GameHud(hudRoot, audio, {
  play: (name, classId, roomCode) => {
    audio.unlock();
    localName = name;
    network.connect(name, classId, roomCode);
    if (!touchMode) input.requestPointerLock();
  },
  reconnect: () => network.reconnectNow(),
  resume: () => {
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
});

input = new InputController(renderer.canvas, {
  shoot: () => attemptShot(),
  reload: () => {
    input.setTouchAds(false);
    network.reload();
    audio.reload();
  },
  classSelect: selectClass,
  scoreboard: (visible) => hud.showScoreboard(visible),
  reset: () => network.neutralInput(input.snapshot().yaw, input.snapshot().pitch),
  unlocked: () => hud.setPaused(true),
  locked: () => hud.setPaused(false),
  jump: () => audio.jump(),
  adsChanged: (active) => hud.setAdsActive(active),
}, hud.touchControls);

renderer.canvas.addEventListener("click", () => {
  if (!touchMode && network.isConnected && !input.isLocked) input.requestPointerLock();
});

function handleServerMessage(message: ServerMessage): void {
  if (message.type === "joined") {
    latestPhase = message.phase;
    latestTimeLeft = message.timeLeft;
    localName = message.name;
    hud.joined(message.id, message.name, message.roomCode);
    const local = message.players.find((player) => player.id === message.id);
    if (local) {
      input.setAim(local.yaw, local.pitch);
      localWasAlive = local.alive;
    }
    renderer.setPlayers(message.players, message.id);
    hud.setPaused(false);
    audio.matchStart();
    syncMobileInput();
  } else if (message.type === "snapshot") {
    latestPhase = message.phase;
    latestTimeLeft = message.timeLeft;
    const local = message.players.find((player) => player.id === network.id);
    if (local && !localWasAlive && local.alive) input.setAim(local.yaw, local.pitch);
    if (local) localWasAlive = local.alive;
    renderer.setPlayers(message.players, network.id);
    syncMobileInput();
  } else if (message.type === "playerJoined") {
    renderer.setPlayers([...network.players.filter((player) => player.id !== message.player.id), message.player], network.id);
  } else if (message.type === "playerLeft") {
    renderer.setPlayers(network.players, network.id);
  } else if (message.type === "hit") {
    hud.showHit(message.headshot);
    audio.hit(message.headshot);
  } else if (message.type === "damage") {
    hud.showDamage(message.source);
    renderer.noteDamage(message.source);
    audio.damage();
  } else if (message.type === "shot") {
    if (message.shooterId !== network.id) {
      const local = localPlayer();
      const distance = local
        ? Math.hypot(local.position.x - message.origin.x, local.position.y - message.origin.y, local.position.z - message.origin.z)
        : 0;
      renderer.addShotEvent(message.shooterId, message.origin, message.end, message.hit, message.wallHit);
      audio.shot(message.classId, distance, true);
    }
  } else if (message.type === "error") {
    hud.showServerError(message.message);
  } else if (message.type === "kill") {
    const event: KillEvent = message.event;
    hud.addKill(event, localName);
    if (event.killer === localName) audio.killConfirm(event.headshot);
    if (event.victim === localName) audio.death();
  } else if (message.type === "matchEnd") {
    latestPhase = "ENDED";
    latestTimeLeft = message.timeLeft;
    input.setMobileActive(false);
    audio.matchEnd();
  } else if (message.type === "matchStart") {
    latestPhase = "PLAYING";
    latestTimeLeft = message.timeLeft;
    syncMobileInput();
    audio.matchStart();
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

function attemptShot(): void {
  if (!network.isConnected) return;
  const aim = input.snapshot();
  const player = localPlayer();
  if (!player) return;
  network.shoot(aim.yaw, aim.pitch);
  if (WEAPONS[player.classId].automatic) {
    nextAutomaticShot = performance.now() + WEAPONS[player.classId].fireIntervalMs;
  }
  if (player.ammo <= 0 || player.reloading) return;
  audio.shot(player.classId);
  renderer.noteShot(player.classId);
  const position = network.predictedPosition ?? player.position;
  const eyeY = player.crouching ? CROUCH_EYE_Y : STAND_EYE_Y;
  const direction = {
    x: -Math.sin(aim.yaw) * Math.cos(aim.pitch),
    y: Math.sin(aim.pitch),
    z: -Math.cos(aim.yaw) * Math.cos(aim.pitch),
  };
  renderer.addTracer({ x: position.x, y: position.y + eyeY, z: position.z }, direction);
}

function frame(now: number): void {
  const delta = previousFrame ? Math.min((now - previousFrame) / 1_000, 0.05) : 0;
  previousFrame = now;
  accumulator += delta;

  while (accumulator >= FIXED_DT) {
    const snapshot = input.snapshot();
    network.sendInput(snapshot);
    const player = localPlayer();
    if (input.isFiring && player && WEAPONS[player.classId].automatic && now >= nextAutomaticShot) {
      attemptShot();
    }
    accumulator -= FIXED_DT;
  }

  const player = localPlayer();
  if (player) {
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    if (player.isSliding && !wasSliding) audio.slide();
    if (player.onGround && speed > 2.5 && now >= nextFootstep) {
      audio.footstep(player.isSliding);
      nextFootstep = now + (player.isSliding ? 280 : 410);
    }
    wasSliding = player.isSliding;
  }

  frameCount++;
  if (now - fpsWindowStart >= 500) {
    fps = frameCount * 1_000 / (now - fpsWindowStart);
    frameCount = 0;
    fpsWindowStart = now;
  }
  const aim = input.snapshot();
  const mobileActive = hud.update(network.players, latestPhase, latestTimeLeft, fps, aim.ads);
  input.setMobileActive(mobileActive);
  renderer.update(
    now, delta, player, network.predictedPosition,
    aim.yaw, aim.pitch, aim.ads, input.isLocked,
  );
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

window.addEventListener("beforeunload", () => {
  input.dispose();
  network.disconnect();
  renderer.dispose();
});
