"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

type WebEngine = {
  kind: "web";
  context: AudioContext;
  gain: GainNode;
  oscillators: OscillatorNode[];
  cycleTimer: number;
};
type Engine = { kind: "media"; audio: HTMLAudioElement } | WebEngine;
type FrameRef = { current: number | null };

function setLevel(engine: Engine, level: number) {
  if (engine.kind === "media") engine.audio.volume = Math.max(0, Math.min(1, level));
  else engine.gain.gain.setValueAtTime(level, engine.context.currentTime);
}

function fadeLevel(
  engine: Engine,
  target: number,
  duration: number,
  frameRef: FrameRef,
  onComplete?: () => void
) {
  if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
  const initial = engine.kind === "media" ? engine.audio.volume : engine.gain.gain.value;
  const start = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / duration);
    setLevel(engine, initial + (target - initial) * progress);
    if (progress < 1) frameRef.current = requestAnimationFrame(step);
    else {
      frameRef.current = null;
      onComplete?.();
    }
  };
  frameRef.current = requestAnimationFrame(step);
}

function disposeEngine(engine: Engine) {
  if (engine.kind === "media") {
    engine.audio.pause();
    return;
  }
  window.clearInterval(engine.cycleTimer);
  engine.oscillators.forEach((oscillator) => {
    try {
      oscillator.stop();
    } catch {
      // Oscillators can already be stopped during an interrupted fade.
    }
  });
  void engine.context.close();
}

async function createProceduralPad(): Promise<WebEngine> {
  const context = new AudioContext();
  const filter = context.createBiquadFilter();
  const master = context.createGain();
  const dry = context.createGain();
  const wet = context.createGain();
  const convolver = context.createConvolver();
  const lfo = context.createOscillator();
  const lfoDepth = context.createGain();
  const oscillators: OscillatorNode[] = [lfo];
  const banks = [context.createGain(), context.createGain()];
  const voicings = [
    [174.61, 261.63, 329.63, 392, 440], // Fmaj9: F3 C4 E4 G4 A4
    [146.83, 174.61, 220, 261.63, 329.63], // Dmin9: D3 F3 A3 C4 E4
  ];

  filter.type = "lowpass";
  filter.frequency.value = 780;
  filter.Q.value = 0.38;
  master.gain.value = 0;
  dry.gain.value = 0.65;
  wet.gain.value = 0.35;
  lfo.type = "sine";
  lfo.frequency.value = 0.052;
  lfoDepth.gain.value = 115;

  const impulseLength = Math.floor(context.sampleRate * 2.5);
  const impulse = context.createBuffer(2, impulseLength, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel);
    for (let i = 0; i < impulseLength; i++) {
      const decay = 1 - i / impulseLength;
      samples[i] = (Math.random() * 2 - 1) * Math.pow(decay, 2.4) * 0.55;
    }
  }
  convolver.buffer = impulse;
  convolver.normalize = true;

  banks.forEach((bank, bankIndex) => {
    bank.gain.value = bankIndex === 0 ? 0.72 : 0;
    bank.connect(filter);
    voicings[bankIndex].forEach((frequency, voiceIndex) => {
      const oscillator = context.createOscillator();
      const panner = context.createStereoPanner();
      const voiceGain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      oscillator.detune.value = bankIndex === 0 ? (voiceIndex - 2) * 0.45 : (2 - voiceIndex) * 0.4;
      panner.pan.value = [-0.68, -0.34, 0, 0.36, 0.7][voiceIndex];
      voiceGain.gain.value = 0.105;
      oscillator.connect(panner).connect(voiceGain).connect(bank);
      oscillator.start();
      oscillators.push(oscillator);
    });
  });

  filter.connect(dry).connect(master);
  filter.connect(convolver).connect(wet).connect(master);
  master.connect(context.destination);
  lfo.connect(lfoDepth).connect(filter.frequency);
  lfo.start();

  // This is reached directly from the user's click handler through startSound().
  await context.resume();

  let activeBank = 0;
  const cycleTimer = window.setInterval(() => {
    const nextBank = 1 - activeBank;
    const now = context.currentTime;
    banks[activeBank].gain.cancelScheduledValues(now);
    banks[nextBank].gain.cancelScheduledValues(now);
    banks[activeBank].gain.setValueAtTime(banks[activeBank].gain.value, now);
    banks[nextBank].gain.setValueAtTime(banks[nextBank].gain.value, now);
    banks[activeBank].gain.linearRampToValueAtTime(0, now + 5.2);
    banks[nextBank].gain.linearRampToValueAtTime(0.72, now + 5.2);
    activeBank = nextBank;
  }, 6200);

  return { kind: "web", context, gain: master, oscillators, cycleTimer };
}

export default function AuroraAudio() {
  const [enabled, setEnabled] = useState(false);
  const enabledRef = useRef(false);
  const engineRef = useRef<Engine | null>(null);
  const fadeFrame = useRef<number | null>(null);

  const startSound = async () => {
    const existing = engineRef.current;
    if (existing) {
      if (existing.kind === "media") await existing.audio.play().catch(() => undefined);
      else await existing.context.resume();
      fadeLevel(existing, 0.07, 2000, fadeFrame);
      return;
    }

    const media = new Audio("/audio/aurora-ambient.mp3");
    media.loop = true;
    media.preload = "auto";
    media.volume = 0;
    try {
      await media.play();
      if (!enabledRef.current) {
        media.pause();
        return;
      }
      const engine: Engine = { kind: "media", audio: media };
      engineRef.current = engine;
      fadeLevel(engine, 0.07, 2000, fadeFrame);
    } catch {
      media.pause();
      if (!enabledRef.current) return;
      try {
        const engine = await createProceduralPad();
        if (!enabledRef.current) {
          disposeEngine(engine);
          return;
        }
        engineRef.current = engine;
        fadeLevel(engine, 0.07, 2000, fadeFrame);
      } catch {
        setEnabled(false);
        enabledRef.current = false;
      }
    }
  };

  const stopSound = () => {
    enabledRef.current = false;
    setEnabled(false);
    const engine = engineRef.current;
    if (!engine) return;
    fadeLevel(engine, 0, 1500, fadeFrame, () => {
      disposeEngine(engine);
      if (engineRef.current === engine) engineRef.current = null;
    });
  };

  const toggleSound = async () => {
    if (enabledRef.current) {
      stopSound();
      return;
    }
    enabledRef.current = true;
    setEnabled(true);
    await startSound();
  };

  useEffect(() => {
    const handleVisibility = () => {
      const engine = engineRef.current;
      if (!engine) return;
      if (document.hidden) {
        if (engine.kind === "media") engine.audio.pause();
        else void engine.context.suspend();
      } else if (enabledRef.current) {
        if (engine.kind === "media") void engine.audio.play().catch(() => undefined);
        else void engine.context.resume();
      }
    };
    const handleBeforePrint = () => stopSound();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("beforeprint", handleBeforePrint);
    return () => {
      enabledRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("beforeprint", handleBeforePrint);
      const engine = engineRef.current;
      if (engine) {
        fadeLevel(engine, 0, 1500, fadeFrame, () => disposeEngine(engine));
      }
    };
  }, []);

  return (
    <button
      type="button"
      aria-pressed={enabled}
      onClick={toggleSound}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface/75 px-2.5 py-1.5 font-mono text-[10px] text-slate-muted transition-colors hover:border-cyan-accent/45 hover:text-offwhite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-accent print:hidden"
    >
      {enabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
      <span>Sound: {enabled ? "On" : "Off"}</span>
    </button>
  );
}
