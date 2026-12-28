import type { ClassId } from "../shared/types";

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly panBuses = new Map<number, StereoPannerNode>();
  private muted = false;
  private masterVolume = 0.75;
  private shotPan = 0;
  private unavailable = false;

  get isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    this.ensureContext();
    if (this.context?.state === "suspended") {
      void this.context.resume().catch((error: unknown) => {
        console.warn("Audio could not be enabled by this browser.", error);
      });
    }
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.75;
    this.updateMasterGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateMasterGain();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private lastHoverAt = 0;

  /** Soft high-tech hover tick (throttled, only after a user gesture unlock). */
  uiHover(): void {
    if (!this.context || this.muted) return;
    const now = performance.now();
    if (now - this.lastHoverAt < 70) return;
    this.lastHoverAt = now;
    this.tone(2_400, 0.025, "sine", 0.018, 2_100);
  }

  /** Crisp mechanical latch for weapon/skin/tab selection. */
  uiSelect(): void {
    if (!this.context || this.muted) return;
    this.noise(0.03, 0.07, 0, 3_800);
    this.tone(320, 0.05, "square", 0.045, 180);
    this.tone(980, 0.04, "sine", 0.03, 760, 0.012);
  }

  /** Subtle glass whoosh for tab / segment switches. */
  uiTab(): void {
    if (!this.context || this.muted) return;
    this.noise(0.09, 0.05, 0, 1_400);
    this.tone(520, 0.08, "sine", 0.025, 880);
  }

  /** Punchy launch thump + rising sweep for PLAY / CLICK TO RESUME. */
  uiLaunch(): void {
    this.ensureContext();
    this.tone(82, 0.32, "sine", 0.3, 40);
    this.noise(0.14, 0.12, 0, 900);
    this.tone(180, 0.3, "triangle", 0.1, 720);
  }

  shot(classId: ClassId, distance = 0, remote = false, pan = 0): void {
    this.ensureContext();
    const attenuation = remote ? Math.max(0.035, 1 - distance / 58) ** 1.65 : 1;
    this.shotPan = remote ? Math.min(1, Math.max(-1, pan)) : 0;
    if (classId === "vanguard") {
      this.tone(118, 0.16, "triangle", 0.19 * attenuation, 49);
      this.noise(0.075, 0.18 * attenuation, 0, 2_600);
      this.tone(1_780, 0.035, "sine", 0.045 * attenuation, 920, 0.012);
      this.tone(72, 0.12, "sine", 0.07 * attenuation, 42, 0.055);
    } else if (classId === "phantom") {
      this.tone(76, 0.34, "sine", 0.28 * attenuation, 35);
      this.noise(0.085, 0.22 * attenuation, 0, 5_200);
      this.noise(0.045, 0.12 * attenuation, 0.018, 10_500);
      this.tone(1_240, 0.045, "square", 0.065 * attenuation, 710, 0.36);
      this.tone(780, 0.055, "triangle", 0.07 * attenuation, 490, 0.43);
    } else if (classId === "breacher") {
      // Shotgun: deep boom + pump rack.
      this.tone(64, 0.42, "sine", 0.34 * attenuation, 28);
      this.noise(0.16, 0.26 * attenuation, 0, 1_900);
      this.noise(0.05, 0.08 * attenuation, 0.16, 3_400);
      this.tone(210, 0.05, "square", 0.05 * attenuation, 120, 0.17);
    } else if (classId === "marshal") {
      // Heavy revolver: sharp crack + metallic ring.
      this.tone(140, 0.22, "triangle", 0.24 * attenuation, 55);
      this.noise(0.09, 0.2 * attenuation, 0, 3_600);
      this.tone(2_900, 0.18, "sine", 0.045 * attenuation, 2_400, 0.01);
    } else if (classId === "bastion") {
      // LMG: heavy sustained thump.
      this.tone(96, 0.15, "triangle", 0.2 * attenuation, 44);
      this.noise(0.06, 0.16 * attenuation, 0, 2_200);
      this.tone(150, 0.08, "sine", 0.09 * attenuation, 70, 0.005);
    } else if (classId === "longshot") {
      // DMR: crisp mid crack.
      this.tone(104, 0.2, "triangle", 0.21 * attenuation, 42);
      this.noise(0.07, 0.17 * attenuation, 0, 4_800);
      this.tone(1_560, 0.05, "sine", 0.04 * attenuation, 800, 0.01);
    } else {
      this.tone(205, 0.065, "triangle", 0.13 * attenuation, 102);
      this.noise(0.035, 0.09 * attenuation, 0, 4_800);
      this.tone(2_250, 0.022, "square", 0.035 * attenuation, 1_100, 0.008);
    }
    this.shotPan = 0;
  }

  pump(): void {
    this.ensureContext();
    this.noise(0.04, 0.07, 0, 3_200);
    this.tone(240, 0.04, "square", 0.05, 150, 0.05);
  }

  reload(durationMs = 1_500): void {
    this.ensureContext();
    const duration = Math.min(2.5, Math.max(0.45, durationMs / 1_000));
    this.tone(520, 0.045, "square", 0.055, 260);
    this.tone(210, 0.09, "triangle", 0.075, 105, duration * 0.43);
    this.tone(760, 0.055, "square", 0.05, 430, Math.max(0.2, duration - 0.28));
    this.noise(0.035, 0.035, Math.max(0.2, duration - 0.19), 5_200);
  }

  hit(headshot = false): void {
    this.ensureContext();
    if (headshot) {
      this.noise(0.04, 0.07, 0, 7_000);
      this.tone(1_280, 0.13, "sine", 0.13, 1_720);
      this.tone(1_960, 0.1, "triangle", 0.06, 1_350, 0.035);
    } else {
      this.tone(1_060, 0.045, "square", 0.075, 720);
      this.tone(650, 0.055, "triangle", 0.06, 430, 0.014);
    }
  }

  knifeSlash(distance = 0, remote = false, pan = 0): void {
    this.ensureContext();
    const attenuation = remote ? Math.max(0.035, 1 - distance / 34) ** 1.7 : 1;
    this.shotPan = remote ? Math.min(1, Math.max(-1, pan)) : 0;
    this.noise(0.19, 0.12 * attenuation, 0, 3_400);
    this.tone(510, 0.13, "sawtooth", 0.055 * attenuation, 170, 0.015);
    this.shotPan = 0;
  }

  knifeImpact(distance = 0, remote = false, pan = 0): void {
    this.ensureContext();
    const attenuation = remote ? Math.max(0.035, 1 - distance / 36) ** 1.6 : 1;
    this.shotPan = remote ? Math.min(1, Math.max(-1, pan)) : 0;
    this.tone(1_360, 0.11, "square", 0.075 * attenuation, 620);
    this.tone(190, 0.12, "triangle", 0.12 * attenuation, 75, 0.012);
    this.shotPan = 0;
  }

  damage(): void {
    this.ensureContext();
    this.tone(95, 0.2, "triangle", 0.18, 48);
    this.noise(0.12, 0.12, 0, 1_800);
  }

  killConfirm(headshot: boolean, multiKill = 1): void {
    this.ensureContext();
    this.tone(headshot ? 820 : 610, 0.12, "triangle", 0.12, headshot ? 1_250 : 920);
    this.tone(headshot ? 1_320 : 980, 0.16, "sine", 0.08, headshot ? 1_750 : 1_330, 0.07);
    if (multiKill >= 2) {
      this.tone(740, 0.13, "sine", 0.055, 1_040, 0.19);
      this.tone(1_040, 0.16, "sine", 0.045, 1_380, 0.31);
    }
  }

  jump(): void {
    this.ensureContext();
    this.tone(185, 0.09, "triangle", 0.055, 330);
    this.noise(0.035, 0.025, 0, 1_200);
  }

  slide(speed = 8): void {
    this.ensureContext();
    this.noise(0.2, Math.min(0.1, 0.035 + speed * 0.004), 0, 1_700);
    this.tone(145, 0.18, "sine", 0.035, 70);
  }

  land(fallSpeed: number): void {
    this.ensureContext();
    const strength = Math.min(0.15, 0.025 + Math.max(0, fallSpeed) * 0.008);
    this.tone(105, 0.12, "triangle", strength, 48);
    this.noise(0.06, strength * 0.55, 0, 850);
  }

  death(): void {
    this.ensureContext();
    this.tone(330, 0.36, "sine", 0.09, 95);
  }

  matchStart(): void {
    this.ensureContext();
    this.tone(440, 0.14, "triangle", 0.085, 660);
    this.tone(660, 0.17, "triangle", 0.085, 880, 0.13);
  }

  matchEnd(): void {
    this.ensureContext();
    this.tone(660, 0.2, "triangle", 0.08, 440);
    this.tone(440, 0.25, "triangle", 0.08, 330, 0.2);
  }

  footstep(sliding = false): void {
    this.ensureContext();
    const pitch = 78 + Math.random() * 34;
    this.tone(sliding ? pitch * 1.25 : pitch, sliding ? 0.09 : 0.055, "triangle", 0.04, pitch * 0.58);
    if (!sliding) this.noise(0.025, 0.022, 0, 1_000 + Math.random() * 700);
  }

  jumpPad(): void {
    this.ensureContext();
    this.tone(170, 0.34, "sawtooth", 0.09, 680);
    this.tone(340, 0.28, "triangle", 0.08, 1_020, 0.03);
    this.noise(0.32, 0.075, 0, 4_200);
  }

  grenadeThrow(): void {
    this.ensureContext();
    this.tone(640, 0.055, "triangle", 0.07, 1_120);
    this.noise(0.11, 0.06, 0.02, 2_800);
    this.tone(240, 0.08, "sine", 0.06, 120, 0.03);
  }

  grenadeBeep(urgency = 0): void {
    this.ensureContext();
    const freq = 1_100 + Math.min(1, Math.max(0, urgency)) * 750;
    this.tone(freq, 0.06, "square", 0.055, freq * 0.92);
  }

  explosion(distance = 0, pan = 0): void {
    this.ensureContext();
    const attenuation = Math.max(0.08, 1 - distance / 52) ** 1.4;
    this.shotPan = Math.min(1, Math.max(-1, pan));
    // Sub-bass boom
    this.tone(92, 0.65, "sine", 0.38 * attenuation, 26);
    this.tone(64, 0.85, "triangle", 0.26 * attenuation, 22, 0.02);
    // Low/mid crackle roar
    this.noise(0.55, 0.34 * attenuation, 0, 1_400);
    this.noise(0.28, 0.28 * attenuation, 0.01, 4_600);
    // Debris tail
    this.noise(0.85, 0.14 * attenuation, 0.14, 780);
    this.shotPan = 0;
  }

  private updateMasterGain(): void {
    if (!this.master || !this.context) return;
    try {
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.context.currentTime,
        0.035,
      );
    } catch (error) {
      this.disableContext(error);
    }
  }

  private ensureContext(): void {
    if (typeof window === "undefined" || this.context || this.unavailable) return;
    const AudioContextConstructor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) {
      this.unavailable = true;
      console.warn("Web Audio is unavailable; BLOCKSTRIKE will continue without sound.");
      return;
    }
    let context: AudioContext | null = null;
    try {
      context = new AudioContextConstructor();
      const master = context.createGain();
      master.gain.value = this.muted ? 0 : this.masterVolume;
      master.connect(context.destination);
      const panBuses = new Map<number, StereoPannerNode>();
      if (typeof context.createStereoPanner === "function") {
        for (const pan of [-0.85, 0, 0.85]) {
          const bus = context.createStereoPanner();
          bus.pan.value = pan;
          bus.connect(master);
          panBuses.set(pan, bus);
        }
      }
      const sampleCount = context.sampleRate;
      const noiseBuffer = context.createBuffer(1, sampleCount, context.sampleRate);
      const channel = noiseBuffer.getChannelData(0);
      for (let index = 0; index < sampleCount; index++) channel[index] = Math.random() * 2 - 1;
      this.context = context;
      this.master = master;
      this.panBuses.clear();
      for (const [pan, bus] of panBuses) this.panBuses.set(pan, bus);
      this.noiseBuffer = noiseBuffer;
    } catch (error) {
      this.unavailable = true;
      console.warn("Web Audio could not be initialized; BLOCKSTRIKE will continue without sound.", error);
      if (context && context.state !== "closed") {
        void context.close().catch((closeError: unknown) => {
          console.warn("Partially initialized Web Audio context could not be closed.", closeError);
        });
      }
    }
  }

  private disableContext(error: unknown): void {
    if (this.unavailable) return;
    this.unavailable = true;
    console.warn("Web Audio playback failed; BLOCKSTRIKE will continue without sound.", error);
    const context = this.context;
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
    this.panBuses.clear();
    if (context && context.state !== "closed") {
      void context.close().catch((closeError: unknown) => {
        console.warn("Failed Web Audio context could not be closed.", closeError);
      });
    }
  }

  private tone(
    frequency: number,
    duration: number,
    waveform: OscillatorType,
    volume: number,
    endFrequency: number,
    delay = 0,
  ): void {
    if (!this.context || !this.master) return;
    try {
      const start = this.context.currentTime + delay;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      oscillator.connect(gain);
      this.connectOutput(gain);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
    } catch (error) {
      this.disableContext(error);
    }
  }

  private noise(duration: number, volume: number, delay = 0, cutoff = 3_200): void {
    if (!this.context || !this.master || !this.noiseBuffer) return;
    try {
      const start = this.context.currentTime + delay;
      const source = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      source.buffer = this.noiseBuffer;
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(cutoff, start);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      this.connectOutput(gain);
      source.start(start, Math.random() * 0.7, duration);
    } catch (error) {
      this.disableContext(error);
    }
  }

  private connectOutput(node: AudioNode): void {
    if (!this.context || !this.master) return;
    if (this.shotPan < -0.33) {
      node.connect(this.panBuses.get(-0.85) ?? this.master);
    } else if (this.shotPan > 0.33) {
      node.connect(this.panBuses.get(0.85) ?? this.master);
    } else {
      node.connect(this.panBuses.get(0) ?? this.master);
    }
  }
}
