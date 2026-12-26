import { CLASS_ORDER } from "../shared/weapons";
import { isValidRoomCode, type ClassId, type KillEvent, type MatchPhase, type PublicPlayer, type Vec3 } from "../shared/types";
import { WEAPONS } from "../shared/weapons";
import type { ConnectionStatus } from "./network";
import type { GameAudio } from "./audio";
import { isTouchDevice, type TouchControlElements } from "./input";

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
  private readonly nameInput = element("input", "name-input");
  private readonly roomCodeInput = element("input", "room-code-input");
  private readonly roomFeedback = element("p", "room-feedback");
  private readonly createRoomButton = element("button", "create-room-button", "CREATE PRIVATE ROOM");
  private readonly roomBadge = element("button", "room-badge hidden");
  private readonly privateWaitingBanner = element("div", "private-waiting-banner hidden");
  private readonly privateWaitingMessage = element("span", "private-waiting-message");
  private readonly copyInviteButton = element("button", "copy-invite-button", "COPY INVITE LINK");
  private readonly developerCredit = element("span", "developer-credit");
  private readonly damageVignette = element("div", "damage-vignette");
  private readonly damageArc = element("div", "damage-arc");
  private readonly playButton = element("button", "play-button", "PLAY");
  private readonly timer = element("span", "match-timer", "4:00");
  private readonly leader = element("span", "leader-pill", "NO LEADER");
  private readonly killFeed = element("div", "kill-feed");
  private readonly fpsPing = element("span", "fps-ping", "FPS -- · PING --");
  private readonly healthValue = element("strong", "health-value", "100");
  private readonly healthFill = element("span", "health-fill");
  private readonly classLabel = element("span", "class-label", "TRIGGERMAN");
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
  private readonly deathTitle = element("strong", "death-title", "ELIMINATED");
  private readonly deathKiller = element("p", "death-killer");
  private readonly deathProgress = element("span", "death-progress-fill");
  private readonly queuedClass = element("span", "queued-class");
  private readonly deathQueuedClass = element("span", "queued-class");
  private readonly muteButton = element("button", "mute-button", "SOUND ON");
  private readonly classCards = new Map<ClassId, HTMLButtonElement>();
  private readonly touchMode: boolean;
  private touchRoot: HTMLDivElement | null = null;
  private touchElements: TouchControlElements | null = null;
  private touchAdsButton: HTMLButtonElement | null = null;
  private touchMuteButton: HTMLButtonElement | null = null;
  private rotateOverlay: HTMLDivElement | null = null;
  private selectedClass: ClassId = "triggerman";
  private localId: string | null = null;
  private lastKillAt = 0;
  private readonly feedEntries: HTMLElement[] = [];
  private connectedOnce = false;
  private scoreboardHeld = false;
  private currentPhase: MatchPhase = "PLAYING";
  private lastPodiumSecond = -1;
  private lastScoreboardRenderAt = 0;
  private activeRoomCode: string | null = null;
  private currentPlayers: PublicPlayer[] = [];
  private paused = false;
  private touchControlsActive = false;

  constructor(
    root: HTMLElement,
    private readonly audio: GameAudio,
    private readonly callbacks: {
      play: (name: string, classId: ClassId, roomCode: string | null) => void;
      reconnect: () => void;
      resume: () => void;
      classSelect: (index: number) => void;
      pause: (paused: boolean) => void;
    },
  ) {
    this.touchMode = isTouchDevice();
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
    root.append(
      this.startOverlay, this.gameHud, this.scoreboard, this.deathOverlay,
      this.podiumOverlay, this.reconnectOverlay, this.pauseOverlay,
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
    this.reconnectOverlay.classList.add("hidden");
  }

  setConnectionStatus(status: ConnectionStatus): void {
    if (status === "connected") {
      this.statusMessage.textContent = "Connected. Joining match…";
      return;
    }
    if (status === "connecting") {
      this.statusMessage.textContent = "Connecting to arena…";
      if (this.connectedOnce) this.reconnectOverlay.classList.remove("hidden");
      return;
    }
    this.statusMessage.textContent = status === "error"
      ? "Connection interrupted. Retrying…"
      : "Connection lost. Retrying automatically…";
    if (this.connectedOnce) this.reconnectOverlay.classList.remove("hidden");
  }

  showServerError(message: string): void {
    this.roomFeedback.textContent = message;
    this.roomFeedback.classList.add("room-feedback-error");
    this.statusMessage.textContent = message;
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

  queueClass(index: number): void {
    const classId = CLASS_ORDER[index];
    if (!classId) return;
    this.selectedClass = classId;
    this.updateClassSelection();
    this.queuedClass.textContent = `${WEAPONS[classId].className} QUEUED FOR NEXT LIFE`;
    this.queuedClass.classList.remove("hidden");
  }

  addKill(event: KillEvent, localName: string): void {
    const row = element("div", `feed-entry${event.killer === localName ? " feed-local" : ""}`);
    const killer = element("span", "feed-killer", event.killer);
    const weapon = element("span", "feed-weapon", ` ${event.weapon} `);
    const victim = element("span", "feed-victim", event.victim);
    row.append(killer, weapon, victim);
    if (event.headshot) row.append(element("span", "feed-headshot", " HS"));
    this.killFeed.prepend(row);
    this.feedEntries.unshift(row);
    while (this.feedEntries.length > 4) this.feedEntries.pop()?.remove();
    if (event.killer === localName) {
      const toast = element("div", "kill-confirmation");
      toast.append(element("strong", "kill-score", `+${event.headshot ? 150 : 100}${event.headshot ? " HEADSHOT" : ""}`));
      if (event.airOrSlide) toast.append(element("span", "kill-bonus", "+25 AIR / SLIDE"));
      this.gameHud.append(toast);
      window.setTimeout(() => toast.remove(), 1_450);
      const label = event.multiKill >= 4 ? "RAMPAGE" : event.multiKill === 3 ? "TRIPLE KILL"
        : event.multiKill === 2 ? "DOUBLE KILL" : "";
      if (label) {
        const banner = element("div", "multi-kill-banner", label);
        this.gameHud.append(banner);
        window.setTimeout(() => banner.remove(), 1_100);
      }
    }
  }

  showHit(headshot: boolean): void {
    this.lastKillAt = performance.now();
    this.hitmarker.classList.toggle("headshot", headshot);
    this.hitmarker.classList.add("visible");
    window.setTimeout(() => this.hitmarker.classList.remove("visible"), 140);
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
    this.touchControlsActive = this.touchMode && this.connectedOnce && phase === "PLAYING"
      && Boolean(local?.alive) && !this.paused;
    this.touchRoot?.classList.toggle("hidden", !this.touchControlsActive);
    this.fpsPing.textContent = `FPS ${Math.round(fps)} · PING ${local?.ping ?? "--"} MS`;
    if (!local) return this.touchControlsActive;
    this.healthValue.textContent = String(Math.ceil(local.health));
    this.healthFill.style.width = `${Math.max(0, local.health / local.maxHealth) * 100}%`;
    this.classLabel.textContent = WEAPONS[local.classId].className;
    this.ammoValue.textContent = local.reloading ? "RELOAD" : String(local.ammo);
    this.ammoMax.textContent = local.reloading ? "" : `/ ${WEAPONS[local.classId].magazine}`;
    this.reloadFill.style.width = `${local.reloadProgress * 100}%`;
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
        ? `Taken out by ${local.lastKiller} · ${local.lastWeapon}`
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
    const scoped = local.classId === "hunter" && ads;
    this.gameHud.classList.toggle("sniper-ads", scoped);
    this.scopeOverlay.classList.toggle("hidden", !scoped);
    const speed = Math.hypot(local.velocity.x, local.velocity.z);
    this.crosshair.style.setProperty("--spread", `${5 + Math.min(speed * 0.6, 10)}px`);
    if (performance.now() - this.lastKillAt > 200) this.hitmarker.classList.remove("visible");
    return this.touchControlsActive;
  }

  private buildStartOverlay(): void {
    const shell = element("div", "start-card");
    shell.append(
      element("span", "eyebrow", "INSTANT-PLAY ARENA"),
      element("h1", "game-title", "BLOCKSTRIKE"),
      element("p", "game-subtitle", "MOVE FAST. HOLD MID. OWN THE ROUND."),
    );
    const nameLabel = element("label", "field-label", "CALLSIGN");
    this.nameInput.type = "text";
    this.nameInput.maxLength = 16;
    this.nameInput.autocomplete = "off";
    this.nameInput.placeholder = "Guest_0000";
    this.nameInput.value = `Guest_${Math.floor(1_000 + Math.random() * 9_000)}`;
    nameLabel.append(this.nameInput);
    shell.append(nameLabel);
    const roomLabel = element("label", "field-label", "PRIVATE ROOM CODE · OPTIONAL");
    this.roomCodeInput.type = "text";
    this.roomCodeInput.maxLength = 6;
    this.roomCodeInput.autocomplete = "off";
    this.roomCodeInput.spellcheck = false;
    this.roomCodeInput.placeholder = "ENTER 4–6 LETTERS OR NUMBERS";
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
    const roomControls = element("div", "room-controls");
    this.createRoomButton.type = "button";
    this.createRoomButton.addEventListener("click", () => this.createPrivateRoom());
    roomControls.append(this.createRoomButton);
    const inviteCode = new URL(location.href).searchParams.get("room");
    if (inviteCode !== null) {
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
    shell.append(roomLabel, roomControls);
    shell.append(element("span", "field-label", "CHOOSE YOUR CLASS"));
    const cards = element("div", "class-cards");
    for (const classId of CLASS_ORDER) {
      const weapon = WEAPONS[classId];
      const card = element("button", "class-card");
      card.type = "button";
      card.dataset.classId = classId;
      card.append(
        element("span", "class-index", String(CLASS_ORDER.indexOf(classId) + 1).padStart(2, "0")),
        element("strong", "class-name", weapon.className),
        element("span", "class-weapon", weapon.weaponName),
        element("span", "class-stats", `${weapon.maxHealth} HP  ·  ${weapon.speed.toFixed(2)}×  ·  ${weapon.magazine} AMMO`),
      );
      card.addEventListener("click", () => {
        this.selectedClass = classId;
        this.updateClassSelection();
      });
      this.classCards.set(classId, card);
      cards.append(card);
    }
    this.updateClassSelection();
    shell.append(cards);
    this.playButton.type = "button";
    this.playButton.addEventListener("click", () => {
      const name = this.nameInput.value.replace(/[^a-zA-Z0-9 _-]/g, "").trim().slice(0, 16);
      const rawRoomCode = this.roomCodeInput.value;
      if (rawRoomCode && !isValidRoomCode(rawRoomCode)) {
        this.roomFeedback.textContent = "Room codes must be 4–6 uppercase letters or numbers.";
        this.roomFeedback.classList.add("room-feedback-error");
        return;
      }
      this.callbacks.play(name, this.selectedClass, rawRoomCode || null);
    });
    const keys = element("p", "key-legend", "WASD MOVE  ·  SPACE JUMP  ·  SHIFT / C SLIDE  ·  RMB AIM  ·  R RELOAD  ·  TAB SCOREBOARD");
    shell.append(this.playButton, keys);
    this.startOverlay.append(shell);
  }

  private buildGameHud(): void {
    this.gameHud.classList.add("hidden");
    const top = element("div", "hud-top");
    const match = element("div", "match-pill");
    match.append(element("span", "eyebrow", "FREE FOR ALL"), this.timer, this.leader);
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
    right.append(this.roomBadge, this.killFeed, this.fpsPing, this.muteButton);
    top.append(match, right);
    const crosshairShell = element("div", "crosshair-shell");
    for (let index = 0; index < 4; index++) crosshairShell.append(element("i", `crosshair-tick tick-${index}`));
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
    const hint = element("span", "ammo-hint", "R TO RELOAD");
    const bottomRight = element("div", "hud-bottom-right");
    bottomRight.append(ammo, hint);
    const hitmarker = element("div", "hitmarker-cross");
    hitmarker.append(element("i"), element("i"), element("i"), element("i"));
    this.hitmarker.append(hitmarker);
    const scopeCrosshair = element("span", "scope-reticle");
    this.scopeOverlay.append(scopeCrosshair);
    this.gameHud.append(top, this.privateWaitingBanner, this.crosshair, this.hitmarker, this.damageArc, this.damageVignette,
      bottomLeft, bottomRight, this.scopeOverlay);
  }

  private buildScoreboard(): void {
    const title = element("div", "scoreboard-title");
    title.append(element("strong", "", "ARENA SCOREBOARD"), element("span", "", "HOLD TAB"));
    const table = element("table", "score-table");
    const head = element("thead");
    const headerRow = element("tr");
    for (const label of ["#", "PLAYER", "SCORE", "K", "D", "HS", "PING"]) {
      headerRow.append(element("th", "", label));
    }
    head.append(headerRow);
    table.append(head, this.scoreboardBody);
    this.scoreboard.append(title, table);
  }

  private buildDeathOverlay(): void {
    const progress = element("div", "death-progress");
    progress.append(this.deathProgress);
    this.deathOverlay.append(
      this.deathTitle,
      this.deathKiller,
      progress,
      this.deathQueuedClass,
    );
  }

  private buildPodium(): void {
    const table = element("table", "score-table podium-score-table");
    const head = element("thead");
    const row = element("tr");
    for (const label of ["#", "PLAYER", "SCORE", "K", "D", "HS"]) row.append(element("th", "", label));
    head.append(row);
    table.append(head, this.podiumBody);
    this.podiumScoreboard.append(table);
    this.podiumOverlay.append(
      element("span", "eyebrow", "ROUND COMPLETE"),
      element("h2", "podium-title", "TOP OPERATORS"),
      this.podiumList,
      this.podiumScoreboard,
      element("p", "podium-countdown", "NEXT ROUND IN 10"),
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
    const resume = element("button", "reconnect-button", "RESUME");
    resume.type = "button";
    resume.addEventListener("click", this.callbacks.resume);
    this.pauseOverlay.append(
      element("span", "eyebrow", "PAUSED"),
      element("h2", "reconnect-title", "BACK IN THE ARENA?"),
      resume,
    );
  }

  private renderScoreboard(players: PublicPlayer[]): void {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    this.scoreboardBody.replaceChildren();
    for (const [index, player] of sorted.entries()) {
      const row = element("tr", player.id === this.localId ? "local-score-row" : "");
      const values = [String(index + 1), player.name, String(player.score), String(player.kills),
        String(player.deaths), String(player.headshots), String(player.ping)];
      for (const [column, value] of values.entries()) {
        row.append(element(column === 1 ? "th" : "td", "", value));
      }
      this.scoreboardBody.append(row);
    }
  }

  private renderPodium(players: PublicPlayer[], timeLeft: number): void {
    const second = Math.ceil(timeLeft / 1_000);
    if (second !== this.lastPodiumSecond) {
      this.lastPodiumSecond = second;
      this.podiumList.replaceChildren();
      const sorted = [...players].sort((a, b) => b.score - a.score);
      for (const [index, player] of sorted.slice(0, 3).entries()) {
        const card = element("div", `podium-card podium-${index + 1}`);
        card.append(
          element("span", "podium-rank", `0${index + 1}`),
          element("strong", "podium-player", player.name),
          element("span", "podium-score", `${player.score} PTS · ${player.kills} KILLS`),
        );
        this.podiumList.append(card);
      }
      this.podiumBody.replaceChildren();
      sorted.forEach((player, index) => {
        const row = element("tr", player.id === this.localId ? "local-score-row" : "");
        const values = [String(index + 1), player.name, String(player.score), String(player.kills),
          String(player.deaths), String(player.headshots)];
        for (const [column, value] of values.entries()) {
          row.append(element(column === 1 ? "th" : "td", "", value));
        }
        this.podiumBody.append(row);
      });
    }
    const countdown = this.podiumOverlay.querySelector(".podium-countdown");
    if (countdown) countdown.textContent = `NEXT ROUND IN ${Math.ceil(timeLeft / 1_000)}`;
  }

  private updateClassSelection(): void {
    for (const [classId, card] of this.classCards) {
      card.classList.toggle("selected", classId === this.selectedClass);
    }
  }

  private buildTouchControls(): void {
      const root = element("div", "mobile-controls hidden");
      const lookZone = element("div", "touch-look-zone");
      lookZone.dataset.touchAction = "look";
      const utility = element("div", "mobile-utilities");
      const utilityButton = (label: string, className: string, action: () => void): HTMLButtonElement => {
        const button = element("button", `mobile-utility ${className}`, label);
        button.type = "button";
        button.addEventListener("click", action);
        return button;
      };
      const scores = utilityButton("SCORES", "touch-scores", () => this.showScoreboard(!this.scoreboardHeld));
      const menu = utilityButton("MENU", "touch-menu", () => {
        this.setPaused(!this.paused);
        this.callbacks.pause(this.paused);
      });
      const mute = utilityButton("SOUND ON", "touch-mute", () => this.toggleMute());
      this.touchMuteButton = mute;
      utility.append(scores, menu, mute);
      const classPills = element("div", "mobile-class-pills");
      CLASS_ORDER.forEach((classId, index) => {
        const pill = element("button", "mobile-class-pill", String(index + 1));
        pill.type = "button";
        pill.title = `${index + 1}: ${WEAPONS[classId].className}`;
        pill.addEventListener("click", () => this.callbacks.classSelect(index));
        classPills.append(pill);
      });
      utility.append(classPills);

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
      const fire = makeActionButton("FIRE", "fire", "touch-fire");
      const jump = makeActionButton("JUMP", "jump", "touch-jump");
      const slide = makeActionButton("SLIDE", "slide", "touch-slide");
      const ads = makeActionButton("ADS", "ads", "touch-ads");
      const reload = makeActionButton("RELOAD", "reload", "touch-reload");
      this.touchAdsButton = ads;
      root.append(lookZone, utility, joystick, fire, jump, slide, ads, reload);
      this.touchRoot = root;
      this.touchElements = { root, joystick, knob, lookZone, fire };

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
    const muted = this.audio.toggleMute();
    const label = muted ? "SOUND OFF" : "SOUND ON";
    this.muteButton.textContent = label;
    if (this.touchMuteButton) this.touchMuteButton.textContent = label;
  }

  setAdsActive(active: boolean): void {
    this.touchAdsButton?.classList.toggle("active", active);
  }

  private createPrivateRoom(): void {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(5));
    const code = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
    this.roomCodeInput.value = code;
    this.roomFeedback.classList.remove("room-feedback-error");
    this.roomFeedback.textContent = `Private room ${code} is ready. Press PLAY to join.`;
    this.setRoomUrl(code);
    void this.copyInvite(code);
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
