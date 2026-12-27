import type { RtcSignalMessage } from "../shared/types";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

interface PeerEntry {
  id: string;
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  speaking: boolean;
  muted: boolean;
  analyser: AnalyserNode | null;
  source: MediaStreamAudioSourceNode | null;
}

export class VoiceChatManager {
  private readonly peers = new Map<string, PeerEntry>();
  private readonly audioContainer: HTMLDivElement;
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localSpeaking = false;
  private micEnabled = false;
  private speakerMuted = false;
  private localId: string | null = null;
  private meterTimer: number | null = null;
  private readonly sampleBuffer = new Uint8Array(64);
  private readonly remoteSpeaking = new Map<string, boolean>();

  constructor(
    private readonly sendSignal: (message: RtcSignalMessage) => void,
    private readonly onStatusToast: (message: string) => void,
    private readonly onStateChange: () => void,
  ) {
    this.audioContainer = document.createElement("div");
    this.audioContainer.style.display = "none";
    this.audioContainer.setAttribute("aria-hidden", "true");
    document.body.append(this.audioContainer);
  }

  get isMicEnabled(): boolean {
    return this.micEnabled;
  }

  get isSpeakerMuted(): boolean {
    return this.speakerMuted;
  }

  get isLocalSpeaking(): boolean {
    return this.micEnabled && this.localSpeaking;
  }

  isPlayerSpeaking(playerId: string): boolean {
    if (playerId === this.localId) return this.isLocalSpeaking;
    const peer = this.peers.get(playerId);
    if (peer) return peer.speaking && !peer.muted && !this.speakerMuted;
    return Boolean(this.remoteSpeaking.get(playerId)) && !this.speakerMuted;
  }

  setLocalPlayer(id: string | null): void {
    this.localId = id;
    if (!id) this.teardownAll();
  }

  async toggleMic(): Promise<boolean> {
    if (this.micEnabled) {
      this.disableMic();
      return false;
    }
    return this.enableMic();
  }

  async enableMic(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.onStatusToast("Mic unavailable");
      return false;
    }
    if (typeof RTCPeerConnection === "undefined") {
      this.onStatusToast("Mic unavailable");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream = stream;
      this.micEnabled = true;
      this.setupLocalAnalyser(stream);
      this.startMeter();

      // Attach audio tracks to existing peer connections and renegotiate
      for (const peer of this.peers.values()) {
        for (const track of stream.getAudioTracks()) {
          peer.pc.addTrack(track, stream);
        }
        void this.createAndSendOffer(peer);
      }

      this.sendSignal({ type: "rtc-state", speaking: false, muted: false });
      this.onStateChange();
      return true;
    } catch {
      this.micEnabled = false;
      this.localStream = null;
      this.onStatusToast("Mic unavailable");
      this.onStateChange();
      return false;
    }
  }

  disableMic(): void {
    this.micEnabled = false;
    this.localSpeaking = false;
    if (this.localSource) {
      this.localSource.disconnect();
      this.localSource = null;
    }
    this.localAnalyser = null;
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    for (const peer of this.peers.values()) {
      for (const sender of peer.pc.getSenders()) {
        if (sender.track?.kind === "audio") {
          try {
            peer.pc.removeTrack(sender);
          } catch {
            // Safe ignore if connection closed
          }
        }
      }
    }
    this.sendSignal({ type: "rtc-state", speaking: false, muted: true });
    this.onStateChange();
  }

  toggleSpeakerMute(): boolean {
    this.speakerMuted = !this.speakerMuted;
    for (const peer of this.peers.values()) {
      peer.audio.muted = this.speakerMuted;
    }
    this.onStateChange();
    return this.speakerMuted;
  }

  syncPeers(humanIds: string[]): void {
    if (!this.localId) return;
    const valid = new Set(humanIds.filter((id) => id !== this.localId));

    // Close removed peers
    for (const [id, peer] of this.peers) {
      if (!valid.has(id)) this.closePeer(id, peer);
    }

    // Create missing peer connections (only initiate offer if localId < peerId for deterministic glare avoidance)
    if (typeof RTCPeerConnection === "undefined") return;
    for (const id of valid) {
      if (this.peers.has(id)) continue;
      const peer = this.ensurePeer(id);
      if (this.localId < id) {
        void this.createAndSendOffer(peer);
      }
    }
  }

  removePeer(id: string): void {
    this.remoteSpeaking.delete(id);
    const peer = this.peers.get(id);
    if (peer) this.closePeer(id, peer);
  }

  async handleOffer(fromId: string, sdp: string): Promise<void> {
    if (!this.localId || fromId === this.localId || typeof RTCPeerConnection === "undefined") return;
    try {
      const peer = this.ensurePeer(fromId);
      await peer.pc.setRemoteDescription({ type: "offer", sdp });
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      if (answer.sdp) {
        this.sendSignal({ type: "rtc-answer", targetId: fromId, sdp: answer.sdp });
      }
    } catch {
      // Ignore transient signaling errors
    }
  }

  async handleAnswer(fromId: string, sdp: string): Promise<void> {
    const peer = this.peers.get(fromId);
    if (!peer) return;
    try {
      await peer.pc.setRemoteDescription({ type: "answer", sdp });
    } catch {
      // Ignore transient signaling errors
    }
  }

  async handleIce(fromId: string, candidateJson: string): Promise<void> {
    const peer = this.peers.get(fromId);
    if (!peer) return;
    try {
      const parsed = JSON.parse(candidateJson) as RTCIceCandidateInit;
      await peer.pc.addIceCandidate(parsed);
    } catch {
      // Ignore malformed/late ICE candidate
    }
  }

  handleRemoteState(fromId: string, speaking: boolean, muted: boolean): void {
    this.remoteSpeaking.set(fromId, speaking && !muted);
    const peer = this.peers.get(fromId);
    if (peer) {
      peer.speaking = speaking && !muted;
      peer.muted = muted;
    }
  }

  teardownAll(): void {
    if (this.meterTimer !== null) {
      window.clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    this.disableMic();
    for (const [id, peer] of [...this.peers.entries()]) {
      this.closePeer(id, peer);
    }
    this.remoteSpeaking.clear();
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close().catch(() => undefined);
    }
    this.audioCtx = null;
  }

  dispose(): void {
    this.teardownAll();
    this.audioContainer.remove();
  }

  private ensurePeer(id: string): PeerEntry {
    const existing = this.peers.get(id);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.setAttribute("playsinline", "true");
    audio.muted = this.speakerMuted;
    this.audioContainer.append(audio);

    const entry: PeerEntry = {
      id,
      pc,
      audio,
      speaking: false,
      muted: true,
      analyser: null,
      source: null,
    };
    this.peers.set(id, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      const serialized = JSON.stringify(event.candidate.toJSON());
      if (serialized.length <= 2_048) {
        this.sendSignal({ type: "rtc-ice", targetId: id, candidate: serialized });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      entry.audio.srcObject = stream;
      entry.audio.muted = this.speakerMuted;
      void entry.audio.play().catch(() => undefined);
      this.setupRemoteAnalyser(entry, stream);
      this.startMeter();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.closePeer(id, entry);
      }
    };

    return entry;
  }

  private async createAndSendOffer(peer: PeerEntry): Promise<void> {
    try {
      const offer = await peer.pc.createOffer({ offerToReceiveAudio: true });
      await peer.pc.setLocalDescription(offer);
      if (offer.sdp) {
        this.sendSignal({ type: "rtc-offer", targetId: peer.id, sdp: offer.sdp });
      }
    } catch {
      // Safe ignore during teardown
    }
  }

  private closePeer(id: string, peer: PeerEntry): void {
    this.peers.delete(id);
    if (peer.source) {
      peer.source.disconnect();
      peer.source = null;
    }
    peer.analyser = null;
    try {
      peer.pc.close();
    } catch {
      // Already closed
    }
    peer.audio.srcObject = null;
    peer.audio.remove();
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx;
    const Ctor = window.AudioContext;
    if (!Ctor) return null;
    try {
      this.audioCtx = new Ctor();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private setupLocalAnalyser(stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      this.localSource = source;
      this.localAnalyser = analyser;
    } catch {
      this.localAnalyser = null;
    }
  }

  private setupRemoteAnalyser(entry: PeerEntry, stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      entry.source = source;
      entry.analyser = analyser;
    } catch {
      entry.analyser = null;
    }
  }

  private startMeter(): void {
    if (this.meterTimer !== null) return;
    this.meterTimer = window.setInterval(() => {
      if (this.localAnalyser && this.micEnabled) {
        const level = this.measureLevel(this.localAnalyser);
        const speaking = level > 18;
        if (speaking !== this.localSpeaking) {
          this.localSpeaking = speaking;
          this.sendSignal({ type: "rtc-state", speaking, muted: false });
          this.onStateChange();
        }
      }
      for (const peer of this.peers.values()) {
        if (!peer.analyser) continue;
        const level = this.measureLevel(peer.analyser);
        peer.speaking = level > 16;
      }
    }, 100);
  }

  private measureLevel(analyser: AnalyserNode): number {
    analyser.getByteFrequencyData(this.sampleBuffer);
    let sum = 0;
    for (let i = 0; i < this.sampleBuffer.length; i++) sum += this.sampleBuffer[i]!;
    return sum / this.sampleBuffer.length;
  }
}
