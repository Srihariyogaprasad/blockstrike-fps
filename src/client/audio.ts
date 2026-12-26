import type { ClassId } from "../shared/types";

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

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

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.context.currentTime, 0.03);
    }
    return this.muted;
  }

  shot(classId: ClassId, distance = 0, remote = false): void {
    this.ensureContext();
    const attenuation = remote ? Math.max(0.035, 1 - distance / 55) ** 1.55 : 1;
    const pitch = classId === "hunter" ? 115 : classId === "runner" ? 205 : 155;
    this.tone(pitch, 0.13, "sawtooth", 0.22 * attenuation, pitch * 0.36);
    this.noise(0.075, 0.15 * attenuation);
  }

  reload(): void {
    this.ensureContext();
    this.tone(520, 0.04, "square", 0.055, 270, 0.12);
    this.tone(740, 0.045, "triangle", 0.04, 420, 0.36);
  }

  hit(headshot = false): void {
    this.ensureContext();
    this.tone(headshot ? 1_180 : 760, headshot ? 0.16 : 0.09, "sine", 0.1, headshot ? 1_560 : 560);
  }

  damage(): void {
    this.ensureContext();
    this.tone(95, 0.2, "triangle", 0.18, 48);
    this.noise(0.12, 0.12);
  }

  killConfirm(headshot: boolean): void {
    this.ensureContext();
    this.tone(headshot ? 1_040 : 780, 0.12, "triangle", 0.11, headshot ? 1_480 : 1_120);
    this.tone(headshot ? 1_480 : 1_120, 0.16, "sine", 0.07, headshot ? 1_780 : 1_460, 0.08);
  }

  jump(): void {
    this.ensureContext();
    this.tone(210, 0.12, "triangle", 0.065, 390);
  }

  slide(): void {
    this.ensureContext();
    this.noise(0.22, 0.075);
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
    this.tone(sliding ? 110 : 88, sliding ? 0.11 : 0.07, "triangle", 0.035, sliding ? 70 : 52);
  }

  private ensureContext(): void {
    if (typeof window === "undefined" || this.context) return;
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    this.context = new AudioContextConstructor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.context.destination);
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
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.01);
  }

  private noise(duration: number, volume: number): void {
    if (!this.context || !this.master) return;
    const sampleCount = Math.ceil(this.context.sampleRate * duration);
    const buffer = this.context.createBuffer(1, sampleCount, this.context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < sampleCount; index++) channel[index] = Math.random() * 2 - 1;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(volume, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + duration);
    source.connect(gain);
    gain.connect(this.master);
    source.start();
  }
}
