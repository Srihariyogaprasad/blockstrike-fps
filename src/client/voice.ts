import { MAX_VOICE_PCM_BASE64 } from "../shared/types";

/**
 * Unified full-duplex WebSocket voice chat.
 *
 * There is intentionally NO WebRTC here: one identical PCM capture/playback
 * pipeline runs on laptop and phone alike, relayed by the game server.
 * That removes SDP/ICE negotiation, glare, transceiver direction, NAT and
 * one-way-direction failure modes entirely, and works the same on Wi-Fi
 * and 4G/5G for 2-8 simultaneous speakers.
 */

const SAMPLE_RATE = 16_000;
const CHUNK_SAMPLES = 1_600; // 100 ms at 16 kHz = 3200 raw bytes
const NOISE_GATE_RMS = 0.008;
const SPEAKING_HANGOVER_MS = 350;
const JITTER_SECONDS = 0.06;
const MAX_CURSOR_AHEAD_SECONDS = 0.45;

export interface VoiceStateSnapshot {
  micOn: boolean;
  isSpeaking: boolean;
  voiceMuted: boolean;
  peerCount: number;
  status: string;
}

function encodePcmBase64(samples: Int16Array): string {
  let binary = "";
  for (let index = 0; index < samples.length; index++) {
    const value = samples[index]! & 0xffff;
    binary += String.fromCharCode(value & 0xff, value >> 8);
  }
  return btoa(binary);
}

function decodePcmBase64(encoded: string): Int16Array | null {
  if (!encoded || encoded.length > MAX_VOICE_PCM_BASE64 || encoded.length % 4 !== 0) return null;
  let binary: string;
  try {
    binary = atob(encoded);
  } catch {
    return null;
  }
  if (binary.length < 2 || binary.length % 2 !== 0) return null;
  const samples = new Int16Array(binary.length / 2);
  for (let index = 0; index < samples.length; index++) {
    const low = binary.charCodeAt(index * 2);
    const high = binary.charCodeAt(index * 2 + 1);
    let value = (high << 8) | low;
    if (value & 0x8000) value -= 0x10000;
    samples[index] = value;
  }
  return samples;
}

function rmsOf(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let index = 0; index < samples.length; index++) {
    const value = samples[index]!;
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length);
}

export class VoiceManager {
  private readonly peerIds = new Set<string>();
  private readonly peerPlayCursor = new Map<string, number>();
  private readonly peerSources = new Map<string, Set<AudioBufferSourceNode>>();
  private readonly remoteSpeakingUntil = new Map<string, number>();
  private readonly remoteState = new Map<string, { micOn: boolean; speaking: boolean }>();

  private localId: string | null = null;
  private audioCtx: AudioContext | null = null;
  private voiceMasterGain: GainNode | null = null;

  private micStream: MediaStream | null = null;
  private micTrack: MediaStreamTrack | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private captureProcessor: ScriptProcessorNode | null = null;
  private captureZeroGain: GainNode | null = null;

  private micOn = false;
  private micRequestInFlight = false;
  private voiceMuted = false;
  private isSpeaking = false;
  private speakingUntil = 0;
  private lastSentSpeaking: boolean | null = null;
  private needsUnlock = false;

  // Downsampling accumulator (audioCtx.sampleRate -> 16000 Hz).
  private samplePhase = 0;
  private sampleAccum = 0;
  private sampleAccumCount = 0;
  private readonly chunk = new Int16Array(CHUNK_SAMPLES);
  private chunkIndex = 0;

  constructor(
    private readonly sendVoiceData: (pcm: string) => void,
    private readonly sendVoiceState: (micOn: boolean, speaking: boolean) => void,
    private readonly onStatusToast: (message: string) => void,
    private readonly onStateChange: () => void,
  ) {}

  // --- State (single source of truth for every mic/mute button) ---

  getState(): VoiceStateSnapshot {
    return {
      micOn: this.micOn,
      isSpeaking: this.micOn && this.isSpeaking,
      voiceMuted: this.voiceMuted,
      peerCount: this.peerIds.size,
      status: this.peerIds.size > 0 ? `Voice: ${this.peerIds.size + 1} players` : "",
    };
  }

  private micLevelRms = 0;

  /** Live mic RMS level (0..~1) for the settings mic-test meter. */
  getMicLevel(): number {
    return this.micOn ? this.micLevelRms : 0;
  }

  get isMicEnabled(): boolean {
    return this.micOn;
  }

  get isSpeakerMuted(): boolean {
    return this.voiceMuted;
  }

  get isLocalSpeaking(): boolean {
    return this.micOn && this.isSpeaking;
  }

  get needsAudioUnlock(): boolean {
    return this.needsUnlock;
  }

  isPlayerSpeaking(playerId: string): boolean {
    if (playerId === this.localId) return this.isLocalSpeaking;
    const until = this.remoteSpeakingUntil.get(playerId);
    if (until !== undefined && performance.now() < until) return !this.voiceMuted;
    const state = this.remoteState.get(playerId);
    return Boolean(state?.micOn && state.speaking) && !this.voiceMuted;
  }

  // --- AudioContext (created/resumed inside user gestures) ---

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx && this.audioCtx.state !== "closed") return this.audioCtx;
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const gain = ctx.createGain();
      gain.gain.value = this.voiceMuted ? 0 : 1;
      gain.connect(ctx.destination);
      this.audioCtx = ctx;
      this.voiceMasterGain = gain;
      return ctx;
    } catch {
      this.audioCtx = null;
      this.voiceMasterGain = null;
      return null;
    }
  }

  /** Call synchronously from click/touch/key handlers. */
  private resumeSync(): AudioContext | null {
    const ctx = this.ensureAudioContext();
    if (ctx?.state === "suspended") {
      void ctx.resume().catch(() => {
        this.needsUnlock = true;
        this.onStateChange();
      });
    }
    return ctx;
  }

  /** PLAY / any gesture entry point: create + resume the shared context. */
  unlockPlayback(): void {
    this.resumeSync();
    this.needsUnlock = false;
    this.onStateChange();
  }

  // --- Room / peer bookkeeping ---

  setLocalPlayer(id: string | null): void {
    if (!id) {
      this.teardownAll();
      this.localId = null;
      return;
    }
    if (this.localId !== null && this.localId !== id) this.teardownAll();
    this.localId = id;
    this.sendState(this.micOn, this.micOn && this.isSpeaking);
  }

  syncPeers(humanIds: string[]): void {
    if (!this.localId) return;
    const valid = new Set<string>();
    for (const id of humanIds) {
      if (id && id !== this.localId) valid.add(id);
    }
    for (const id of [...this.peerIds]) {
      if (!valid.has(id)) this.removePeer(id);
    }
    for (const id of valid) this.peerIds.add(id);
  }

  removePeer(id: string): void {
    this.peerIds.delete(id);
    this.peerPlayCursor.delete(id);
    this.stopPeerSources(id);
    this.remoteSpeakingUntil.delete(id);
    this.remoteState.delete(id);
  }

  private stopPeerSources(id: string): void {
    const sources = this.peerSources.get(id);
    if (!sources) return;
    for (const source of sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      try {
        source.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    sources.clear();
    this.peerSources.delete(id);
  }

  // --- Mic capture ---

  async toggleMic(): Promise<boolean> {
    if (this.micOn) {
      this.disableMic();
      return false;
    }
    return this.enableMic();
  }

  async enableMic(): Promise<boolean> {
    // Resume synchronously inside the tap gesture, before any await.
    this.resumeSync();
    this.needsUnlock = false;
    if (this.micRequestInFlight) return this.micOn;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.onStatusToast("Mic unavailable");
      return false;
    }
    this.micRequestInFlight = true;
    try {
      if (!this.micTrack || this.micTrack.readyState === "ended") {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
          video: false,
        });
        const track = stream.getAudioTracks()[0] ?? null;
        if (!track) {
          for (const oldTrack of stream.getTracks()) oldTrack.stop();
          throw new Error("No audio track available");
        }
        this.micStream = stream;
        this.micTrack = track;
      }
      this.micTrack.enabled = true;
      if (!this.micStream) this.micStream = new MediaStream([this.micTrack]);
      this.micOn = true;
      this.speakingUntil = 0;
      this.isSpeaking = false;
      this.lastSentSpeaking = null;
      this.setupCapture();
      if (this.audioCtx?.state === "suspended") this.resumeSync();
      this.sendState(true, false);
      this.onStateChange();
      return true;
    } catch {
      this.micOn = false;
      this.isSpeaking = false;
      if (this.micTrack) this.micTrack.enabled = false;
      this.teardownCapture();
      this.sendState(false, false);
      this.onStateChange();
      this.onStatusToast("Mic unavailable");
      return false;
    } finally {
      this.micRequestInFlight = false;
    }
  }

  disableMic(): void {
    this.micOn = false;
    this.isSpeaking = false;
    this.speakingUntil = 0;
    this.chunkIndex = 0;
    this.samplePhase = 0;
    this.sampleAccum = 0;
    this.sampleAccumCount = 0;
    if (this.micTrack) this.micTrack.enabled = false;
    this.teardownCapture();
    this.sendState(false, false);
    this.onStateChange();
  }

  private setupCapture(): void {
    if (this.captureProcessor || !this.micStream) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(this.micStream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const zeroGain = ctx.createGain();
      zeroGain.gain.value = 0;
      const sampleRate = ctx.sampleRate;
      processor.onaudioprocess = (event) => {
        // Muted / not in a room: send absolutely nothing.
        if (!this.micOn || !this.localId) return;
        try {
          this.processCapture(event.inputBuffer.getChannelData(0), sampleRate);
        } catch {
          // Ignore a single bad audio block.
        }
      };
      // Zero-gain path to destination is mandatory: without it mobile
      // browsers may never fire onaudioprocess.
      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(ctx.destination);
      this.micSource = source;
      this.captureProcessor = processor;
      this.captureZeroGain = zeroGain;
      this.resetDownsampler();
    } catch {
      this.teardownCapture();
    }
  }

  private teardownCapture(): void {
    if (this.captureProcessor) {
      this.captureProcessor.onaudioprocess = null;
      try {
        this.captureProcessor.disconnect();
      } catch {
        // Already disconnected.
      }
      this.captureProcessor = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Already disconnected.
      }
      this.micSource = null;
    }
    if (this.captureZeroGain) {
      try {
        this.captureZeroGain.disconnect();
      } catch {
        // Already disconnected.
      }
      this.captureZeroGain = null;
    }
  }

  private resetDownsampler(): void {
    this.samplePhase = 0;
    this.sampleAccum = 0;
    this.sampleAccumCount = 0;
    this.chunkIndex = 0;
  }

  private processCapture(input: Float32Array, sampleRate: number): void {
    if (!this.micOn || !this.localId || input.length === 0) return;

    const level = rmsOf(input);
    this.micLevelRms = level;
    const now = performance.now();
    if (level > NOISE_GATE_RMS) this.speakingUntil = now + SPEAKING_HANGOVER_MS;
    const speaking = now < this.speakingUntil;
    if (speaking !== this.isSpeaking) {
      this.isSpeaking = speaking;
      this.sendState(true, speaking);
      this.onStateChange();
    }

    for (let index = 0; index < input.length; index++) {
      this.sampleAccum += input[index]!;
      this.sampleAccumCount++;
      this.samplePhase += SAMPLE_RATE;
      if (this.samplePhase < sampleRate) continue;
      this.samplePhase -= sampleRate;
      const averaged = this.sampleAccumCount > 0 ? this.sampleAccum / this.sampleAccumCount : 0;
      this.sampleAccum = 0;
      this.sampleAccumCount = 0;
      const clamped = Math.max(-1, Math.min(1, averaged));
      this.chunk[this.chunkIndex++] = clamped < 0 ? clamped * 32768 : clamped * 32767;
      if (this.chunkIndex >= CHUNK_SAMPLES) {
        this.chunkIndex = 0;
        this.flushChunk();
      }
    }
  }

  private flushChunk(): void {
    // Silence sends zero bandwidth; muted is guarded by micOn too.
    if (!this.micOn || !this.localId || !this.isSpeaking) return;
    try {
      const encoded = encodePcmBase64(this.chunk);
      if (encoded.length > 0 && encoded.length <= MAX_VOICE_PCM_BASE64) {
        this.sendVoiceData(encoded);
      }
    } catch {
      // Ignore transient encoding failures.
    }
  }

  // --- Voice speaker mute ---

  toggleSpeakerMute(): boolean {
    this.voiceMuted = !this.voiceMuted;
    this.resumeSync();
    if (this.voiceMasterGain) {
      // One gain silences / restores every incoming voice at once.
      this.voiceMasterGain.gain.value = this.voiceMuted ? 0 : 1;
    }
    if (this.voiceMuted) {
      for (const id of [...this.peerSources.keys()]) this.stopPeerSources(id);
      this.peerPlayCursor.clear();
    }
    this.onStateChange();
    return this.voiceMuted;
  }

  // --- Incoming voice ---

  handleVoiceData(fromId: string, pcm: string): void {
    if (!fromId || fromId === this.localId || typeof pcm !== "string") return;
    if (this.voiceMuted) return;
    if (pcm.length === 0 || pcm.length > MAX_VOICE_PCM_BASE64) return;
    const samples = decodePcmBase64(pcm);
    if (!samples) return;

    let sum = 0;
    for (let index = 0; index < samples.length; index++) {
      const value = samples[index]! / 32768;
      sum += value * value;
    }
    if (Math.sqrt(sum / samples.length) > NOISE_GATE_RMS) {
      this.remoteSpeakingUntil.set(fromId, performance.now() + SPEAKING_HANGOVER_MS);
    }
    this.schedulePlayback(fromId, samples);
  }

  handleVoiceState(fromId: string, micOn: boolean, speaking: boolean): void {
    if (!fromId || fromId === this.localId) return;
    this.remoteState.set(fromId, { micOn, speaking });
    if (micOn && speaking) {
      this.remoteSpeakingUntil.set(fromId, performance.now() + SPEAKING_HANGOVER_MS);
    }
  }

  private schedulePlayback(fromId: string, samples: Int16Array): void {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.voiceMasterGain) return;
    if (ctx.state === "suspended") {
      this.resumeSync();
      this.needsUnlock = true;
    }
    try {
      const buffer = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
      const channel = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index++) {
        channel[index] = samples[index]! / 32768;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.voiceMasterGain);

      const now = ctx.currentTime;
      let cursor = this.peerPlayCursor.get(fromId);
      if (cursor === undefined || cursor < now || cursor - now > MAX_CURSOR_AHEAD_SECONDS) {
        cursor = now + JITTER_SECONDS;
      }
      let sources = this.peerSources.get(fromId);
      if (!sources) {
        sources = new Set();
        this.peerSources.set(fromId, sources);
      }
      sources.add(source);
      source.onended = () => {
        sources?.delete(source);
        try {
          source.disconnect();
        } catch {
          // Already disconnected.
        }
      };
      source.start(cursor);
      this.peerPlayCursor.set(fromId, cursor + buffer.duration);
    } catch {
      this.peerPlayCursor.delete(fromId);
    }
  }

  // --- Lifecycle ---

  private sendState(micOn: boolean, speaking: boolean): void {
    if (!this.localId) return;
    if (this.lastSentSpeaking === speaking && this.lastSentMicOn === micOn) return;
    this.lastSentSpeaking = speaking;
    this.lastSentMicOn = micOn;
    this.sendVoiceState(micOn, speaking);
  }

  private lastSentMicOn: boolean | null = null;

  teardownAll(): void {
    const hadLocalId = this.localId;
    this.micOn = false;
    this.isSpeaking = false;
    this.speakingUntil = 0;
    this.chunkIndex = 0;
    this.teardownCapture();
    this.stopLocalMedia();
    for (const id of [...this.peerSources.keys()]) this.stopPeerSources(id);
    this.peerPlayCursor.clear();
    this.remoteSpeakingUntil.clear();
    this.remoteState.clear();
    this.peerIds.clear();
    this.lastSentSpeaking = null;
    this.lastSentMicOn = null;
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close().catch(() => undefined);
    }
    this.audioCtx = null;
    this.voiceMasterGain = null;
    this.needsUnlock = false;
    if (hadLocalId) {
      this.localId = hadLocalId;
      this.sendState(false, false);
    }
    this.localId = null;
    this.onStateChange();
  }

  dispose(): void {
    this.teardownAll();
  }

  private stopLocalMedia(): void {
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Already stopped.
        }
      }
      this.micStream = null;
    }
    if (this.micTrack) {
      try {
        this.micTrack.stop();
      } catch {
        // Already stopped.
      }
      this.micTrack = null;
    }
  }
}

// Backwards-compatible name for existing imports.
export { VoiceManager as VoiceChatManager };
