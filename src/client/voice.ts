import { MAX_SIGNALING_BYTES, MAX_VOICE_PCM_BASE64, type RtcSignalMessage } from "../shared/types";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

const FALLBACK_TIMEOUT_MS = 4_000;
// Deliberately low: phone mics are quiet, and byte-domain RMS noise floor is ~0.004.
const LOCAL_VAD_THRESHOLD = 0.01;
const REMOTE_VAD_THRESHOLD = 0.008;
const RELAY_RX_WINDOW_MS = 10_000;
const P2P_AUDIO_FRESH_MS = 1_500;
const LOCAL_VAD_HOLD_MS = 220;
const RELAY_SAMPLE_RATE = 16_000;
const RELAY_CHUNK_MS = 100;
const RELAY_CHUNK_SAMPLES = (RELAY_SAMPLE_RATE * RELAY_CHUNK_MS) / 1_000;
const RELAY_JITTER_SECONDS = 0.12;
const RELAY_MIN_SEND_INTERVAL_MS = 85;
const MAX_ICE_CANDIDATE_CHARS = 4_096;
const MAX_PENDING_CANDIDATES = 64;

interface PeerState {
  id: string;
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  transceiver: RTCRtpTransceiver;
  stream: MediaStream | null;
  pendingCandidates: RTCIceCandidateInit[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  connected: boolean;
  relayMode: boolean;
  fallbackTimer: number | null;
  speaking: boolean;
  levelSpeaking: boolean;
  muted: boolean;
  deafened: boolean;
  analyser: AnalyserNode | null;
  source: MediaStreamAudioSourceNode | null;
  closed: boolean;
  renegotiationPending: boolean;
  lastP2PAudioAt: number;
  lastRelayRxAt: number;
  relayRxUntil: number;
}

interface RelayPlaybackState {
  nextAt: number;
  sources: Set<AudioBufferSourceNode>;
}

export interface VoicePeerStats {
  total: number;
  connected: number;
  p2p: number;
  relay: number;
}

export interface VoiceStateSnapshot {
  micEnabled: boolean;
  speakerMuted: boolean;
  localSpeaking: boolean;
  needsUnlock: boolean;
  diagnostics: string;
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
  if (binary.length < 2 || binary.length % 2 !== 0 || binary.length > 9_600) return null;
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

function pcmRms(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let index = 0; index < samples.length; index++) {
    const value = samples[index]! / 32768;
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length);
}

export class VoiceChatManager {
  private readonly peers = new Map<string, PeerState>();
  private readonly relayPlayback = new Map<string, RelayPlaybackState>();
  private readonly remoteSpeaking = new Map<string, boolean>();
  private readonly relaySpeakingUntil = new Map<string, number>();

  private localId: string | null = null;
  private localStream: MediaStream | null = null;
  private localTrack: MediaStreamTrack | null = null;
  private audioCtx: AudioContext | null = null;
  private voiceOutputGain: GainNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localSpeaking = false;
  private localVadHoldUntil = 0;
  private micEnabled = false;
  private micRequestInFlight = false;
  private speakerMuted = false;
  private autoplayBlocked = false;
  private meterTimer: number | null = null;
  private readonly sampleBuffer = new Uint8Array(64);

  // WebSocket relay capture (used only when at least one peer falls back to relay).
  private relaySource: MediaStreamAudioSourceNode | null = null;
  private relayProcessor: ScriptProcessorNode | null = null;
  private relaySilentGain: GainNode | null = null;
  private relayPhase = 0;
  private relayAccum = 0;
  private relayAccumCount = 0;
  private readonly relayChunk = new Int16Array(RELAY_CHUNK_SAMPLES);
  private relayChunkIndex = 0;
  private lastVoiceSentAt = 0;

  constructor(
    private readonly sendSignal: (message: RtcSignalMessage) => void,
    private readonly sendVoiceData: (pcm: string) => void,
    private readonly onStatusToast: (message: string) => void,
    private readonly onStateChange: () => void,
  ) {}

  get isMicEnabled(): boolean {
    return this.micEnabled;
  }

  get isSpeakerMuted(): boolean {
    return this.speakerMuted;
  }

  get isLocalSpeaking(): boolean {
    return this.micEnabled && this.localSpeaking;
  }

  get needsAudioUnlock(): boolean {
    return this.autoplayBlocked;
  }

  /** Single source of truth for every mic/speaker button in HUD, pause, and lobby. */
  getState(): VoiceStateSnapshot {
    return {
      micEnabled: this.micEnabled,
      speakerMuted: this.speakerMuted,
      localSpeaking: this.isLocalSpeaking,
      needsUnlock: this.needsAudioUnlock,
      diagnostics: this.getDiagnostics(),
    };
  }

  /** Compact per-peer direction badge, e.g. "P2P TX·RX" or "RELAY TX·RX". */
  getDiagnostics(): string {
    if (this.peers.size === 0) return "";
    const now = performance.now();
    let anyP2p = false;
    let anyRelay = false;
    let anyTx = false;
    let anyRx = false;
    for (const peer of this.peers.values()) {
      if (peer.closed) continue;
      const relayRxActive = now < peer.relayRxUntil;
      const relayPath = peer.relayMode || relayRxActive;
      if (peer.connected && !relayPath) anyP2p = true;
      if (relayPath) anyRelay = true;
      if (this.micEnabled && (peer.connected || this.needsRelayTx())) anyTx = true;
      if ((peer.connected && now - peer.lastP2PAudioAt < P2P_AUDIO_FRESH_MS) || relayRxActive) anyRx = true;
    }
    const mode = anyP2p && anyRelay ? "Mixed" : anyRelay ? "RELAY" : "P2P";
    const dir = anyTx && anyRx ? "TX·RX" : anyTx ? "TX" : anyRx ? "RX" : "···";
    return `${mode} ${dir}`;
  }

  getPeerStats(): VoicePeerStats {
    let p2p = 0;
    let relay = 0;
    for (const peer of this.peers.values()) {
      if (peer.closed) continue;
      if (peer.connected) p2p++;
      else if (peer.relayMode) relay++;
    }
    return { total: this.peers.size, connected: p2p + relay, p2p, relay };
  }

  isPlayerSpeaking(playerId: string): boolean {
    if (playerId === this.localId) return this.isLocalSpeaking;
    if (this.speakerMuted) return false;
    if (this.remoteSpeaking.get(playerId)) return true;
    const relayUntil = this.relaySpeakingUntil.get(playerId);
    if (relayUntil !== undefined && performance.now() < relayUntil) return true;
    const peer = this.peers.get(playerId);
    if (!peer || peer.closed) return false;
    return peer.speaking || peer.levelSpeaking;
  }

  setLocalPlayer(id: string | null): void {
    if (!id) {
      this.teardownAll();
      this.localId = null;
      return;
    }
    if (this.localId !== null && this.localId !== id) {
      this.teardownAll();
    }
    this.localId = id;
    this.sendRtcState();
  }

  async toggleMic(): Promise<boolean> {
    if (this.micEnabled) {
      this.disableMic();
      return false;
    }
    return this.enableMic();
  }

  async enableMic(): Promise<boolean> {
    this.unlockPlayback();
    if (this.micRequestInFlight) return this.micEnabled;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.onStatusToast("Mic unavailable");
      return false;
    }
    this.micRequestInFlight = true;
    try {
      let track = this.localTrack;
      if (!track || track.readyState === "ended") {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        const acquired = stream.getAudioTracks()[0] ?? null;
        if (!acquired) {
          for (const oldTrack of stream.getTracks()) oldTrack.stop();
          throw new Error("No audio track available");
        }
        this.localStream = stream;
        this.localTrack = acquired;
        track = acquired;
      }
      track.enabled = true;
      if (!this.localStream) this.localStream = new MediaStream([track]);
      this.micEnabled = true;
      this.localVadHoldUntil = 0;
      this.setupLocalAnalyser(this.localStream);
      this.startMeter();
      // Start capture whenever peers exist (not only after a local fallback):
      // mobile browsers only fire capture callbacks with a live
      // source -> processor -> gain(0) -> destination graph, and the far
      // side may need relay before our own P2P state reports failure.
      if (this.peers.size > 0) this.ensureRelayCapture();

      const attachTasks: Promise<void>[] = [];
      for (const peer of this.peers.values()) attachTasks.push(this.attachMicToPeer(peer));
      await Promise.allSettled(attachTasks);

      this.sendRtcState();
      this.onStateChange();
      return true;
    } catch {
      this.micEnabled = false;
      this.localSpeaking = false;
      this.localVadHoldUntil = 0;
      if (this.localTrack) this.localTrack.enabled = false;
      this.stopRelayCapture();
      this.sendRtcState();
      this.onStateChange();
      this.onStatusToast("Mic unavailable");
      return false;
    } finally {
      this.micRequestInFlight = false;
    }
  }

  disableMic(): void {
    // Stop relay TX first so no PCM packet can leak out after mute.
    this.stopRelayCapture();
    this.micEnabled = false;
    this.localSpeaking = false;
    this.localVadHoldUntil = 0;
    this.lastVoiceSentAt = 0;
    // Keep the captured track alive (disabled) so toggling ON is instant.
    if (this.localTrack) this.localTrack.enabled = false;
    for (const peer of this.peers.values()) {
      if (peer.closed) continue;
      for (const sender of peer.pc.getSenders()) {
        if (sender.track?.kind === "audio") sender.track.enabled = false;
      }
    }
    this.sendRtcState();
    this.onStateChange();
  }

  toggleSpeakerMute(): boolean {
    this.speakerMuted = !this.speakerMuted;
    // Resume synchronously inside the tap/key gesture (mobile autoplay rules).
    const ctx = this.ensureAudioContext();
    if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
    const gain = ctx ? this.ensureVoiceOutputGain(ctx) : null;
    // Silence BOTH paths at once: WebRTC <audio> elements and relay Web Audio gain.
    for (const peer of this.peers.values()) {
      peer.audio.muted = this.speakerMuted;
      if (!this.speakerMuted) this.tryPlayAudio(peer.audio);
    }
    if (gain && ctx) {
      try {
        gain.gain.setValueAtTime(this.speakerMuted ? 0 : 1, ctx.currentTime);
      } catch {
        gain.gain.value = this.speakerMuted ? 0 : 1;
      }
    }
    if (this.speakerMuted) {
      for (const id of [...this.relayPlayback.keys()]) this.clearRelayPlayback(id);
    }
    this.sendRtcState();
    this.onStateChange();
    return this.speakerMuted;
  }

  /**
   * Must be called synchronously from a user gesture (PLAY click, Mic tap,
   * key press). Creates/resumes the playback AudioContext immediately so
   * both <audio> elements and WebSocket relay playback can sound.
   */
  unlockPlayback(): void {
    const ctx = this.resumeAudioContextSync();
    if (ctx) this.ensureVoiceOutputGain(ctx);
    this.autoplayBlocked = false;
    let attempted = false;
    for (const peer of this.peers.values()) {
      if (peer.closed || !peer.audio.srcObject) continue;
      attempted = true;
      this.tryPlayAudio(peer.audio);
    }
    if (attempted) this.onStateChange();
  }

  private resumeAudioContextSync(): AudioContext | null {
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state === "suspended") {
      // Intentionally not awaited: resume() must be invoked inside the gesture.
      void ctx.resume().catch(() => this.markAutoplayBlocked());
    }
    return ctx;
  }

  syncPeers(humanIds: string[]): void {
    if (!this.localId) return;
    const valid = new Set<string>();
    for (const id of humanIds) {
      if (id && id !== this.localId) valid.add(id);
    }

    for (const [id, peer] of [...this.peers]) {
      if (!valid.has(id)) this.closePeer(id, peer);
    }
    for (const id of [...this.relayPlayback.keys()]) {
      if (!valid.has(id)) this.clearRelayPlayback(id);
    }
    for (const id of [...this.remoteSpeaking.keys()]) {
      if (!valid.has(id)) this.remoteSpeaking.delete(id);
    }

    if (typeof RTCPeerConnection === "undefined") return;
    for (const id of valid) {
      if (this.peers.has(id)) continue;
      const peer = this.ensurePeer(id);
      if (this.localId > id) void this.createAndSendOffer(peer);
    }
    if (this.micEnabled && this.peers.size > 0) this.ensureRelayCapture();
  }

  removePeer(id: string): void {
    const peer = this.peers.get(id);
    if (peer) this.closePeer(id, peer);
    this.clearRelayPlayback(id);
    this.relaySpeakingUntil.delete(id);
    this.remoteSpeaking.delete(id);
  }

  async handleOffer(fromId: string, sdp: string): Promise<void> {
    if (!this.localId || !fromId || fromId === this.localId) return;
    if (typeof RTCPeerConnection === "undefined") return;
    if (typeof sdp !== "string" || sdp.length === 0 || sdp.length > MAX_SIGNALING_BYTES) return;
    const peer = this.ensurePeer(fromId);
    const pc = peer.pc;
    const polite = this.localId < fromId;
    try {
      const collision = peer.makingOffer || pc.signalingState !== "stable";
      peer.ignoreOffer = !polite && collision;
      if (peer.ignoreOffer) return;
      if (collision) {
        // Perfect negotiation: the polite peer rolls back and accepts the remote offer.
        await Promise.all([
          pc.setLocalDescription({ type: "rollback" }),
          pc.setRemoteDescription({ type: "offer", sdp }),
        ]);
      } else {
        await pc.setRemoteDescription({ type: "offer", sdp });
      }
      if (peer.closed) return;
      // Responder must answer sendrecv too, even when joining with Mic OFF,
      // otherwise the phone's later replaceTrack has no negotiated sender.
      this.enforceSendrecv(peer);
      await this.flushPendingCandidates(peer);
      const answer = await pc.createAnswer();
      if (peer.closed) return;
      await pc.setLocalDescription(answer);
      const answerSdp = pc.localDescription?.sdp ?? answer.sdp;
      if (answerSdp && answerSdp.length <= MAX_SIGNALING_BYTES) {
        this.sendSignal({ type: "rtc-answer", targetId: fromId, sdp: answerSdp });
      }
    } catch {
      // Transient signaling errors are safe to ignore; fallback timer will recover audio.
    }
  }

  async handleAnswer(fromId: string, sdp: string): Promise<void> {
    const peer = this.peers.get(fromId);
    if (!peer || peer.closed) return;
    if (typeof sdp !== "string" || sdp.length === 0 || sdp.length > MAX_SIGNALING_BYTES) return;
    try {
      if (peer.pc.signalingState !== "have-local-offer") return;
      await peer.pc.setRemoteDescription({ type: "answer", sdp });
      await this.flushPendingCandidates(peer);
    } catch {
      // Ignore stale/duplicate answers.
    }
  }

  async handleIce(fromId: string, candidateJson: string): Promise<void> {
    if (!this.localId || !fromId || fromId === this.localId) return;
    if (typeof candidateJson !== "string" || candidateJson.length === 0
      || candidateJson.length > MAX_ICE_CANDIDATE_CHARS) return;
    let parsed: RTCIceCandidateInit;
    try {
      const value = JSON.parse(candidateJson) as unknown;
      if (typeof value !== "object" || value === null || Array.isArray(value)) return;
      parsed = value as RTCIceCandidateInit;
    } catch {
      return;
    }
    let peer = this.peers.get(fromId);
    if (peer?.closed) return;
    if (!peer) {
      if (typeof RTCPeerConnection === "undefined") return;
      peer = this.ensurePeer(fromId);
    }
    if (!peer.pc.remoteDescription) {
      if (peer.pendingCandidates.length >= MAX_PENDING_CANDIDATES) peer.pendingCandidates.shift();
      peer.pendingCandidates.push(parsed);
      return;
    }
    try {
      await peer.pc.addIceCandidate(parsed);
    } catch {
      // Ignore malformed or late candidates.
    }
  }

  handleRemoteState(fromId: string, speaking: boolean, muted: boolean, deafened = false): void {
    const active = speaking && !muted;
    this.remoteSpeaking.set(fromId, active);
    const peer = this.peers.get(fromId);
    if (peer) {
      peer.speaking = active;
      peer.muted = muted;
      peer.deafened = deafened;
    }
  }

  handleVoiceData(fromId: string, pcm: string): void {
    if (!fromId || fromId === this.localId || typeof pcm !== "string") return;
    if (this.speakerMuted) return;
    if (pcm.length === 0 || pcm.length > MAX_VOICE_PCM_BASE64) return;
    const peer = this.peers.get(fromId);
    if (peer?.closed) return;
    const now = performance.now();
    // Symmetric dedupe: only drop relay audio when *this* peer's P2P audio is
    // actually arriving right now. The old rule dropped phone relay audio on
    // the laptop whenever the laptop locally believed P2P was "connected",
    // causing one-way Phone -> Laptop silence. If we cannot hear the peer
    // over P2P, relay is the only working path and must be accepted.
    const p2pAudioFresh = peer !== undefined && peer.connected
      && now - peer.lastP2PAudioAt < P2P_AUDIO_FRESH_MS;
    if (p2pAudioFresh) return;
    const samples = decodePcmBase64(pcm);
    if (!samples) return;
    // This sender needs relay from us too: remember it so our TX capture
    // starts sending voice-data back (both directions relay together).
    if (peer) {
      peer.lastRelayRxAt = now;
      peer.relayRxUntil = now + RELAY_RX_WINDOW_MS;
    }
    if (pcmRms(samples) > REMOTE_VAD_THRESHOLD) {
      this.relaySpeakingUntil.set(fromId, now + 350);
    }
    if (this.micEnabled && this.peers.size > 0) this.ensureRelayCapture();
    if (this.audioCtx?.state === "suspended") this.markAutoplayBlocked();
    this.scheduleRelayPlayback(fromId, samples);
    this.onStateChange();
  }

  teardownAll(): void {
    const hadLocalId = this.localId;
    this.micEnabled = false;
    this.localSpeaking = false;
    this.localVadHoldUntil = 0;
    this.stopRelayCapture();
    this.stopLocalMedia();
    for (const [id, peer] of [...this.peers]) this.closePeer(id, peer);
    for (const id of [...this.relayPlayback.keys()]) this.clearRelayPlayback(id);
    this.remoteSpeaking.clear();
    this.relaySpeakingUntil.clear();
    if (this.meterTimer !== null) {
      window.clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close().catch(() => undefined);
    }
    this.audioCtx = null;
    this.voiceOutputGain = null;
    this.autoplayBlocked = false;
    if (hadLocalId) {
      this.localId = hadLocalId;
      this.sendRtcState();
    }
    this.localId = null;
    this.onStateChange();
  }

  dispose(): void {
    this.teardownAll();
  }

  private ensurePeer(id: string): PeerState {
    const existing = this.peers.get(id);
    if (existing && !existing.closed) return existing;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const transceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    // Explicit on BOTH initiator and responder (never recvonly/inactive).
    try {
      transceiver.direction = "sendrecv";
    } catch {
      // Direction is already sendrecv from addTransceiver options.
    }
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.setAttribute("playsinline", "");
    audio.muted = false;
    audio.volume = 1.0;
    audio.style.display = "none";
    document.body.append(audio);

    const peer: PeerState = {
      id,
      pc,
      audio,
      transceiver,
      stream: null,
      pendingCandidates: [],
      makingOffer: false,
      ignoreOffer: false,
      connected: false,
      relayMode: false,
      fallbackTimer: null,
      speaking: false,
      levelSpeaking: false,
      muted: true,
      deafened: false,
      analyser: null,
      source: null,
      closed: false,
      renegotiationPending: false,
      lastP2PAudioAt: 0,
      lastRelayRxAt: 0,
      relayRxUntil: 0,
    };
    this.peers.set(id, peer);

    if (this.localTrack && this.localTrack.readyState === "live") {
      void transceiver.sender.replaceTrack(this.localTrack).catch(() => undefined);
    }

    pc.onicecandidate = (event) => {
      if (peer.closed || !event.candidate) return;
      try {
        const serialized = JSON.stringify(event.candidate.toJSON());
        if (serialized.length <= MAX_ICE_CANDIDATE_CHARS) {
          this.sendSignal({ type: "rtc-ice", targetId: id, candidate: serialized });
        }
      } catch {
        // Ignore serialization failures.
      }
    };

    pc.ontrack = (event) => {
      if (peer.closed) return;
      try {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        peer.stream = stream;
        peer.audio.srcObject = stream;
        peer.audio.muted = this.speakerMuted;
        peer.audio.volume = 1.0;
        this.setupRemoteAnalyser(peer, stream);
        this.startMeter();
        this.tryPlayAudio(peer.audio);
      } catch {
        // Ignore malformed remote tracks.
      }
    };

    pc.onconnectionstatechange = () => this.handlePeerConnectionChange(peer);
    pc.oniceconnectionstatechange = () => this.handlePeerConnectionChange(peer);
    pc.onsignalingstatechange = () => {
      if (peer.closed) return;
      if (pc.signalingState === "stable" && peer.renegotiationPending) {
        peer.renegotiationPending = false;
        void this.createAndSendOffer(peer);
      }
    };

    peer.fallbackTimer = window.setTimeout(() => {
      peer.fallbackTimer = null;
      if (!peer.closed && !peer.connected) this.enableRelayFallback(peer);
    }, FALLBACK_TIMEOUT_MS);

    return peer;
  }

  private enforceSendrecv(peer: PeerState): boolean {
    let changed = false;
    try {
      for (const entry of peer.pc.getTransceivers()) {
        const isAudio = entry.sender.track?.kind === "audio"
          || entry.receiver.track?.kind === "audio"
          || entry === peer.transceiver;
        if (!isAudio) continue;
        if (entry.direction !== "sendrecv") {
          entry.direction = "sendrecv";
          changed = true;
        }
      }
    } catch {
      // Setting direction can throw on a closed pc; renegotiation covers it.
    }
    return changed;
  }

  private async attachMicToPeer(peer: PeerState): Promise<void> {
    if (peer.closed || !this.localTrack) return;
    try {
      const transceivers = peer.pc.getTransceivers();
      let audioTransceiver = transceivers.find((entry) => entry === peer.transceiver)
        ?? transceivers.find((entry) => entry.receiver.track?.kind === "audio")
        ?? transceivers.find((entry) => entry.sender.track?.kind === "audio")
        ?? null;
      let created = false;
      if (!audioTransceiver) {
        audioTransceiver = peer.pc.addTransceiver("audio", { direction: "sendrecv" });
        peer.transceiver = audioTransceiver;
        created = true;
      }
      try {
        audioTransceiver.direction = "sendrecv";
      } catch {
        // Already sendrecv.
      }
      const senderTrackBefore = audioTransceiver.sender.track;
      const directionBefore = audioTransceiver.currentDirection;
      await audioTransceiver.sender.replaceTrack(this.localTrack);
      // Critical asymmetry fix: replaceTrack(null -> track) on a transceiver
      // negotiated while Mic was OFF (especially the responder/phone side)
      // silently sends nothing in Chrome/Safari unless a fresh offer
      // re-negotiates the m-line as sendrecv with an active sender.
      const needsOffer = created
        || senderTrackBefore !== this.localTrack
        || directionBefore === "recvonly"
        || directionBefore === "inactive"
        || (directionBefore === null && senderTrackBefore === null && peer.connected);
      if (!needsOffer || peer.closed) return;
      if (peer.pc.signalingState === "stable") {
        await this.createAndSendOffer(peer);
      } else {
        peer.renegotiationPending = true;
      }
    } catch {
      // Keep the call alive; relay fallback covers any negotiation failure.
      peer.renegotiationPending = true;
    }
  }

  private async createAndSendOffer(peer: PeerState): Promise<void> {
    if (peer.closed || peer.makingOffer) return;
    const pc = peer.pc;
    if (pc.signalingState !== "stable") return;
    peer.makingOffer = true;
    try {
      const offer = await pc.createOffer();
      if (peer.closed || this.peers.get(peer.id) !== peer) return;
      if (pc.signalingState !== "stable") return;
      await pc.setLocalDescription(offer);
      const sdp = pc.localDescription?.sdp ?? offer.sdp;
      if (sdp && sdp.length <= MAX_SIGNALING_BYTES && !peer.closed) {
        this.sendSignal({ type: "rtc-offer", targetId: peer.id, sdp });
      }
    } catch {
      // Safe ignore during teardown/collisions.
    } finally {
      peer.makingOffer = false;
    }
  }

  private async flushPendingCandidates(peer: PeerState): Promise<void> {
    if (peer.closed) return;
    const pending = peer.pendingCandidates.splice(0);
    for (const candidate of pending) {
      try {
        await peer.pc.addIceCandidate(candidate);
      } catch {
        // Ignore rejected candidates.
      }
    }
  }

  private handlePeerConnectionChange(peer: PeerState): void {
    if (peer.closed) return;
    const pc = peer.pc;
    const iceState = pc.iceConnectionState;
    const connectionState = pc.connectionState;
    const connected = iceState === "connected" || iceState === "completed"
      || connectionState === "connected";
    const failed = iceState === "failed" || iceState === "disconnected" || iceState === "closed"
      || connectionState === "failed" || connectionState === "disconnected" || connectionState === "closed";
    if (connected) {
      if (peer.fallbackTimer !== null) {
        window.clearTimeout(peer.fallbackTimer);
        peer.fallbackTimer = null;
      }
      const changed = !peer.connected || peer.relayMode;
      peer.connected = true;
      peer.relayMode = false;
      // Do NOT stop relay capture just because our P2P looks connected:
      // the far side may still depend on relay (asymmetric NAT view).
      // Relay RX/TX symmetry is driven by needsRelayTx() + receiver dedupe.
      if (changed) this.onStateChange();
      return;
    }
    if (failed) {
      if (peer.fallbackTimer !== null) {
        window.clearTimeout(peer.fallbackTimer);
        peer.fallbackTimer = null;
      }
      const changed = peer.connected || !peer.relayMode;
      peer.connected = false;
      if (!peer.relayMode) this.enableRelayFallback(peer);
      else if (changed) this.onStateChange();
    }
  }

  private enableRelayFallback(peer: PeerState): void {
    if (peer.closed) return;
    const changed = !peer.relayMode || peer.connected;
    peer.connected = false;
    peer.relayMode = true;
    if (this.micEnabled) this.ensureRelayCapture();
    if (changed) this.onStateChange();
  }

  /**
   * True when we must also transmit voice-data: local fallback, the peer
   * asked for relay by sending us voice-data, or P2P has not connected yet.
   * Receivers dedupe relay against freshly-heard P2P audio, so sending
   * during negotiation is safe and closes the one-way gap.
   */
  private needsRelayTx(): boolean {
    const now = performance.now();
    for (const peer of this.peers.values()) {
      if (peer.closed) continue;
      if (peer.relayMode) return true;
      if (now < peer.relayRxUntil) return true;
      if (!peer.connected) return true;
    }
    return false;
  }

  private closePeer(id: string, peer: PeerState): void {
    if (peer.closed) return;
    peer.closed = true;
    if (peer.fallbackTimer !== null) {
      window.clearTimeout(peer.fallbackTimer);
      peer.fallbackTimer = null;
    }
    peer.pendingCandidates.length = 0;
    if (peer.source) {
      try {
        peer.source.disconnect();
      } catch {
        // Already disconnected.
      }
      peer.source = null;
    }
    peer.analyser = null;
    peer.pc.onicecandidate = null;
    peer.pc.ontrack = null;
    peer.pc.onconnectionstatechange = null;
    peer.pc.oniceconnectionstatechange = null;
    try {
      peer.pc.close();
    } catch {
      // Already closed.
    }
    try {
      peer.audio.pause();
    } catch {
      // Ignore media element teardown errors.
    }
    peer.audio.srcObject = null;
    peer.audio.remove();
    peer.pc.onsignalingstatechange = null;
    this.peers.delete(id);
    this.clearRelayPlayback(id);
    this.relaySpeakingUntil.delete(id);
    this.remoteSpeaking.delete(id);
    if (this.peers.size === 0) this.stopRelayCapture();
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx && this.audioCtx.state !== "closed") return this.audioCtx;
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.audioCtx = new Ctor();
      this.voiceOutputGain = null;
      return this.audioCtx;
    } catch {
      this.audioCtx = null;
      return null;
    }
  }

  private ensureVoiceOutputGain(ctx: AudioContext): GainNode | null {
    if (this.voiceOutputGain) return this.voiceOutputGain;
    try {
      const gain = ctx.createGain();
      gain.gain.value = this.speakerMuted ? 0 : 1;
      gain.connect(ctx.destination);
      this.voiceOutputGain = gain;
      return gain;
    } catch {
      return null;
    }
  }

  private tryPlayAudio(audio: HTMLAudioElement): void {
    if (!audio.srcObject) return;
    audio.muted = this.speakerMuted;
    audio.volume = 1.0;
    let result: Promise<void> | undefined;
    try {
      result = audio.play();
    } catch {
      this.markAutoplayBlocked();
      return;
    }
    if (!result) return;
    void result.then(() => {
      if (this.autoplayBlocked) {
        this.autoplayBlocked = false;
        this.onStateChange();
      }
    }).catch(() => this.markAutoplayBlocked());
  }

  private markAutoplayBlocked(): void {
    if (this.autoplayBlocked) return;
    this.autoplayBlocked = true;
    this.onStateChange();
  }

  private setupLocalAnalyser(stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      if (this.localSource) {
        try {
          this.localSource.disconnect();
        } catch {
          // Already disconnected.
        }
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      this.localSource = source;
      this.localAnalyser = analyser;
    } catch {
      this.localAnalyser = null;
    }
  }

  private setupRemoteAnalyser(peer: PeerState, stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      if (peer.source) {
        try {
          peer.source.disconnect();
        } catch {
          // Already disconnected.
        }
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      peer.source = source;
      peer.analyser = analyser;
    } catch {
      peer.analyser = null;
    }
  }

  private ensureRelayCapture(): void {
    if (!this.micEnabled || !this.localStream || this.relayProcessor) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      const source = ctx.createMediaStreamSource(this.localStream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      const sampleRate = ctx.sampleRate;
      processor.onaudioprocess = (event) => {
        if (!this.micEnabled) return;
        try {
          this.processRelayInput(event.inputBuffer.getChannelData(0), sampleRate);
        } catch {
          // Ignore a single bad audio block.
        }
      };
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
      this.relaySource = source;
      this.relayProcessor = processor;
      this.relaySilentGain = silentGain;
      this.resetRelayEncoder();
    } catch {
      this.stopRelayCapture();
    }
  }

  private stopRelayCapture(): void {
    if (this.relayProcessor) {
      this.relayProcessor.onaudioprocess = null;
      try {
        this.relayProcessor.disconnect();
      } catch {
        // Already disconnected.
      }
      this.relayProcessor = null;
    }
    if (this.relaySource) {
      try {
        this.relaySource.disconnect();
      } catch {
        // Already disconnected.
      }
      this.relaySource = null;
    }
    if (this.relaySilentGain) {
      try {
        this.relaySilentGain.disconnect();
      } catch {
        // Already disconnected.
      }
      this.relaySilentGain = null;
    }
    this.resetRelayEncoder();
  }

  private resetRelayEncoder(): void {
    this.relayPhase = 0;
    this.relayAccum = 0;
    this.relayAccumCount = 0;
    this.relayChunkIndex = 0;
  }

  private processRelayInput(input: Float32Array, sampleRate: number): void {
    if (input.length === 0) return;
    let sum = 0;
    for (let index = 0; index < input.length; index++) {
      const value = input[index]!;
      sum += value * value;
    }
    const level = Math.sqrt(sum / input.length);
    this.updateLocalSpeaking(level);

    if (!this.needsRelayTx() || !this.localSpeaking) {
      this.resetRelayEncoder();
      return;
    }

    for (let index = 0; index < input.length; index++) {
      const sample = input[index]!;
      this.relayAccum += sample;
      this.relayAccumCount++;
      this.relayPhase += RELAY_SAMPLE_RATE;
      if (this.relayPhase < sampleRate) continue;
      this.relayPhase -= sampleRate;
      const averaged = this.relayAccumCount > 0 ? this.relayAccum / this.relayAccumCount : 0;
      this.relayAccum = 0;
      this.relayAccumCount = 0;
      const clamped = Math.max(-1, Math.min(1, averaged));
      this.relayChunk[this.relayChunkIndex++] = clamped < 0 ? clamped * 32768 : clamped * 32767;
      if (this.relayChunkIndex >= RELAY_CHUNK_SAMPLES) {
        this.flushRelayChunk();
        this.relayChunkIndex = 0;
      }
    }
  }

  private flushRelayChunk(): void {
    if (!this.micEnabled || !this.localSpeaking || !this.needsRelayTx()) return;
    const now = performance.now();
    if (now - this.lastVoiceSentAt < RELAY_MIN_SEND_INTERVAL_MS) return;
    this.lastVoiceSentAt = now;
    try {
      const encoded = encodePcmBase64(this.relayChunk);
      if (encoded.length > 0 && encoded.length <= MAX_VOICE_PCM_BASE64) {
        this.sendVoiceData(encoded);
      }
    } catch {
      // Ignore transient encoding failures.
    }
  }

  private scheduleRelayPlayback(fromId: string, samples: Int16Array): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => this.markAutoplayBlocked());
    }
    const output = this.ensureVoiceOutputGain(ctx);
    if (!output) return;
    let state = this.relayPlayback.get(fromId);
    if (!state) {
      state = { nextAt: 0, sources: new Set() };
      this.relayPlayback.set(fromId, state);
    }
    const now = ctx.currentTime;
    const duration = samples.length / RELAY_SAMPLE_RATE;
    let startAt = state.nextAt;
    if (!Number.isFinite(startAt) || startAt < now + 0.02) startAt = now + RELAY_JITTER_SECONDS;
    if (startAt > now + 0.35) startAt = now + 0.2;
    try {
      const buffer = ctx.createBuffer(1, samples.length, RELAY_SAMPLE_RATE);
      const channel = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index++) {
        channel[index] = samples[index]! / 32768;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      state.sources.add(source);
      source.onended = () => {
        state?.sources.delete(source);
        try {
          source.disconnect();
        } catch {
          // Already disconnected.
        }
      };
      source.start(startAt);
      state.nextAt = startAt + duration;
    } catch {
      state.nextAt = 0;
    }
  }

  private clearRelayPlayback(id: string): void {
    const state = this.relayPlayback.get(id);
    if (!state) return;
    for (const source of state.sources) {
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
    state.sources.clear();
    this.relayPlayback.delete(id);
  }

  private stopLocalMedia(): void {
    if (this.localSource) {
      try {
        this.localSource.disconnect();
      } catch {
        // Already disconnected.
      }
      this.localSource = null;
    }
    this.localAnalyser = null;
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Already stopped.
        }
      }
      this.localStream = null;
    }
    if (this.localTrack) {
      try {
        this.localTrack.stop();
      } catch {
        // Already stopped.
      }
      this.localTrack = null;
    }
  }

  private startMeter(): void {
    if (this.meterTimer !== null) return;
    this.meterTimer = window.setInterval(() => {
      if (this.localAnalyser && this.micEnabled) {
        this.updateLocalSpeaking(this.measureLevel(this.localAnalyser));
      }
      for (const peer of this.peers.values()) {
        if (peer.closed) continue;
        if (peer.analyser) {
          peer.levelSpeaking = this.measureLevel(peer.analyser) > REMOTE_VAD_THRESHOLD;
          if (peer.levelSpeaking) peer.lastP2PAudioAt = performance.now();
        } else {
          peer.levelSpeaking = false;
        }
      }
    }, 100);
  }

  private updateLocalSpeaking(level: number): void {
    if (!this.micEnabled) return;
    const now = performance.now();
    if (level > LOCAL_VAD_THRESHOLD) this.localVadHoldUntil = now + LOCAL_VAD_HOLD_MS;
    const speaking = now < this.localVadHoldUntil;
    if (speaking === this.localSpeaking) return;
    this.localSpeaking = speaking;
    this.sendRtcState();
    this.onStateChange();
  }

  private measureLevel(analyser: AnalyserNode): number {
    analyser.getByteTimeDomainData(this.sampleBuffer);
    let sum = 0;
    for (let index = 0; index < this.sampleBuffer.length; index++) {
      const value = (this.sampleBuffer[index]! - 128) / 128;
      sum += value * value;
    }
    return Math.sqrt(sum / this.sampleBuffer.length);
  }

  private sendRtcState(): void {
    if (!this.localId) return;
    this.sendSignal({
      type: "rtc-state",
      speaking: this.micEnabled && this.localSpeaking,
      muted: !this.micEnabled,
      deafened: this.speakerMuted,
    });
  }
}
