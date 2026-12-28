import { CLASS_ORDER } from "../shared/weapons";
import { GAME_MODES, isValidRoomCode, MAP_IDS, SKIN_IDS, type AABB, type ClassId, type GameMode, type JumpPad, type KillEvent, type MapId, type MatchPhase, type PublicGrenade, type PublicPlayer, type SkinId, type TeamId, type Vec3 } from "../shared/types";
import { MAPS } from "../shared/maps";
import { WEAPONS } from "../shared/weapons";
import type { ConnectionStatus } from "./network";
import type { GameAudio } from "./audio";
import { isTouchDevice, type TouchControlElements } from "./input";
import { DEFAULT_SETTINGS, nextTimeOfDay, type GraphicsQuality, type PlayerSettings, type TimeOfDay } from "./settings";

const LOADOUT_KEY = "blockstrike.loadout.v1";

function savedLoadoutClass(): ClassId {
  try {
    const saved = localStorage.getItem(LOADOUT_KEY);
    if (saved && CLASS_ORDER.includes(saved as ClassId)) return saved as ClassId;
  } catch {
    // Storage unavailable: fall through to the default class.
  }
  return "vanguard";
}

function saveLoadoutClass(classId: ClassId): void {
  try {
    localStorage.setItem(LOADOUT_KEY, classId);
  } catch {
    // Storage unavailable: selection still applies for this session.
  }
}

const SKIN_LABELS: Record<SkinId, string> = {
  slate: "Slate Standard", volt: "Volt Cyan", copper: "Copper Forge", crimson: "Crimson Zero", glacier: "Glacier Ops",
};
const MODE_LABELS: Record<GameMode, string> = { FFA: "Free-For-All", TDM: "Team Deathmatch", GUNGAME: "Gun Game" };
const WEAPON_TAGS: Record<ClassId, string> = {
  vanguard: "RIFLE", phantom: "SNIPER", strider: "SMG", breacher: "SHOTGUN",
  marshal: "REVOLVER", bastion: "LMG", longshot: "DMR",
};

/** Original BLOCKSTRIKE emblem: sharp chevron over a pulse wave (inline SVG). */
export const BLOCKSTRIKE_EMBLEM = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">`
  + `<path d="M8 30 L32 12 L56 30 L48 30 L32 19 L16 30 Z" fill="#22d3ee"/>`
  + `<polyline points="8,42 22,42 27,30 34,50 39,42 56,42" fill="none" stroke="#f59e0b" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`
  + `</svg>`,
)}`;

/** Crisp stylized SVG silhouette used only if 3D snapshot capture fails. */
function weaponFallbackSvg(classId: ClassId): string {
  const barrel: Record<ClassId, number> = {
    vanguard: 150, phantom: 190, strider: 105, breacher: 165,
    marshal: 85, bastion: 175, longshot: 180,
  };
  const len = barrel[classId];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160" viewBox="0 0 320 160">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="#3a434c"/><stop offset="0.55" stop-color="#161b20"/>`
    + `<stop offset="1" stop-color="#454f59"/></linearGradient></defs>`
    + `<rect x="118" y="66" width="${len}" height="13" rx="3" fill="url(#g)"/>`
    + `<rect x="104" y="58" width="46" height="26" rx="4" fill="url(#g)"/>`
    + `<rect x="118" y="84" width="16" height="38" rx="3" fill="url(#g)"/>`
    + `<rect x="84" y="70" width="26" height="20" rx="3" fill="url(#g)"/>`
    + `<rect x="150" y="52" width="34" height="9" rx="2" fill="#22d3ee" opacity="0.85"/>`
    + `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function formatTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export class GameHud {
  private readonly startOverlay = element("section", "start-overlay");
  private readonly gameHud = element("div", "game-hud");
  private readonly reconnectOverlay = element("section", "reconnect-overlay hidden");
  private readonly pauseOverlay = element("section", "pause-overlay hidden");
  private readonly scoreboard = element("section", "scoreboard hidden");
  private readonly deathOverlay = element("section", "death-overlay hidden");
  private readonly podiumOverlay = element("section", "podium-overlay hidden");
  private readonly scopeOverlay = element("div", "scope-overlay hidden");
  private readonly settingsOverlay = element("section", "settings-overlay hidden");
  private readonly nameInput = element("input", "name-input");
  private readonly roomCodeInput = element("input", "room-code-input");
  private readonly roomFeedback = element("p", "room-feedback");
  private readonly createRoomButton = element("button", "create-room-button", "CREATE & COPY LINK");
  private readonly roomBadge = element("button", "room-badge hidden");
  private readonly privateWaitingBanner = element("div", "private-waiting-banner hidden");
  private readonly privateWaitingMessage = element("span", "private-waiting-message");
  private readonly copyInviteButton = element("button", "copy-invite-button", "COPY INVITE LINK");
  private readonly developerCredit = element("span", "developer-credit");
  private readonly damageVignette = element("div", "damage-vignette");
  private readonly damageArc = element("div", "damage-arc");
  private readonly playButton = element("button", "play-button", "CLICK TO PLAY");
  private readonly serverStatusPill = element("span", "server-status");
  private readonly publicModePill = element("div", "public-mode-pill", "FFA · 4 BOTS · AUTO-MAP");
  private readonly loadoutBadge = element("div", "loadout-badge", "Vanguard · AR-47 Pulse");
  private readonly pauseInfo = element("p", "pause-info");
  private readonly pauseCopyButton = element("button", "pause-copy-button", "COPY INVITE LINK");
  private readonly pauseSfxButton = element("button", "pause-quick-button", "SFX ON");
  private readonly podiumCountdownBar = element("div", "podium-countdown-bar");
  private readonly timer = element("span", "match-timer", "4:00");
  private readonly leader = element("span", "leader-pill", "NO LEADER");
  private readonly killFeed = element("div", "kill-feed");
  private readonly fpsPing = element("span", "fps-ping", "FPS -- · PING --");
  private readonly healthValue = element("strong", "health-value", "100");
  private readonly healthFill = element("span", "health-fill");
  private readonly classLabel = element("span", "class-label", "VANGUARD");
  private readonly shieldLabel = element("span", "shield-label hidden", "SPAWN SHIELD");
  private readonly streakLabel = element("span", "streak-label hidden");
  private readonly ammoValue = element("strong", "ammo-value", "30");
  private readonly ammoMax = element("span", "ammo-max", "/ 30");
  private readonly reloadFill = element("span", "reload-fill");
  private readonly crosshair = element("div", "crosshair");
  private readonly hitmarker = element("div", "hitmarker");
  private readonly statusMessage = element("p", "connection-status");
  private readonly reconnectButton = element("button", "reconnect-button", "RECONNECT");
  private readonly scoreboardBody = element("tbody");
  private readonly podiumList = element("div", "podium-list");
  private readonly podiumScoreboard = element("div", "podium-scoreboard");
  private readonly podiumBody = element("tbody");
  private readonly podiumMeta = element("p", "podium-meta");
  private readonly voteHost = element("div", "vote-host");
  private readonly minimapCanvas = element("canvas", "minimap-canvas");
  private readonly minimapWrap = element("div", "minimap-wrap");
  private readonly modeLabel = element("span", "leader-pill mode-pill", "FFA");
  private readonly deathTitle = element("strong", "death-title", "ELIMINATED");
  private readonly deathKiller = element("p", "death-killer");
  private readonly deathProgress = element("span", "death-progress-fill");
  private readonly queuedClass = element("span", "queued-class");
  private readonly deathQueuedClass = element("span", "queued-class");
  private readonly muteButton = element("button", "mute-button", "SOUND ON");
  private readonly micButton = element("button", "mic-button", "MIC OFF [V]");
  private readonly speakerButton = element("button", "speaker-button", "VOICE ON [B]");
  private readonly voiceStatus = element("span", "voice-status hidden");
  private readonly voiceUnlockPill = element("button", "voice-unlock-pill hidden", "Tap to enable voice");
  private readonly startMicButton = element("button", "icon-pill start-mic-button", "🎤 OFF");
  private readonly startSpeakerButton = element("button", "icon-pill start-speaker-button", "VOICE ON");
  private readonly pauseMicButton = element("button", "pause-voice-button", "MIC OFF [V]");
  private readonly pauseSpeakerButton = element("button", "pause-voice-button", "VOICE ON [B]");
  private readonly grenadeHud = element("div", "grenade-hud");
  private readonly grenadeCount = element("span", "grenade-count", "x1");
  private readonly grenadeRing = element("div", "grenade-ring");
  private readonly toastHost = element("div", "toast-host");
  private readonly startMuteButton = element("button", "icon-pill", "♪");
  private readonly startTimeButton = element("button", "icon-pill", "☼ DAY");
  private readonly pauseSettingsButton = element("button", "reconnect-button", "⚙ SETTINGS");
  private readonly settingsReadouts = new Map<keyof PlayerSettings, HTMLOutputElement>();
  private settings: PlayerSettings;
  private readonly classCards = new Map<ClassId, HTMLButtonElement>();
  private readonly touchMode: boolean;
  private touchRoot: HTMLDivElement | null = null;
  private touchElements: TouchControlElements | null = null;
  private touchSwapButton: HTMLButtonElement | null = null;
  private touchMuteButton: HTMLButtonElement | null = null;
  private touchMicButton: HTMLButtonElement | null = null;
  private settingsMuteButton: HTMLButtonElement | null = null;
  private touchGrenadeButton: HTMLButtonElement | null = null;
  private rotateOverlay: HTMLDivElement | null = null;
  private speakingIds: Set<string> = new Set();
  private selectedClass: ClassId = savedLoadoutClass();
  private localId: string | null = null;
  private lastKillAt = 0;
  private readonly feedEntries: HTMLElement[] = [];
  private readonly floatingDamage: HTMLElement[] = [];
  private connectedOnce = false;
  private scoreboardHeld = false;
  private currentPhase: MatchPhase = "PLAYING";
  private lastPodiumSecond = -1;
  private lastScoreboardRenderAt = 0;
  private activeRoomCode: string | null = null;
  private currentPlayers: PublicPlayer[] = [];
  private paused = false;
  private touchControlsActive = false;
  private minimapBlocks: AABB[] = [];
  private minimapSize = 120;
  private minimapPads: JumpPad[] = [];
  private minimapGrenades: PublicGrenade[] = [];
  private localPose: { x: number; z: number; yaw: number } | null = null;
  private readonly firingBlips = new Map<string, number>();
  private lastMinimapDrawAt = 0;
  private lastFrameAt = 0;
  private frameMs = 16;
  private podiumMaps: MapId[] = [...MAP_IDS];
  private podiumWinnerTeam: TeamId | null = null;
  private podiumWinnerId: string | null = null;
  private podiumMode: GameMode = "FFA";
  private mapVotes: Partial<Record<MapId, number>> = {};
  private roomMapSelect: HTMLSelectElement | null = null;
  private roomModeSelect: HTMLSelectElement | null = null;
  private graphicsSelect: HTMLSelectElement | null = null;
  private skinSelect: HTMLSelectElement | null = null;
  private telemetryToggle: HTMLButtonElement | null = null;
  private crosshairDotToggle: HTMLButtonElement | null = null;
  private crosshairDynamicToggle: HTMLButtonElement | null = null;
  private crosshairDotEl: HTMLSpanElement | null = null;
  private timeSelect: HTMLSelectElement | null = null;
  private crosshairSelect: HTMLSelectElement | null = null;
  private crosshairPreview: HTMLDivElement | null = null;
  private micMeterFill: HTMLDivElement | null = null;
  private voiceSettingButton: HTMLButtonElement | null = null;
  private readonly weaponThumbs = new Map<ClassId, HTMLImageElement>();
  private spotlightImg: HTMLImageElement | null = null;
  private spotlightName: HTMLElement | null = null;
  private spotlightWeapon: HTMLElement | null = null;
  private spotIndex: HTMLElement | null = null;
  private spotlightTag: HTMLSpanElement | null = null;
  private readonly spotBars = new Map<string, HTMLDivElement>();
  private readonly skinSwatches = new Map<SkinId, HTMLButtonElement>();
  private privateSection: HTMLDivElement | null = null;
  private publicSegButton: HTMLButtonElement | null = null;
  private privateSegButton: HTMLButtonElement | null = null;
  private lobbyPrivate = false;

  constructor(
    root: HTMLElement,
    private readonly audio: GameAudio,
    private readonly callbacks: {
      play: (name: string, classId: ClassId, roomCode: string | null, mapId: MapId, mode: GameMode) => void;
      reconnect: () => void;
      resume: () => void;
      classSelect: (index: number) => void;
      pause: (paused: boolean) => void;
      settingsChanged: (settings: PlayerSettings) => void;
      swapWeapon: () => void;
      throwGrenade: () => void;
      toggleMic: () => void;
      toggleSpeaker: () => void;
      unlockVoice: () => void;
      voteMap: (mapId: MapId) => void;
      weaponPreview?: (classId: ClassId, skinId: SkinId) => string | null;
      micLevel?: () => number;
      leaveToLobby: () => void;
    },
    initialSettings: PlayerSettings = DEFAULT_SETTINGS,
  ) {
    this.touchMode = isTouchDevice();
    this.settings = { ...initialSettings };
    this.developerCredit.textContent = "Created by Srihari Yogaprasad";
    document.body.classList.toggle("touch-device", this.touchMode);
    this.buildStartOverlay();
    this.buildGameHud();
    this.buildScoreboard();
    this.buildDeathOverlay();
    this.buildPodium();
    this.buildReconnect();
    this.buildPauseOverlay();
    if (this.touchMode) this.buildTouchControls();
    this.damageVignette.setAttribute("aria-hidden", "true");
    this.damageArc.setAttribute("aria-hidden", "true");
    this.voiceUnlockPill.type = "button";
    this.voiceUnlockPill.setAttribute("aria-label", "Enable voice chat audio");
    this.voiceUnlockPill.addEventListener("mousedown", (event) => event.stopPropagation());
    this.voiceUnlockPill.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.unlockVoice();
    });
    root.append(
      this.startOverlay, this.gameHud, this.scoreboard, this.deathOverlay,
      this.podiumOverlay, this.reconnectOverlay, this.pauseOverlay,
      this.settingsOverlay, this.voiceUnlockPill, this.toastHost,
      ...(this.touchRoot ? [this.touchRoot] : []),
      ...(this.rotateOverlay ? [this.rotateOverlay] : []),
      this.developerCredit,
    );
    if (this.touchMode) {
      window.addEventListener("resize", this.updateOrientation);
      window.addEventListener("orientationchange", this.updateOrientation);
      this.updateOrientation();
    }
  }

  get selectedClassId(): ClassId {
    return this.selectedClass;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isTouchMode(): boolean {
    return this.touchMode;
  }

  get touchControls(): TouchControlElements | null {
    return this.touchElements;
  }

  showScoreboard(visible: boolean): void {
    this.scoreboardHeld = visible;
    this.scoreboard.classList.toggle("hidden", !(visible || this.currentPhase === "ENDED") || !this.connectedOnce);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.pauseOverlay.classList.toggle("hidden", !paused || !this.connectedOnce);
  }

  joined(id: string, name: string, roomCode: string | null): void {
    this.localId = id;
    this.nameInput.value = name;
    this.setActiveRoom(roomCode);
    this.connectedOnce = true;
    this.startOverlay.classList.add("hidden");
    this.gameHud.classList.remove("hidden");
    this.developerCredit.classList.add("hidden");
    this.reconnectOverlay.classList.add("hidden");
  }

  setPauseInfo(mapName: string, mode: GameMode): void {
    const room = this.activeRoomCode ? ` · ROOM ${this.activeRoomCode}` : " · PUBLIC";
    this.pauseInfo.textContent = `${mapName} · ${MODE_LABELS[mode].toUpperCase()}${room}`;
    this.pauseCopyButton.classList.toggle("hidden", !this.activeRoomCode);
  }

  showLobby(): void {
    this.connectedOnce = false;
    this.localId = null;
    this.paused = false;
    this.pauseOverlay.classList.add("hidden");
    this.reconnectOverlay.classList.add("hidden");
    this.podiumOverlay.classList.add("hidden");
    this.deathOverlay.classList.add("hidden");
    this.gameHud.classList.add("hidden");
    this.startOverlay.classList.remove("hidden");
    this.developerCredit.classList.remove("hidden");
    this.serverStatusPill.textContent = "ONLINE · ARENA READY";
  }

  setConnectionStatus(status: ConnectionStatus): void {
    if (status === "connected") {
      this.statusMessage.textContent = "Connected. Joining match…";
      this.serverStatusPill.textContent = "ONLINE · IN ARENA";
      return;
    }
    if (status === "connecting") {
      this.statusMessage.textContent = "Connecting to arena…";
      this.serverStatusPill.textContent = "CONNECTING…";
      if (this.connectedOnce) this.reconnectOverlay.classList.remove("hidden");
      return;
    }
    this.statusMessage.textContent = status === "error"
      ? "Connection interrupted. Retrying…"
      : "Connection lost. Retrying automatically…";
    this.serverStatusPill.textContent = "RECONNECTING…";
    if (this.connectedOnce) this.reconnectOverlay.classList.remove("hidden");
  }

  showServerError(message: string): void {
    this.roomFeedback.textContent = message;
    this.roomFeedback.classList.add("room-feedback-error");
    this.statusMessage.textContent = message;
  }

  showToast(message: string): void {
    const toast = element("div", "hud-toast", message);
    this.toastHost.append(toast);
    window.setTimeout(() => toast.remove(), 2_400);
  }

  setVoiceState(
    micEnabled: boolean,
    voiceMuted: boolean,
    speakingIds: Set<string>,
    voiceStatus = "",
    needsUnlock = false,
  ): void {
    const speakerMuted = voiceMuted;
    this.speakingIds = speakingIds;
    const localSpeaking = this.localId !== null && speakingIds.has(this.localId);
    const micLabel = micEnabled ? "MIC ON [V]" : "MIC OFF [V]";
    const speakerLabel = speakerMuted ? "VOICE MUTE [B]" : "VOICE ON [B]";

    // Top-right HUD pills
    this.micButton.replaceChildren();
    if (micEnabled) {
      const dot = element("span", `mic-status-dot${localSpeaking ? " speaking" : ""}`);
      this.micButton.append(dot);
    }
    this.micButton.append(document.createTextNode(micLabel));
    this.micButton.classList.toggle("active", micEnabled);
    this.micButton.classList.toggle("speaking", localSpeaking);
    if (this.voiceSettingButton) this.voiceSettingButton.textContent = speakerLabel;
    this.speakerButton.textContent = speakerLabel;
    this.speakerButton.classList.toggle("muted", speakerMuted);

    // Live multiplayer voice diagnostics
    this.voiceStatus.textContent = voiceStatus;
    this.voiceStatus.title = voiceStatus;
    this.voiceStatus.classList.toggle("hidden", voiceStatus.length === 0);
    this.voiceStatus.classList.toggle("relay", false);

    // Browser autoplay recovery pill
    this.voiceUnlockPill.classList.toggle("hidden", !needsUnlock);

    // Start menu toolbar buttons
    this.startMicButton.replaceChildren();
    if (micEnabled) {
      this.startMicButton.append(element("span", `mic-status-dot${localSpeaking ? " speaking" : ""}`));
    }
    this.startMicButton.append(document.createTextNode(micEnabled ? "🎤 ON" : "🎤 OFF"));
    this.startMicButton.classList.toggle("active", micEnabled);
    this.startSpeakerButton.textContent = speakerMuted ? "VOICE MUTE" : "VOICE ON";
    this.startSpeakerButton.classList.toggle("muted", speakerMuted);

    // Pause overlay buttons
    this.pauseMicButton.replaceChildren();
    if (micEnabled) {
      this.pauseMicButton.append(element("span", `mic-status-dot${localSpeaking ? " speaking" : ""}`));
    }
    this.pauseMicButton.append(document.createTextNode(micLabel));
    this.pauseMicButton.classList.toggle("active", micEnabled);
    this.pauseMicButton.classList.toggle("speaking", localSpeaking);
    this.pauseSpeakerButton.textContent = speakerLabel;
    this.pauseSpeakerButton.classList.toggle("muted", speakerMuted);

    // Mobile utility pill
    if (this.touchMicButton) {
      this.touchMicButton.replaceChildren();
      if (micEnabled) {
        const dot = element("span", `mic-status-dot${localSpeaking ? " speaking" : ""}`);
        this.touchMicButton.append(dot);
      }
      this.touchMicButton.append(document.createTextNode(micEnabled ? "MIC ON" : "MIC OFF"));
      this.touchMicButton.classList.toggle("active", micEnabled);
    }
  }

  setMapData(blocks: AABB[], size: number, jumpPads: JumpPad[]): void {
    this.minimapBlocks = blocks;
    this.minimapSize = size;
    this.minimapPads = jumpPads;
    this.lastMinimapDrawAt = 0;
  }

  setMode(mode: GameMode): void {
    this.modeLabel.textContent = MODE_LABELS[mode].toUpperCase();
  }

  setMinimapGrenades(grenades: PublicGrenade[]): void {
    this.minimapGrenades = grenades;
  }

  setLocalPose(x: number, z: number, yaw: number): void {
    this.localPose = { x, z, yaw };
  }

  noteFiring(playerId: string): void {
    this.firingBlips.set(playerId, performance.now() + 1_500);
  }

  setPodiumInfo(maps: MapId[], winnerTeam: TeamId | null, winnerId: string | null, mode: GameMode): void {
    this.podiumMaps = maps;
    this.podiumWinnerTeam = winnerTeam;
    this.podiumWinnerId = winnerId;
    this.podiumMode = mode;
    this.mapVotes = {};
    this.lastPodiumSecond = -1;
  }

  setMapVotes(votes: Partial<Record<MapId, number>>): void {
    this.mapVotes = votes;
    this.lastPodiumSecond = -1;
  }

  private drawMinimap(players: PublicPlayer[]): void {
    const canvas = this.minimapCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx || !this.localPose) return;
    const w = canvas.width;
    const h = canvas.height;
    const scale = w / this.minimapSize;
    const cx = w / 2;
    const cy = h / 2;
    const toMap = (x: number, z: number): [number, number] => [
      cx + (x - this.localPose!.x) * scale,
      cy + (z - this.localPose!.z) * scale,
    ];
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(10, 16, 20, 0.85)";
    ctx.fillRect(0, 0, w, h);
    // Walls / platforms from the active map's AABB solids.
    ctx.fillStyle = "rgba(190, 205, 200, 0.55)";
    for (const block of this.minimapBlocks) {
      if (block.max.y <= 0.2 && block.material === "floor") continue;
      const [x1, y1] = toMap(block.min.x, block.min.z);
      const [x2, y2] = toMap(block.max.x, block.max.z);
      if (x2 < -10 || y2 < -10 || x1 > w + 10 || y1 > h + 10) continue;
      ctx.fillRect(x1, y1, Math.max(1, x2 - x1), Math.max(1, y2 - y1));
    }
    // Jump pads: cyan rings.
    ctx.strokeStyle = "#39f5e6";
    ctx.lineWidth = 1.6;
    for (const pad of this.minimapPads) {
      const [x, y] = toMap(pad.x, pad.z);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, pad.radius * scale), 0, Math.PI * 2);
      ctx.stroke();
    }
    // Active grenades: blinking red rings.
    const blink = Math.floor(performance.now() / 180) % 2 === 0;
    ctx.strokeStyle = blink ? "#ff4d4d" : "rgba(255,77,77,0.35)";
    for (const g of this.minimapGrenades) {
      const [x, y] = toMap(g.position.x, g.position.z);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    const now = performance.now();
    for (const player of players) {
      if (player.id === this.localId || !player.alive) continue;
      const [x, y] = toMap(player.position.x, player.position.z);
      if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue;
      const blipUntil = this.firingBlips.get(player.id) ?? 0;
      if (player.team) {
        // TDM teammates always shown; enemies only as brief firing blips.
        if (player.team === players.find((p) => p.id === this.localId)?.team) {
          ctx.fillStyle = "#4da3ff";
          ctx.beginPath();
          ctx.arc(x, y, 3.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (now < blipUntil) {
          ctx.fillStyle = `rgba(255,80,80,${Math.max(0.25, (blipUntil - now) / 1_500)})`;
          ctx.beginPath();
          ctx.arc(x, y, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (now < blipUntil) {
        ctx.fillStyle = `rgba(255,80,80,${Math.max(0.25, (blipUntil - now) / 1_500)})`;
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Facing cone + self marker.
    const yaw = this.localPose.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const angle = Math.atan2(fz, fx);
    ctx.fillStyle = "rgba(120, 230, 255, 0.35)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 26, angle - 0.42, angle + 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(120,230,255,0.9)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.stroke();
  }

  private capturePreview(classId: ClassId): string {
    try {
      const url = this.callbacks.weaponPreview?.(classId, this.settings.skinId);
      if (url) return url;
    } catch {
      // Fall through to the SVG silhouette.
    }
    return weaponFallbackSvg(classId);
  }

  private lastPreviewSkin: SkinId | null = null;

  refreshWeaponPreviews(): void {
    // Guard: re-rendering 8 studio previews on every settings tick (e.g.
    // slider drags) would jank — only capture when the skin actually changed
    // or previews were never generated.
    if (this.lastPreviewSkin !== this.settings.skinId || this.weaponThumbs.size === 0) {
      this.lastPreviewSkin = this.settings.skinId;
      for (const [classId, img] of this.weaponThumbs) {
        img.src = this.capturePreview(classId);
      }
      if (this.spotlightImg) this.spotlightImg.src = this.capturePreview(this.selectedClass);
    }
    for (const [skinId, button] of this.skinSwatches) {
      button.classList.toggle("active", skinId === this.settings.skinId);
      button.setAttribute("aria-pressed", String(skinId === this.settings.skinId));
    }
  }

  private updateSpotlight(): void {
    const weapon = WEAPONS[this.selectedClass];
    if (this.spotlightName) this.spotlightName.textContent = weapon.className;
    if (this.spotlightWeapon) this.spotlightWeapon.textContent = weapon.weaponName;
    if (this.spotIndex) {
      this.spotIndex.textContent = String(CLASS_ORDER.indexOf(this.selectedClass) + 1).padStart(2, "0");
    }
    if (this.spotlightTag) this.spotlightTag.textContent = WEAPON_TAGS[this.selectedClass];
    // Single sync point: every selection path (rail, arrows, ArrowLeft/Right,
    // 1-7 keys, pause/death pills, saved loadout on startup) funnels through
    // updateSpotlight, so the under-PLAY badge can never go stale.
    this.loadoutBadge.textContent = `${weapon.className} · ${weapon.weaponName}`;
    this.classLabel.textContent = weapon.className;
    if (this.spotlightImg) {
      this.spotlightImg.src = this.capturePreview(this.selectedClass);
      this.spotlightImg.classList.remove("spot-pop");
      void this.spotlightImg.offsetWidth;
      this.spotlightImg.classList.add("spot-pop");
    }
    const stats: Record<string, number> = {
      damage: Math.min(100, (weapon.bodyDamage / 72) * 100),
      fireRate: Math.min(100, (1000 / weapon.fireIntervalMs / 13.3) * 100),
      mobility: Math.min(100, (weapon.speed / 1.12) * 100),
      capacity: Math.min(100, (weapon.magazine / 50) * 100),
    };
    for (const [key, value] of Object.entries(stats)) {
      const fill = this.spotBars.get(key);
      if (fill) fill.style.width = `${Math.round(Math.max(6, value))}%`;
    }
  }

  private setLobbyMode(privateMode: boolean): void {
    this.audio.uiTab();
    this.lobbyPrivate = privateMode;
    this.publicModePill.classList.toggle("hidden", privateMode);
    if (this.privateSection) this.privateSection.classList.toggle("hidden", !privateMode);
    if (this.publicSegButton) {
      this.publicSegButton.classList.toggle("active", !privateMode);
      this.privateSegButton?.classList.toggle("active", privateMode);
    }
  }

  showDamage(source: Vec3): void {
    const local = this.currentPlayers.find((player) => player.id === this.localId);
    if (!local) return;
    const dx = source.x - local.position.x;
    const dz = source.z - local.position.z;
    const worldAngle = Math.atan2(-dx, -dz);
    const relativeAngle = ((worldAngle - local.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.damageArc.style.transform = `translate(-50%, -50%) rotate(${relativeAngle}rad)`;
    for (const node of [this.damageVignette, this.damageArc]) {
      node.classList.remove("damage-active");
      void node.offsetWidth;
      node.classList.add("damage-active");
    }
  }

  /** Homepage weapon selection: highlight + showcase + persisted loadout. */
  selectHomepageWeapon(index: number): void {
    const classId = CLASS_ORDER[((index % CLASS_ORDER.length) + CLASS_ORDER.length) % CLASS_ORDER.length];
    if (!classId) return;
    this.selectedClass = classId;
    saveLoadoutClass(classId);
    this.updateClassSelection();
    this.updateSpotlight();
  }

  queueClass(index: number): void {
    const classId = CLASS_ORDER[index];
    if (!classId) return;
    this.selectedClass = classId;
    saveLoadoutClass(classId);
    this.updateClassSelection();
    this.updateSpotlight();
    this.queuedClass.textContent = `${WEAPONS[classId].className} QUEUED FOR NEXT LIFE`;
    this.queuedClass.classList.remove("hidden");
    this.showToast(`Next respawn: ${WEAPONS[classId].weaponName}`);
    this.audio.uiSelect();
  }

  private makeGunPills(container: HTMLElement, className: string): HTMLButtonElement[] {
    const buttons: HTMLButtonElement[] = [];
    CLASS_ORDER.forEach((classId, index) => {
      const pill = element("button", className, `${index + 1} ${WEAPONS[classId].className}`);
      pill.type = "button";
      pill.dataset.classId = classId;
      pill.addEventListener("mousedown", (event) => event.stopPropagation());
      pill.addEventListener("mouseenter", () => this.audio.uiHover());
      pill.addEventListener("click", (event) => {
        event.stopPropagation();
        this.callbacks.classSelect(index);
      });
      container.append(pill);
      buttons.push(pill);
    });
    return buttons;
  }

  addKill(event: KillEvent, localName: string): void {
    const row = element("div", `feed-entry${event.killer === localName ? " feed-local" : ""}`);
    const killer = element("span", "feed-killer", event.killer);
    const victim = element("span", "feed-victim", event.victim);
    row.append(killer);
    if (event.weapon === "[BLADE]") {
      row.append(element("span", "feed-knife-badge", " [BLADE] "));
    } else if (event.weapon === "[FRAG]") {
      row.append(element("span", "feed-bomb-badge", " [FRAG] "));
    } else {
      row.append(element("span", "feed-weapon", ` ${event.weapon} `));
    }
    row.append(victim);
    if (event.headshot) row.append(element("span", "feed-headshot", " HS"));
    this.killFeed.prepend(row);
    this.feedEntries.unshift(row);
    while (this.feedEntries.length > 4) this.feedEntries.pop()?.remove();
    if (event.killer === localName) {
      const toast = element("div", "kill-confirmation");
      const baseAward = (event.weapon === "[FRAG]" ? 125 : event.weapon === "[BLADE]" ? 125 : 100) + (event.headshot ? 50 : 0);
      toast.append(element("strong", "kill-score", `+${baseAward}${event.headshot ? " HEADSHOT" : ""}`));
      if (event.airOrSlide) toast.append(element("span", "kill-bonus", "+25 AIR / SLIDE"));
      this.gameHud.append(toast);
      window.setTimeout(() => toast.remove(), 1_450);
      const labels: string[] = [];
      if (event.multiKill >= 6) labels.push("UNSTOPPABLE");
      else if (event.multiKill === 5) labels.push("RAMPAGE");
      else if (event.multiKill === 4) labels.push("QUAD KILL");
      else if (event.multiKill === 3) labels.push("TRIPLE KILL");
      else if (event.multiKill === 2) labels.push("DOUBLE KILL");
      if (event.noScope) labels.push("NO-SCOPE");
      else if (event.distance > 45) labels.push("LONGSHOT");
      if (event.airOrSlide) labels.push(event.weapon === "[BLADE]" ? "SLIDE KILL" : "AIRSHOT");
      for (const [i, label] of labels.entries()) {
        const banner = element("div", "multi-kill-banner", label);
        banner.style.marginTop = `${i * 46}px`;
        this.gameHud.append(banner);
        window.setTimeout(() => banner.remove(), 1_100);
      }
    }
  }

  showHit(headshot: boolean, blocked: "shield" | null = null): void {
    if (blocked === "shield") {
      const label = element("div", "shield-hit-label", "SHIELD");
      this.gameHud.append(label);
      window.setTimeout(() => label.remove(), 650);
      return;
    }
    this.lastKillAt = performance.now();
    this.hitmarker.classList.toggle("headshot", headshot);
    this.hitmarker.classList.add("visible");
    window.setTimeout(() => this.hitmarker.classList.remove("visible"), 140);
  }

  showFloatingDamage(
    point: { x: number; y: number } | null,
    damage: number,
    headshot: boolean,
    isKill: boolean,
    blocked: "shield" | null,
  ): void {
    if (!point) return;
    const label = blocked === "shield" ? "SHIELD" : `${Math.max(0, Math.round(damage))}${headshot ? "!" : ""}`;
    const node = element("span", `floating-damage${headshot ? " floating-headshot" : ""}${blocked ? " floating-shield" : ""}`, label);
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
    this.gameHud.append(node);
    this.floatingDamage.push(node);
    while (this.floatingDamage.length > 12) this.floatingDamage.shift()?.remove();
    window.setTimeout(() => {
      node.remove();
      const index = this.floatingDamage.indexOf(node);
      if (index >= 0) this.floatingDamage.splice(index, 1);
    }, 900);
    if (isKill) {
      const killLabel = element("span", "floating-kill", "KILL");
      killLabel.style.left = `${point.x}px`;
      killLabel.style.top = `${point.y - 22}px`;
      this.gameHud.append(killLabel);
      window.setTimeout(() => killLabel.remove(), 900);
    }
  }

  update(
    players: PublicPlayer[],
    phase: MatchPhase,
    timeLeft: number,
    fps: number,
    ads = false,
  ): boolean {
    this.updateOrientation();
    this.currentPlayers = players;
    this.currentPhase = phase;
    this.timer.textContent = formatTime(timeLeft);
    const leader = [...players].sort((a, b) => b.score - a.score)[0];
    this.leader.textContent = leader ? `${leader.name.toUpperCase()}  ${leader.score}` : "NO LEADER";
    const local = players.find((player) => player.id === this.localId);
    const waitingForPlayers = this.connectedOnce && this.activeRoomCode !== null
      && phase === "PLAYING" && players.filter((player) => !player.bot).length === 1;
    this.privateWaitingBanner.classList.toggle("hidden", !waitingForPlayers);
    if (waitingForPlayers) {
      this.privateWaitingMessage.textContent = `Waiting for players to join · Room: ${this.activeRoomCode}`;
    }
    if (this.connectedOnce) {
      const humans = players.filter((p) => !p.bot).length;
      this.serverStatusPill.textContent = `ONLINE · ${humans} IN ARENA`;
    }
    this.touchControlsActive = this.touchMode && this.connectedOnce && phase === "PLAYING"
      && Boolean(local?.alive) && !this.paused;
    this.touchRoot?.classList.toggle("hidden", !this.touchControlsActive);
    const frameNow = performance.now();
    if (this.lastFrameAt > 0) {
      const delta = frameNow - this.lastFrameAt;
      if (delta > 0 && delta < 250) this.frameMs = this.frameMs * 0.85 + delta * 0.15;
    }
    this.lastFrameAt = frameNow;
    this.fpsPing.classList.toggle("hidden", !this.settings.telemetry);
    this.fpsPing.textContent = `FPS ${Math.round(fps)} · ${this.frameMs.toFixed(1)} MS · PING ${local?.ping ?? "--"}`;
    if (!local) return this.touchControlsActive;
    this.healthValue.textContent = String(Math.ceil(local.health));
    this.healthFill.style.width = `${Math.max(0, local.health / local.maxHealth) * 100}%`;
    const knifeEquipped = local.weaponSlot === "knife";
    this.classLabel.textContent = knifeEquipped ? "TAC-BLADE" : WEAPONS[local.classId].className;
    this.ammoValue.textContent = knifeEquipped ? "∞" : local.reloading ? "RELOAD" : String(local.ammo);
    this.ammoMax.textContent = knifeEquipped ? "MELEE"
      : local.reloading ? "" : `/ ${WEAPONS[local.classId].magazine}`;
    this.reloadFill.style.width = `${knifeEquipped ? 0 : local.reloadProgress * 100}%`;
    this.grenadeCount.textContent = `x${local.grenades}`;
    this.grenadeHud.classList.toggle("empty", local.grenades <= 0);
    this.grenadeRing.style.setProperty("--recharge", `${Math.round(local.grenadeRechargeProgress * 360)}deg`);
    if (this.touchGrenadeButton) {
      this.touchGrenadeButton.textContent = `💣 ${local.grenades}`;
      this.touchGrenadeButton.classList.toggle("empty", local.grenades <= 0);
    }
    if (this.touchElements) {
      this.touchElements.fire.textContent = knifeEquipped ? "ATTACK" : "FIRE";
      this.touchElements.fire.setAttribute("aria-label", knifeEquipped ? "Attack with knife" : "Fire primary weapon");
      this.touchSwapButton!.textContent = knifeEquipped ? "BLADE" : "GUN";
      this.touchSwapButton!.setAttribute("aria-label", knifeEquipped ? "Switch to primary gun" : "Switch to combat knife");
      this.touchSwapButton!.classList.toggle("active", knifeEquipped);
    }
    this.shieldLabel.classList.toggle("hidden", !local.spawnShield);
    this.streakLabel.classList.toggle("hidden", local.streak < 3);
    this.streakLabel.textContent = local.streak >= 10 ? `RAMPAGE · ${local.streak}`
      : local.streak >= 5 ? `ON FIRE · ${local.streak}` : `STREAK · ${local.streak}`;
    this.queuedClass.textContent = this.selectedClass !== local.classId
      ? `${WEAPONS[this.selectedClass].className} QUEUED` : "";
    this.queuedClass.classList.toggle("hidden", this.selectedClass === local.classId);
    this.deathOverlay.classList.toggle("hidden", local.alive);
    if (!local.alive) {
      this.deathKiller.textContent = local.lastKiller
        ? `ELIMINATED BY ${local.lastKiller} · ${local.lastWeapon}`
        : "Out of bounds";
      const remaining = Math.max(0, local.deadUntil - Date.now());
      this.deathProgress.style.width = `${(1 - remaining / 3_000) * 100}%`;
      this.deathQueuedClass.textContent = this.selectedClass !== local.classId
        ? `${WEAPONS[this.selectedClass].className} READY NEXT LIFE` : "";
      this.deathQueuedClass.classList.toggle("hidden", this.selectedClass === local.classId);
    }
    this.podiumOverlay.classList.toggle("hidden", phase !== "ENDED");
    if (phase === "ENDED") this.renderPodium(players, timeLeft);
    const scoreboardVisible = this.scoreboardHeld || phase === "ENDED";
    this.scoreboard.classList.toggle("hidden", !scoreboardVisible);
    if (scoreboardVisible && performance.now() - this.lastScoreboardRenderAt >= 100) {
      this.lastScoreboardRenderAt = performance.now();
      this.renderScoreboard(players);
    }
    const scoped = local.weaponSlot === "primary" && local.classId === "phantom" && ads;
    this.gameHud.classList.toggle("sniper-ads", scoped);
    this.scopeOverlay.classList.toggle("hidden", !scoped);
    const speed = Math.hypot(local.velocity.x, local.velocity.z);
    const spreadExpand = this.settings.crosshairDynamic ? Math.min(speed * 0.6, 10) : 0;
    this.crosshair.style.setProperty("--spread", `${this.settings.crosshairGap + spreadExpand}px`);
    if (this.micMeterFill) {
      let level = 0;
      try {
        level = this.callbacks.micLevel?.() ?? 0;
      } catch {
        level = 0;
      }
      this.micMeterFill.style.width = `${Math.min(100, Math.max(0, level * 320))}%`;
    }
    if (performance.now() - this.lastKillAt > 200) this.hitmarker.classList.remove("visible");
    if (frameNow - this.lastMinimapDrawAt >= 100) {
      this.lastMinimapDrawAt = frameNow;
      this.drawMinimap(players);
    }
    return this.touchControlsActive;
  }

  private buildStartOverlay(): void {
    const shell = element("div", "start-card editorial-shell");

    // Zone 1: top architectural strip.
    const topStrip = element("header", "top-strip");
    const brandBlock = element("div", "strip-brand");
    const emblemImg = element("img", "strip-emblem");
    emblemImg.src = BLOCKSTRIKE_EMBLEM;
    emblemImg.alt = "BLOCKSTRIKE emblem";
    emblemImg.draggable = false;
    const creditLabel = element("span", "strip-credit", "Created by Srihari Yogaprasad");
    brandBlock.append(emblemImg, element("strong", "strip-wordmark", "BLOCKSTRIKE"), creditLabel);
    this.serverStatusPill.textContent = "ONLINE · ARENA READY";
    const toolbarRight = element("span", "toolbar-right");
    const settingsButton = this.makeIconButton("⚙", "Open settings", () => this.openSettings());
    this.startTimeButton.type = "button";
    this.startTimeButton.setAttribute("aria-label", "Change time of day");
    this.startTimeButton.addEventListener("click", () => {
      this.updateSettings({ timeOfDay: nextTimeOfDay(this.settings.timeOfDay) });
    });
    this.startMuteButton.type = "button";
    this.startMuteButton.setAttribute("aria-label", "Toggle sound");
    this.startMuteButton.addEventListener("click", () => this.toggleMute());
    this.startMicButton.type = "button";
    this.startMicButton.setAttribute("aria-label", "Toggle microphone");
    this.startMicButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.startMicButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.toggleMic();
    });
    this.startSpeakerButton.type = "button";
    this.startSpeakerButton.setAttribute("aria-label", "Toggle voice speaker audio");
    this.startSpeakerButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.startSpeakerButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.toggleSpeaker();
    });
    toolbarRight.append(this.startTimeButton, this.startMicButton, this.startSpeakerButton, this.startMuteButton, settingsButton);
    topStrip.append(brandBlock, this.serverStatusPill, toolbarRight);

    // Zone 2: vertical weapon index rail.
    const rail = element("aside", "weapon-rail");
    rail.append(element("span", "rail-title", "ARSENAL / 07"));
    const railList = element("div", "rail-list");
    for (const classId of CLASS_ORDER) {
      const weapon = WEAPONS[classId];
      const row = element("button", "class-card rail-row");
      row.type = "button";
      row.dataset.classId = classId;
      const thumb = element("img", "weapon-thumb rail-thumb");
      thumb.alt = weapon.weaponName;
      thumb.src = weaponFallbackSvg(classId);
      thumb.draggable = false;
      this.weaponThumbs.set(classId, thumb);
      const meta = element("span", "rail-meta");
      meta.append(
        element("strong", "rail-name", weapon.className),
        element("span", "rail-tag", WEAPON_TAGS[classId]),
      );
      row.append(
        element("span", "rail-index", String(CLASS_ORDER.indexOf(classId) + 1).padStart(2, "0")),
        thumb,
        meta,
      );
      row.addEventListener("mouseenter", () => this.audio.uiHover());
      row.addEventListener("click", () => {
        this.audio.uiSelect();
        this.selectHomepageWeapon(CLASS_ORDER.indexOf(classId));
      });
      this.classCards.set(classId, row);
      railList.append(row);
    }
    rail.append(railList);
    this.updateClassSelection();

    // Zone 3: open center stage with wordmark + frameless showcase.
    const stage = element("main", "editorial-stage");
    this.spotIndex = element("span", "spot-index", "01");
    const wordmark = element("h1", "game-title editorial-wordmark");
    wordmark.append(document.createTextNode("BLOCKSTRIKE"), element("span", "wordmark-slash", "/"));
    const subtitle = element("p", "game-subtitle editorial-subtitle", "MULTIPLAYER · 3D ARENA FPS");
    const heroBlock = element("div", "stage-hero");
    heroBlock.append(wordmark, subtitle);
    if (!this.touchMode) {
      heroBlock.append(element("p", "key-legend editorial-keys",
        "WASD MOVE · SPACE JUMP · SHIFT/C SLIDE · G FRAG · V MIC · I INSPECT · Q/F BLADE · RMB AIM · R RELOAD · TAB SCORES"));
    }
    const showcase = element("section", "showcase");
    this.spotlightImg = element("img", "spotlight-img showcase-img");
    this.spotlightImg.alt = "Selected weapon preview";
    this.spotlightImg.src = weaponFallbackSvg(this.selectedClass);
    this.spotlightImg.draggable = false;
    this.spotlightWeapon = element("span", "spotlight-weapon", WEAPONS[this.selectedClass].weaponName);
    this.spotlightName = element("strong", "spotlight-name", WEAPONS[this.selectedClass].className);
    this.spotlightTag = element("span", "spotlight-tag", WEAPON_TAGS[this.selectedClass]);
    const spotHead = element("div", "spotlight-head showcase-head");
    spotHead.append(this.spotlightName, this.spotlightTag, this.spotlightWeapon);
    const spotBarsHost = element("div", "spotlight-bars");
    for (const [key, label] of [["damage", "DMG"], ["fireRate", "RPM"], ["mobility", "MOB"], ["capacity", "MAG"]] as const) {
      const row = element("div", "spot-bar-row");
      const fill = element("div", "spot-bar-fill");
      this.spotBars.set(key, fill);
      const track = element("div", "spot-bar-track");
      track.append(fill);
      row.append(element("span", "spot-bar-label", label), track);
      spotBarsHost.append(row);
    }
    const swatchHost = element("div", "skin-swatches showcase-swatches");
    const swatchColors: Record<SkinId, string> = {
      slate: "#7d8b99", volt: "#22d3ee", copper: "#c07f2e", crimson: "#b91c2e", glacier: "#dfe9f2",
    };
    SKIN_IDS.forEach((skinId, i) => {
      const swatch = element("button", "skin-swatch", String(i + 1).padStart(2, "0"));
      swatch.type = "button";
      swatch.title = SKIN_LABELS[skinId];
      swatch.setAttribute("aria-label", `Weapon skin ${SKIN_LABELS[skinId]}`);
      swatch.style.setProperty("--swatch", swatchColors[skinId]);
      swatch.addEventListener("mouseenter", () => this.audio.uiHover());
      swatch.addEventListener("click", (event) => {
        event.stopPropagation();
        this.audio.uiSelect();
        this.updateSettings({ skinId });
        this.refreshWeaponPreviews();
      });
      this.skinSwatches.set(skinId, swatch);
      swatchHost.append(swatch);
    });
    const prevArrow = element("button", "showcase-arrow showcase-arrow-prev", "◀");
    prevArrow.type = "button";
    prevArrow.setAttribute("aria-label", "Previous weapon");
    prevArrow.addEventListener("click", (event) => {
      event.stopPropagation();
      this.audio.uiSelect();
      this.selectHomepageWeapon(CLASS_ORDER.indexOf(this.selectedClass) - 1);
    });
    const nextArrow = element("button", "showcase-arrow showcase-arrow-next", "▶");
    nextArrow.type = "button";
    nextArrow.setAttribute("aria-label", "Next weapon");
    nextArrow.addEventListener("click", (event) => {
      event.stopPropagation();
      this.audio.uiSelect();
      this.selectHomepageWeapon(CLASS_ORDER.indexOf(this.selectedClass) + 1);
    });
    showcase.append(
      prevArrow,
      nextArrow,
      this.spotIndex,
      element("span", "showcase-eyebrow", "FEATURED // LIVE RENDER"),
      this.spotlightImg,
      spotHead,
      spotBarsHost,
      swatchHost,
    );
    const emberField = element("div", "ember-field");
    emberField.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 16; i++) {
      const ember = element("span", "ember");
      ember.style.setProperty("--ex", `${(i * 61) % 100}%`);
      ember.style.setProperty("--ed", `${7 + (i % 5) * 2.4}s`);
      ember.style.setProperty("--edl", `${-(i * 137) % 11}s`);
      ember.style.setProperty("--es", `${2 + (i % 3)}px`);
      emberField.append(ember);
    }
    stage.append(emberField, heroBlock, showcase);
    stage.addEventListener("pointermove", (event) => {
      if (window.matchMedia("(hover: none)").matches) return;
      const rect = showcase.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
      showcase.style.transform = `translateY(-50%) perspective(900px) rotateY(${nx * 5}deg) rotateX(${-ny * 4}deg)`;
    });
    stage.addEventListener("pointerleave", () => {
      showcase.style.transform = "";
    });
    document.addEventListener("keydown", (event) => {
      if (this.startOverlay.classList.contains("hidden")) return;
      const target = event.target;
      if (target instanceof HTMLElement
        && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      this.audio.uiSelect();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      this.selectHomepageWeapon(CLASS_ORDER.indexOf(this.selectedClass) + delta);
    });

    const bodyRow = element("div", "editorial-body");
    bodyRow.append(rail, stage);

    // Zone 4: bottom command dock.
    const dock = element("footer", "command-dock");
    const callsignSlot = element("div", "dock-slot dock-callsign");
    const nameLabel = element("label", "field-label dock-label", "CALLSIGN");
    this.nameInput.type = "text";
    this.nameInput.maxLength = 16;
    this.nameInput.autocomplete = "off";
    this.nameInput.placeholder = "Guest_0000";
    this.nameInput.value = `Guest_${Math.floor(1_000 + Math.random() * 9_000)}`;
    nameLabel.append(this.nameInput);
    callsignSlot.append(nameLabel);
    const dockMid = element("div", "dock-slot dock-mid");
    const segControl = element("div", "mode-segment dock-segment");
    this.publicSegButton = element("button", "mode-seg active", "PUBLIC");
    this.privateSegButton = element("button", "mode-seg", "PRIVATE");
    this.publicSegButton.type = "button";
    this.privateSegButton.type = "button";
    this.publicSegButton.addEventListener("click", () => this.setLobbyMode(false));
    this.privateSegButton.addEventListener("click", () => this.setLobbyMode(true));
    segControl.append(this.publicSegButton, this.privateSegButton);
    dockMid.append(segControl, this.publicModePill);
    this.privateSection = element("div", "private-section dock-tray hidden");
    const roomLabel = element("label", "field-label dock-label", "ROOM CODE");
    this.roomCodeInput.type = "text";
    this.roomCodeInput.maxLength = 6;
    this.roomCodeInput.autocomplete = "off";
    this.roomCodeInput.spellcheck = false;
    this.roomCodeInput.placeholder = "4–6 LETTERS OR NUMBERS";
    this.roomCodeInput.setAttribute("aria-label", "Private room code");
    this.roomCodeInput.addEventListener("input", () => {
      const raw = this.roomCodeInput.value;
      const sanitized = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
      this.roomCodeInput.value = sanitized;
      this.roomFeedback.classList.remove("room-feedback-error");
      const invalidCharacters = raw.toUpperCase().replace(/[A-Z0-9]/g, "").length > 0
        || raw.length > 6;
      this.setRoomUrl(isValidRoomCode(sanitized) ? sanitized : null);
      this.roomFeedback.textContent = invalidCharacters
        ? "Invalid characters removed; use 4–6 letters or numbers."
        : sanitized ? "Room code ready." : "Leave blank for public matchmaking.";
    });
    roomLabel.append(this.roomCodeInput);
    const roomControls = element("div", "room-controls dock-tray-controls");
    this.createRoomButton.type = "button";
    this.createRoomButton.addEventListener("click", () => this.createPrivateRoom());
    roomControls.append(this.createRoomButton);
    const inviteCode = new URL(location.href).searchParams.get("room");
    if (inviteCode !== null) {
      this.setLobbyMode(true);
      if (isValidRoomCode(inviteCode)) {
        this.roomCodeInput.value = inviteCode;
        this.roomFeedback.textContent = `Private invite detected: ${inviteCode}`;
      } else {
        this.roomCodeInput.value = inviteCode;
        this.roomFeedback.textContent = "Invalid room code. Use 4–6 uppercase letters or numbers.";
        this.roomFeedback.classList.add("room-feedback-error");
      }
    } else {
      this.roomFeedback.textContent = "Leave blank for public matchmaking.";
    }
    roomControls.append(this.roomFeedback);
    const roomPrefs = element("div", "room-prefs dock-tray-prefs");
    const mapLabel = element("label", "field-label dock-label", "MAP");
    this.roomMapSelect = element("select", "setting-select room-pref-select");
    for (const mapId of MAP_IDS) {
      const option = element("option", "", MAPS[mapId].name);
      option.value = mapId;
      this.roomMapSelect.append(option);
    }
    this.roomMapSelect.value = "ironworks";
    mapLabel.append(this.roomMapSelect);
    const modePickLabel = element("label", "field-label dock-label", "MODE");
    this.roomModeSelect = element("select", "setting-select room-pref-select");
    for (const mode of GAME_MODES) {
      const option = element("option", "", MODE_LABELS[mode]);
      option.value = mode;
      this.roomModeSelect.append(option);
    }
    this.roomModeSelect.value = "FFA";
    modePickLabel.append(this.roomModeSelect);
    roomPrefs.append(mapLabel, modePickLabel);
    this.privateSection.append(roomLabel, roomControls, roomPrefs);
    dockMid.append(this.privateSection);
    const playSlot = element("div", "dock-slot dock-play");
    this.playButton.type = "button";
    const startPlay = (): void => {
      const name = this.nameInput.value.replace(/[^a-zA-Z0-9 _-]/g, "").trim().slice(0, 16);
      const rawRoomCode = this.lobbyPrivate ? this.roomCodeInput.value : "";
      if (this.lobbyPrivate && !rawRoomCode) {
        this.roomFeedback.textContent = "Enter a room code or tap CREATE & COPY LINK.";
        this.roomFeedback.classList.add("room-feedback-error");
        return;
      }
      if (rawRoomCode && !isValidRoomCode(rawRoomCode)) {
        this.roomFeedback.textContent = "Room codes must be 4–6 uppercase letters or numbers.";
        this.roomFeedback.classList.add("room-feedback-error");
        return;
      }
      this.callbacks.play(
        name, this.selectedClass, rawRoomCode || null,
        (this.roomMapSelect?.value as MapId | undefined) ?? "ironworks",
        (this.roomModeSelect?.value as GameMode | undefined) ?? "FFA",
      );
    };
    this.playButton.addEventListener("click", startPlay);
    for (const input of [this.nameInput, this.roomCodeInput]) {
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          startPlay();
        }
      });
    }
    this.playButton.prepend(element("span", "play-ready-dot"));
    this.playButton.append(element("span", "play-arrow", "→"));
    this.loadoutBadge.textContent = `${WEAPONS[this.selectedClass].className} · ${WEAPONS[this.selectedClass].weaponName}`;
    playSlot.append(this.playButton, this.loadoutBadge);
    dock.append(callsignSlot, dockMid, playSlot);

    shell.append(topStrip, bodyRow, dock);
    this.startOverlay.append(shell);
    this.buildSettingsOverlay();
    this.refreshSettingLabels();
    this.refreshWeaponPreviews();
    this.updateSpotlight();
  }

  private buildGameHud(): void {
    this.gameHud.classList.add("hidden");
    const top = element("div", "hud-top");
    const match = element("div", "match-pill");
    match.append(element("span", "eyebrow", "FREE FOR ALL"), this.timer, this.leader, this.modeLabel);
    this.minimapCanvas.width = 150;
    this.minimapCanvas.height = 150;
    this.minimapWrap.setAttribute("aria-label", "Tactical minimap");
    this.minimapWrap.append(this.minimapCanvas);
    const right = element("div", "hud-top-right");
    this.roomBadge.type = "button";
    this.roomBadge.addEventListener("click", () => {
      if (this.activeRoomCode) void this.copyInvite(this.activeRoomCode);
    });
    this.copyInviteButton.type = "button";
    this.copyInviteButton.addEventListener("click", () => {
      if (this.activeRoomCode) void this.copyInvite(this.activeRoomCode);
    });
    this.copyInviteButton.setAttribute("aria-label", "Copy private room invite link");
    this.privateWaitingBanner.append(this.privateWaitingMessage, this.copyInviteButton);
    this.muteButton.type = "button";
    this.muteButton.addEventListener("click", () => this.toggleMute());
    this.micButton.type = "button";
    this.micButton.setAttribute("aria-label", "Toggle microphone");
    this.micButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.micButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.toggleMic();
    });
    this.speakerButton.type = "button";
    this.speakerButton.setAttribute("aria-label", "Mute incoming voice chat");
    this.speakerButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.speakerButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.toggleSpeaker();
    });
    const voiceControls = element("div", "voice-controls");
    voiceControls.append(this.micButton, this.speakerButton, this.muteButton);
    right.append(this.roomBadge, this.killFeed, this.fpsPing, voiceControls, this.voiceStatus);
    top.append(match, right);
    const crosshairShell = element("div", "crosshair-shell");
    for (let index = 0; index < 4; index++) crosshairShell.append(element("i", `crosshair-tick tick-${index}`));
    this.crosshairDotEl = element("span", "crosshair-dot");
    crosshairShell.append(this.crosshairDotEl);
    this.crosshair.append(crosshairShell);
    const bottomLeft = element("div", "hud-bottom-left");
    const health = element("div", "health-panel");
    const bar = element("div", "health-bar");
    bar.append(this.healthFill);
    health.append(this.healthValue, element("span", "health-unit", "HP"), bar);
    bottomLeft.append(health, this.classLabel, this.shieldLabel, this.streakLabel, this.queuedClass);
    const ammo = element("div", "ammo-panel");
    const reload = element("div", "reload-bar");
    reload.append(this.reloadFill);
    ammo.append(this.ammoValue, this.ammoMax, reload);
    const grenadeIcon = element("span", "grenade-icon", "💣");
    this.grenadeRing.append(grenadeIcon);
    this.grenadeHud.append(this.grenadeRing, this.grenadeCount, element("span", "grenade-key", "G"));
    const hint = element("span", "ammo-hint", "R RELOAD · G FRAG · Q BLADE");
    const bottomRight = element("div", "hud-bottom-right");
    bottomRight.append(this.grenadeHud, ammo, hint);
    const hitmarker = element("div", "hitmarker-cross");
    hitmarker.append(element("i"), element("i"), element("i"), element("i"));
    this.hitmarker.append(hitmarker);
    const scopeCrosshair = element("span", "scope-reticle");
    this.scopeOverlay.append(scopeCrosshair);
    this.gameHud.append(top, this.minimapWrap, this.privateWaitingBanner, this.crosshair, this.hitmarker, this.damageArc, this.damageVignette,
      bottomLeft, bottomRight, this.scopeOverlay);
  }

  private buildScoreboard(): void {
    const title = element("div", "scoreboard-title");
    title.append(element("strong", "", "ARENA SCOREBOARD"), element("span", "", "HOLD TAB"));
    const table = element("table", "score-table");
    const head = element("thead");
    const headerRow = element("tr");
    for (const label of ["#", "PLAYER", "WEAPON", "SCORE", "K", "D", "HS", "ACC%", "PING"]) {
      headerRow.append(element("th", "", label));
    }
    head.append(headerRow);
    table.append(head, this.scoreboardBody);
    this.scoreboard.append(title, table);
  }

  private buildDeathOverlay(): void {
    const progress = element("div", "death-progress");
    progress.append(this.deathProgress);
    const gunRow = element("div", "death-gun-row");
    this.makeGunPills(gunRow, "death-gun-pill");
    this.deathOverlay.append(
      this.deathTitle,
      this.deathKiller,
      progress,
      gunRow,
      this.deathQueuedClass,
    );
  }

  private buildPodium(): void {
    const table = element("table", "score-table podium-score-table");
    const head = element("thead");
    const row = element("tr");
    for (const label of ["#", "PLAYER", "WEAPON", "SCORE", "K", "D", "HS", "ACC%"]) row.append(element("th", "", label));
    head.append(row);
    table.append(head, this.podiumBody);
    this.podiumScoreboard.append(table);
    this.podiumOverlay.append(
      element("span", "eyebrow", "MATCH COMPLETE"),
      element("h2", "podium-title", "TOP OPERATORS"),
      this.podiumMeta,
      this.podiumList,
      this.voteHost,
      this.podiumScoreboard,
      element("p", "podium-countdown", "NEXT ROUND IN 12"),
      this.podiumCountdownBar,
    );
  }

  private buildReconnect(): void {
    this.reconnectOverlay.append(
      element("span", "eyebrow", "SIGNAL LOST"),
      element("h2", "reconnect-title", "CONNECTION INTERRUPTED"),
      this.statusMessage,
    );
    this.reconnectButton.type = "button";
    this.reconnectButton.addEventListener("click", this.callbacks.reconnect);
    this.reconnectOverlay.append(this.reconnectButton);
  }

  private buildPauseOverlay(): void {
    const resume = element("button", "reconnect-button pause-resume-button", "CLICK TO RESUME");
    resume.type = "button";
    resume.addEventListener("click", () => {
      this.audio.uiLaunch();
      this.callbacks.resume();
    });
    const pauseInfoRow = element("div", "pause-info-row");
    this.pauseCopyButton.type = "button";
    this.pauseCopyButton.addEventListener("click", (event) => {
      event.stopPropagation();
      if (this.activeRoomCode) void this.copyInvite(this.activeRoomCode);
    });
    pauseInfoRow.append(this.pauseInfo, this.pauseCopyButton);
    const voiceRow = element("div", "pause-voice-row");
    this.pauseMicButton.type = "button";
    this.pauseMicButton.setAttribute("aria-label", "Toggle microphone");
    this.pauseMicButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.pauseMicButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.toggleMic();
    });
    this.pauseSpeakerButton.type = "button";
    this.pauseSpeakerButton.setAttribute("aria-label", "Toggle voice speaker audio");
    this.pauseSpeakerButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.pauseSpeakerButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.toggleSpeaker();
    });
    this.pauseSfxButton.type = "button";
    this.pauseSfxButton.setAttribute("aria-label", "Toggle game sound effects");
    this.pauseSfxButton.addEventListener("mousedown", (event) => event.stopPropagation());
    this.pauseSfxButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleMute();
    });
    const switchClass = element("button", "pause-quick-button", "SWITCH CLASS");
    switchClass.type = "button";
    switchClass.addEventListener("mousedown", (event) => event.stopPropagation());
    switchClass.addEventListener("click", (event) => {
      event.stopPropagation();
      const next = (CLASS_ORDER.indexOf(this.selectedClass) + 1) % CLASS_ORDER.length;
      this.callbacks.classSelect(next);
    });
    const leave = element("button", "pause-quick-button pause-leave-button", "LEAVE TO LOBBY");
    leave.type = "button";
    leave.addEventListener("mousedown", (event) => event.stopPropagation());
    leave.addEventListener("click", (event) => {
      event.stopPropagation();
      this.callbacks.leaveToLobby();
    });
    voiceRow.append(this.pauseMicButton, this.pauseSpeakerButton, this.pauseSfxButton, switchClass, leave);
    this.pauseSettingsButton.type = "button";
    this.pauseSettingsButton.classList.add("pause-quick-button");
    this.pauseSettingsButton.addEventListener("click", () => this.openSettings());
    const gunRow = element("div", "pause-gun-row");
    gunRow.append(element("span", "pause-gun-label", "SWITCH GUN (1-7)"));
    this.makeGunPills(gunRow, "pause-gun-pill");
    this.pauseOverlay.append(
      element("span", "eyebrow", "TACTICAL PAUSE"),
      element("h2", "reconnect-title pause-title", "PAUSED"),
      pauseInfoRow,
      resume,
      gunRow,
      voiceRow,
      this.pauseSettingsButton,
    );
  }

  private buildSettingsOverlay(): void {
    const panel = element("div", "settings-panel");
    const heading = element("div", "settings-heading");
    heading.append(element("span", "eyebrow", "OPERATOR CONFIG"), element("h2", "settings-title", "SETTINGS"));
    const close = this.makeIconButton("×", "Close settings", () => this.closeSettings());
    heading.append(close);
    panel.append(heading);
    // Tabbed frosted-glass settings: Controls / Crosshair / Graphics / Audio.
    const tabBar = element("div", "settings-tabs");
    const controlsSection = element("div", "settings-tab-panel");
    const crosshairSection = element("div", "settings-tab-panel hidden");
    const graphicsSection = element("div", "settings-tab-panel hidden");
    const audioSection = element("div", "settings-tab-panel hidden");
    const tabSections = [controlsSection, crosshairSection, graphicsSection, audioSection];
    const tabButtons: HTMLButtonElement[] = [];
    for (const [index, label] of ["CONTROLS", "CROSSHAIR", "GRAPHICS", "AUDIO"].entries()) {
      const tab = element("button", `settings-tab${index === 0 ? " active" : ""}`, label);
      tab.type = "button";
      tab.addEventListener("click", () => {
        this.audio.uiTab();
        tabButtons.forEach((b, i) => b.classList.toggle("active", i === index));
        tabSections.forEach((section, i) => section.classList.toggle("hidden", i !== index));
      });
      tabButtons.push(tab);
      tabBar.append(tab);
    }
    panel.append(tabBar, controlsSection, crosshairSection, graphicsSection, audioSection);
    // Live crosshair preview (top of the Crosshair tab).
    this.crosshairPreview = element("div", "crosshair-preview");
    const previewTicks = element("div", "crosshair-preview-inner");
    for (let i = 0; i < 4; i++) previewTicks.append(element("i", `crosshair-tick tick-${i}`));
    this.crosshairPreview.append(previewTicks);
    crosshairSection.append(this.crosshairPreview);

    const sliders: {
      key: "lookSensitivity" | "adsSensitivity" | "fireDragSensitivity" | "fov" | "masterVolume"
        | "crosshairSize" | "crosshairThickness" | "crosshairGap";
      label: string;
      min: number;
      max: number;
      step: number;
      suffix: string;
    }[] = [
      { key: "lookSensitivity", label: "TURN / LOOK SENSITIVITY", min: 0.2, max: 3, step: 0.1, suffix: "×" },
      { key: "adsSensitivity", label: "ADS / SCOPE MULTIPLIER", min: 0.2, max: 1.5, step: 0.05, suffix: "×" },
      { key: "fireDragSensitivity", label: "MOBILE FIRE-DRAG SENSITIVITY", min: 0.2, max: 3, step: 0.1, suffix: "×" },
      { key: "fov", label: "FIELD OF VIEW", min: 70, max: 105, step: 1, suffix: "°" },
      { key: "masterVolume", label: "MASTER VOLUME", min: 0, max: 100, step: 1, suffix: "%" },
      { key: "crosshairSize", label: "CROSSHAIR SIZE", min: 4, max: 14, step: 1, suffix: "px" },
      { key: "crosshairThickness", label: "CROSSHAIR THICKNESS", min: 1, max: 4, step: 1, suffix: "px" },
      { key: "crosshairGap", label: "CROSSHAIR GAP", min: 0, max: 10, step: 1, suffix: "px" },
    ];
    for (const slider of sliders) {
      const row = element("label", "setting-row");
      const top = element("span", "setting-label", slider.label);
      const output = element("output", "setting-value");
      this.settingsReadouts.set(slider.key, output);
      const input = element("input", "setting-slider");
      input.type = "range";
      input.min = String(slider.min);
      input.max = String(slider.max);
      input.step = String(slider.step);
      input.value = String(this.settings[slider.key]);
      input.addEventListener("input", () => {
        const value = Number(input.value);
        this.updateSettings({ [slider.key]: value });
      });
      top.append(output);
      row.append(top, input);
      if (slider.key === "masterVolume") audioSection.append(row);
      else if (slider.key.startsWith("crosshair")) crosshairSection.append(row);
      else controlsSection.append(row);
    }
    const selects = [
      {
        key: "timeOfDay" as const,
        label: "TIME OF DAY",
        options: [["day", "Day · Soft daylight"], ["sunset", "Sunset · Golden hour"], ["night", "Night · Tactical twilight"], ["auto", "Auto cycle"]],
      },
      {
        key: "crosshairColor" as const,
        label: "CROSSHAIR COLOR",
        options: [["cyan", "Cyan"], ["green", "Green"], ["white", "White"], ["red", "Red"], ["gold", "Gold"], ["magenta", "Magenta"]],
      },
      {
        key: "graphicsQuality" as const,
        label: "GRAPHICS QUALITY",
        options: [["ultra", "Ultra"], ["balanced", "Balanced"], ["performance", "Performance"]],
      },
      {
        key: "skinId" as const,
        label: "WEAPON SKIN",
        options: SKIN_IDS.map((id) => [id, SKIN_LABELS[id]] as [string, string]),
      },
    ];
    for (const selectSetting of selects) {
      const row = element("label", "setting-row setting-select-row", selectSetting.label);
      const select = element("select", "setting-select");
      select.value = String(this.settings[selectSetting.key]);
      for (const [value, label] of selectSetting.options) {
        const option = element("option", "", label);
        option.value = value;
        select.append(option);
      }
      select.value = String(this.settings[selectSetting.key]);
      if (selectSetting.key === "timeOfDay") this.timeSelect = select;
      if (selectSetting.key === "crosshairColor") this.crosshairSelect = select;
      if (selectSetting.key === "graphicsQuality") this.graphicsSelect = select;
      if (selectSetting.key === "skinId") this.skinSelect = select;
      select.addEventListener("change", () => {
        if (selectSetting.key === "timeOfDay") {
          this.updateSettings({ timeOfDay: select.value as TimeOfDay });
        } else if (selectSetting.key === "graphicsQuality") {
          this.updateSettings({ graphicsQuality: select.value as GraphicsQuality });
        } else if (selectSetting.key === "skinId") {
          this.updateSettings({ skinId: select.value as SkinId });
        } else {
          this.updateSettings({ crosshairColor: select.value as PlayerSettings["crosshairColor"] });
        }
      });
      row.append(select);
      if (selectSetting.key === "crosshairColor") crosshairSection.append(row);
      else graphicsSection.append(row);
    }
    const muteRow = element("div", "setting-toggle-row");
    muteRow.append(element("span", "setting-label", "MUTE AUDIO"));
    const mute = element("button", "setting-toggle", "SOUND ON");
    mute.type = "button";
    this.settingsMuteButton = mute;
    mute.addEventListener("click", () => this.toggleMute());
    muteRow.append(mute);
    audioSection.append(muteRow);
    // Voice speaker mute + live mic test meter (Audio tab).
    const voiceRow = element("div", "setting-toggle-row");
    voiceRow.append(element("span", "setting-label", "VOICE CHAT SPEAKER"));
    this.voiceSettingButton = element("button", "setting-toggle", "VOICE ON");
    this.voiceSettingButton.type = "button";
    this.voiceSettingButton.addEventListener("click", () => this.callbacks.toggleSpeaker());
    voiceRow.append(this.voiceSettingButton);
    audioSection.append(voiceRow);
    const micTestRow = element("div", "setting-toggle-row");
    micTestRow.append(element("span", "setting-label", "MIC TEST"));
    const micMeter = element("div", "mic-meter");
    this.micMeterFill = element("div", "mic-meter-fill");
    micMeter.append(this.micMeterFill);
    micTestRow.append(micMeter);
    audioSection.append(micTestRow);
    const aimAssistRow = element("div", "setting-toggle-row");
    aimAssistRow.append(element("span", "setting-label", "MOBILE AIM ASSIST"));
    const aimAssist = element("button", "setting-toggle aim-assist-toggle");
    aimAssist.type = "button";
    aimAssist.addEventListener("click", () => {
      this.updateSettings({ mobileAimAssist: !this.settings.mobileAimAssist });
    });
    aimAssistRow.append(aimAssist);
    controlsSection.append(aimAssistRow);
    const makeToggleRow = (
      container: HTMLElement, label: string, get: () => boolean, flip: () => void,
    ): HTMLButtonElement => {
      const row = element("div", "setting-toggle-row");
      row.append(element("span", "setting-label", label));
      const button = element("button", "setting-toggle", get() ? "ON" : "OFF");
      button.type = "button";
      button.addEventListener("click", () => {
        flip();
        button.textContent = get() ? "ON" : "OFF";
        button.setAttribute("aria-pressed", String(get()));
      });
      row.append(button);
      container.append(row);
      return button;
    };
    this.telemetryToggle = makeToggleRow(graphicsSection, "TELEMETRY PILL (FPS / FT / PING)",
      () => this.settings.telemetry, () => this.updateSettings({ telemetry: !this.settings.telemetry }));
    this.crosshairDotToggle = makeToggleRow(crosshairSection, "CROSSHAIR CENTER DOT",
      () => this.settings.crosshairDot, () => this.updateSettings({ crosshairDot: !this.settings.crosshairDot }));
    this.crosshairDynamicToggle = makeToggleRow(crosshairSection, "CROSSHAIR DYNAMIC SPREAD",
      () => this.settings.crosshairDynamic, () => this.updateSettings({ crosshairDynamic: !this.settings.crosshairDynamic }));

    const actions = element("div", "settings-actions");
    const reset = element("button", "settings-reset", "RESET DEFAULTS");
    reset.type = "button";
    let resetArmed = false;
    let resetTimer = 0;
    reset.addEventListener("click", () => {
      if (!resetArmed) {
        resetArmed = true;
        reset.textContent = "CONFIRM RESET?";
        resetTimer = window.setTimeout(() => {
          resetArmed = false;
          reset.textContent = "RESET DEFAULTS";
        }, 3_000);
        return;
      }
      window.clearTimeout(resetTimer);
      resetArmed = false;
      reset.textContent = "RESET DEFAULTS";
      this.settings = { ...DEFAULT_SETTINGS };
      this.audio.setMuted(this.settings.muted);
      this.audio.setMasterVolume(this.settings.masterVolume / 100);
      this.refreshSettingLabels();
      this.refreshWeaponPreviews();
      this.callbacks.settingsChanged({ ...this.settings });
    });
    const done = element("button", "settings-done", "DONE");
    done.type = "button";
    done.addEventListener("click", () => this.closeSettings());
    actions.append(reset, done);
    panel.append(actions);
    this.settingsOverlay.append(panel);
    this.settingsOverlay.addEventListener("click", (event) => {
      if (event.target === this.settingsOverlay) this.closeSettings();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.settingsOverlay.classList.contains("hidden")) {
        event.stopPropagation();
        this.closeSettings();
      }
    });
  }

  private makeIconButton(icon: string, label: string, action: () => void): HTMLButtonElement {
    const button = element("button", "icon-pill", icon);
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.addEventListener("click", action);
    return button;
  }

  private openSettings(): void {
    this.settingsOverlay.classList.remove("hidden");
  }

  private closeSettings(): void {
    this.settingsOverlay.classList.add("hidden");
  }

  private updateSettings(update: Partial<PlayerSettings>): void {
    this.settings = { ...this.settings, ...update };
    this.audio.setMasterVolume(this.settings.masterVolume / 100);
    this.audio.setMuted(this.settings.muted);
    this.refreshSettingLabels();
    this.callbacks.settingsChanged({ ...this.settings });
  }

  private refreshSettingLabels(): void {
    for (const [key, output] of this.settingsReadouts) {
      const value = this.settings[key];
      output.textContent = key === "lookSensitivity" || key === "adsSensitivity" || key === "fireDragSensitivity"
        ? `${Number(value).toFixed(2)}×`
        : key === "fov" ? `${value}°`
          : key === "masterVolume" ? `${value}%`
            : `${value}px`;
    }
    const sliders = this.settingsOverlay.querySelectorAll<HTMLInputElement>(".setting-slider");
    // DOM order: controls sliders, crosshair sliders, then audio master volume.
    const keys = ["lookSensitivity", "adsSensitivity", "fireDragSensitivity", "fov",
      "crosshairSize", "crosshairThickness", "crosshairGap", "masterVolume"] as const;
    sliders.forEach((slider, index) => { slider.value = String(this.settings[keys[index]!]); });
    if (this.timeSelect) this.timeSelect.value = this.settings.timeOfDay;
    if (this.crosshairSelect) this.crosshairSelect.value = this.settings.crosshairColor;
    if (this.graphicsSelect) this.graphicsSelect.value = this.settings.graphicsQuality;
    if (this.skinSelect) this.skinSelect.value = this.settings.skinId;
    if (this.telemetryToggle) this.telemetryToggle.textContent = this.settings.telemetry ? "ON" : "OFF";
    if (this.crosshairDotToggle) this.crosshairDotToggle.textContent = this.settings.crosshairDot ? "ON" : "OFF";
    if (this.crosshairDynamicToggle) this.crosshairDynamicToggle.textContent = this.settings.crosshairDynamic ? "ON" : "OFF";
    // Live crosshair customizer variables (HUD crosshair + settings preview).
    this.crosshair.style.setProperty("--ch-size", `${this.settings.crosshairSize}px`);
    this.crosshair.style.setProperty("--ch-thick", `${this.settings.crosshairThickness}px`);
    this.crosshair.style.setProperty("--spread", `${this.settings.crosshairGap}px`);
    if (this.crosshairPreview) {
      this.crosshairPreview.style.setProperty("--ch-size", `${this.settings.crosshairSize}px`);
      this.crosshairPreview.style.setProperty("--ch-thick", `${this.settings.crosshairThickness}px`);
      this.crosshairPreview.style.setProperty("--spread", `${this.settings.crosshairGap}px`);
      this.crosshairPreview.dataset.crosshair = this.settings.crosshairColor;
    }
    if (this.crosshairDotEl) this.crosshairDotEl.classList.toggle("hidden", !this.settings.crosshairDot);
    const mutedLabel = this.settings.muted ? "SOUND OFF" : "SOUND ON";
    // Stored reference: ".setting-toggle" also matches the aim-assist toggle.
    if (this.settingsMuteButton) this.settingsMuteButton.textContent = mutedLabel;
    const aimAssistToggle = this.settingsOverlay.querySelector<HTMLButtonElement>(".aim-assist-toggle");
    if (aimAssistToggle) {
      aimAssistToggle.textContent = this.settings.mobileAimAssist ? "ON" : "OFF";
      aimAssistToggle.setAttribute("aria-pressed", String(this.settings.mobileAimAssist));
    }
    this.startMuteButton.textContent = this.settings.muted ? "♫̸" : "♫";
    this.pauseSfxButton.textContent = this.settings.muted ? "SFX OFF" : "SFX ON";
    this.pauseSfxButton.classList.toggle("muted", this.settings.muted);
    this.muteButton.textContent = mutedLabel;
    if (this.touchMuteButton) this.touchMuteButton.textContent = mutedLabel;
    this.startTimeButton.textContent = `☼ ${this.settings.timeOfDay.toUpperCase()}`;
    this.startTimeButton.title = `Time of day: ${this.settings.timeOfDay}`;
    document.documentElement.dataset.crosshair = this.settings.crosshairColor;
  }

  private accuracy(player: PublicPlayer): string {
    if (player.shotsFired <= 0) return "--%";
    return `${Math.round((player.shotsHit / player.shotsFired) * 100)}%`;
  }

  private weaponLabel(player: PublicPlayer): string {
    return player.weaponSlot === "knife" ? "TAC-BLADE" : WEAPONS[player.classId].weaponName;
  }

  private renderScoreboard(players: PublicPlayer[]): void {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    this.scoreboardBody.replaceChildren();
    for (const [index, player] of sorted.entries()) {
      const row = element("tr", player.id === this.localId ? "local-score-row" : "");
      const displayName = player.team ? `${player.name} [${player.team.toUpperCase()}]` : player.name;
      const values = [String(index + 1), displayName, this.weaponLabel(player), String(player.score), String(player.kills),
        String(player.deaths), String(player.headshots), this.accuracy(player), String(player.ping)];
      for (const [column, value] of values.entries()) {
        const cell = element(column === 1 ? "th" : "td", "", value);
        if (column === 1 && (this.speakingIds.has(player.id) || player.speaking)) {
          const dot = element("span", "speaking-dot");
          dot.setAttribute("aria-label", "Speaking");
          cell.prepend(dot);
        }
        row.append(cell);
      }
      this.scoreboardBody.append(row);
    }
  }

  private renderPodium(players: PublicPlayer[], timeLeft: number): void {
    const second = Math.ceil(timeLeft / 1_000);
    if (second !== this.lastPodiumSecond) {
      this.lastPodiumSecond = second;
      this.podiumList.replaceChildren();
      const sorted = [...players].sort((a, b) => b.score - a.score || b.kills - a.kills);
      const mvp = sorted[0];
      for (const [index, player] of sorted.slice(0, 3).entries()) {
        const card = element("div", `podium-card podium-${index + 1}`);
        card.append(
          element("span", "podium-rank", `0${index + 1}`),
          element("strong", "podium-player", index === 0 ? `★ MVP · ${player.name}` : player.name),
          element("span", "podium-score", `${player.score} PTS · ${player.kills} KILLS · ${this.accuracy(player)} ACC`),
        );
        this.podiumList.append(card);
      }
      // Match meta: winning team (TDM), mode, and the local player's line.
      const local = players.find((p) => p.id === this.localId);
      const teamLine = this.podiumMode === "TDM" && this.podiumWinnerTeam
        ? `${this.podiumWinnerTeam.toUpperCase()} TEAM WINS · `
        : this.podiumMode === "TDM" ? "TEAM DRAW · " : "";
      const winner = this.podiumWinnerId ? players.find((p) => p.id === this.podiumWinnerId) : undefined;
      this.podiumMeta.textContent = mvp
        ? `${teamLine}${MODE_LABELS[this.podiumMode].toUpperCase()} · MVP ${mvp.name}`
          + (winner && this.podiumMode !== "TDM" ? ` · Winner ${winner.name}` : "")
          + (local ? ` · You: ${local.score} PTS · ${local.kills}K/${local.deaths}D · ${this.accuracy(local)} ACC` : "")
        : "";
      // Next-map vote cards with live counts.
      this.voteHost.replaceChildren();
      this.voteHost.append(element("span", "vote-title", "VOTE NEXT MAP"));
      const voteRow = element("div", "vote-row");
      const maxVotes = Math.max(1, ...this.podiumMaps.map((id) => this.mapVotes[id] ?? 0));
      for (const mapId of this.podiumMaps) {
        const count = this.mapVotes[mapId] ?? 0;
        const button = element("button", "vote-card", `${MAPS[mapId].name} · Vote: ${count}`);
        button.type = "button";
        const bar = element("span", "vote-bar-fill");
        bar.style.width = `${(count / maxVotes) * 100}%`;
        button.append(bar);
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          this.audio.uiSelect();
          this.callbacks.voteMap(mapId);
        });
        voteRow.append(button);
      }
      this.voteHost.append(voteRow);
      this.podiumBody.replaceChildren();
      sorted.forEach((player, index) => {
        const row = element("tr", player.id === this.localId ? "local-score-row" : "");
        const values = [String(index + 1), player.name, this.weaponLabel(player), String(player.score), String(player.kills),
          String(player.deaths), String(player.headshots), this.accuracy(player)];
        for (const [column, value] of values.entries()) {
          row.append(element(column === 1 ? "th" : "td", "", value));
        }
        this.podiumBody.append(row);
      });
    }
    const countdown = this.podiumOverlay.querySelector(".podium-countdown");
    if (countdown) countdown.textContent = `NEXT ROUND IN ${Math.ceil(timeLeft / 1_000)}`;
    this.podiumCountdownBar.style.width = `${Math.max(0, Math.min(100, (timeLeft / 12_000) * 100))}%`;
  }

  private updateClassSelection(): void {
    for (const [classId, card] of this.classCards) {
      card.classList.toggle("selected", classId === this.selectedClass);
    }
    for (const pill of this.pauseOverlay.querySelectorAll<HTMLElement>(".pause-gun-pill, .death-gun-pill")) {
      pill.classList.toggle("selected", pill.dataset.classId === this.selectedClass);
    }
  }

  private buildTouchControls(): void {
      const root = element("div", "mobile-controls hidden");
      const lookZone = element("div", "touch-look-zone");
      lookZone.dataset.touchAction = "look";
      const utility = element("div", "mobile-utilities");
      const utilityButton = (
        label: string, className: string, action: () => void, bindClick = true,
      ): HTMLButtonElement => {
        const button = element("button", `mobile-utility ${className}`, label);
        button.type = "button";
        if (bindClick) button.addEventListener("click", action);
        return button;
      };
      // Single-handler rule for mute toggles on touch: pointerup ONLY
      // (with preventDefault to suppress the synthetic click). Binding both
      // touchend/click or pointerup+click toggles twice per tap.
      const bindSingleTouchToggle = (button: HTMLButtonElement, action: () => void): void => {
        button.addEventListener("pointerup", (event) => {
          event.preventDefault();
          event.stopPropagation();
          action();
        });
        button.addEventListener("pointerdown", (event) => event.stopPropagation());
        button.addEventListener("touchstart", (event) => event.stopPropagation(), { passive: true });
        button.addEventListener("touchmove", (event) => event.stopPropagation(), { passive: true });
        button.addEventListener("touchend", (event) => event.stopPropagation(), { passive: true });
        button.addEventListener("touchcancel", (event) => event.stopPropagation(), { passive: true });
      };
      const scores = utilityButton("SCORES", "touch-scores", () => this.showScoreboard(!this.scoreboardHeld));
      const menu = utilityButton("MENU", "touch-menu", () => {
        this.setPaused(!this.paused);
        this.callbacks.pause(this.paused);
      });
      const mute = utilityButton("SOUND ON", "touch-mute", () => this.toggleMute(), false);
      bindSingleTouchToggle(mute, () => this.toggleMute());
      const mic = utilityButton("MIC OFF", "touch-mic", () => this.callbacks.toggleMic(), false);
      mic.setAttribute("aria-label", "Toggle microphone");
      mic.title = "Toggle microphone";
      bindSingleTouchToggle(mic, () => this.callbacks.toggleMic());
      const grenade = utilityButton("💣 1", "touch-grenade", () => this.callbacks.throwGrenade());
      grenade.setAttribute("aria-label", "Throw frag grenade");
      this.touchMuteButton = mute;
      this.touchMicButton = mic;
      this.touchGrenadeButton = grenade;
      utility.append(mic, grenade, scores, menu, mute);
      const joystick = element("div", "touch-joystick");
      joystick.dataset.touchAction = "joystick";
      joystick.setAttribute("aria-label", "Movement joystick");
      const knob = element("span", "touch-joystick-knob");
      joystick.append(knob);

      const makeActionButton = (label: string, action: string, className: string): HTMLButtonElement => {
        const button = element("button", `touch-action-button ${className}`, label);
        button.type = "button";
        button.dataset.touchAction = action;
        button.setAttribute("aria-label", label);
        return button;
      };
      const swap = makeActionButton("GUN", "swap", "touch-swap");
      const fire = makeActionButton("FIRE", "fire", "touch-fire");
      const jump = makeActionButton("JUMP", "jump", "touch-jump");
      this.touchSwapButton = swap;
      root.append(lookZone, utility, joystick, swap, fire, jump);
      this.touchRoot = root;
      this.touchElements = { root, joystick, knob, lookZone, fire, swap };

      const rotate = element("div", "rotate-overlay");
      rotate.append(
        element("span", "rotate-icon", "↻"),
        element("strong", "", "ROTATE YOUR DEVICE"),
        element("span", "", "Turn to landscape to play."),
      );
      this.rotateOverlay = rotate;
    }

  private updateOrientation = (): void => {
    if (!this.touchMode || !this.rotateOverlay) return;
    this.rotateOverlay.classList.toggle("hidden", window.innerWidth >= window.innerHeight);
  };

  private toggleMute(): void {
    // Create/resume the SFX AudioContext synchronously in the tap gesture,
    // then flip the single muted flag that drives every SFX button label.
    this.audio.unlock();
    this.settings = { ...this.settings, muted: !this.settings.muted };
    this.audio.setMuted(this.settings.muted);
    this.refreshSettingLabels();
    this.callbacks.settingsChanged({ ...this.settings });
  }

  private createPrivateRoom(): void {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(5));
    const code = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
    this.roomCodeInput.value = code;
    this.roomFeedback.classList.remove("room-feedback-error");
    this.roomFeedback.textContent = `Private room ${code} is ready. Press CLICK TO PLAY to join.`;
    this.setRoomUrl(code);
    void this.copyInvite(code);
    this.createRoomButton.textContent = "COPIED ✓";
    this.createRoomButton.classList.add("copied");
    window.setTimeout(() => {
      this.createRoomButton.textContent = "CREATE & COPY LINK";
      this.createRoomButton.classList.remove("copied");
    }, 1_800);
  }

  private setActiveRoom(roomCode: string | null): void {
    this.activeRoomCode = roomCode;
    this.roomBadge.classList.toggle("hidden", !roomCode);
    if (roomCode) {
      this.roomBadge.textContent = `ROOM ${roomCode} · COPY INVITE`;
      this.setRoomUrl(roomCode);
    } else {
      this.setRoomUrl(null);
    }
  }

  private setRoomUrl(roomCode: string | null): void {
    const url = new URL(location.href);
    if (roomCode) url.searchParams.set("room", roomCode);
    else url.searchParams.delete("room");
    history.replaceState(history.state, "", url);
  }

  private async copyInvite(roomCode: string): Promise<void> {
    const url = new URL(location.href);
    url.searchParams.set("room", roomCode);
    try {
      await navigator.clipboard.writeText(url.toString());
      this.roomFeedback.textContent = `Invite link copied for ${roomCode}.`;
      this.roomFeedback.classList.remove("room-feedback-error");
    } catch (error) {
      console.warn("Invite link could not be copied automatically.", error);
      this.roomFeedback.textContent = `Copy blocked. Share this URL: ${url.toString()}`;
      this.roomFeedback.classList.add("room-feedback-error");
    }
  }
}
