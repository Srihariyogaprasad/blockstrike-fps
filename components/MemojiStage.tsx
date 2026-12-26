"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";

type GreetingPhase = "wave" | "smile" | "idle";

const WAVE_IMAGE = "/memoji-wave.png";
const REACT_IMAGE = "/memoji-react.png";

function FallbackCharacter({
  phase,
  reduceMotion,
}: {
  phase: GreetingPhase;
  reduceMotion: boolean;
}) {
  return (
    <svg
      viewBox="0 0 320 360"
      role="img"
      aria-label="Illustrated portrait of Srihari waving"
      className="h-full w-full overflow-visible drop-shadow-[0_22px_28px_rgba(0,0,0,0.38)]"
    >
      <defs>
        <linearGradient id="memoji-skin" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#F4C7A2" />
          <stop offset="0.56" stopColor="#D99A70" />
          <stop offset="1" stopColor="#B97657" />
        </linearGradient>
        <linearGradient id="memoji-hair" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#25314A" />
          <stop offset="1" stopColor="#101522" />
        </linearGradient>
        <linearGradient id="memoji-shirt" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#334C68" />
          <stop offset="1" stopColor="#17263C" />
        </linearGradient>
        <radialGradient id="memoji-cheek">
          <stop offset="0" stopColor="#D97763" stopOpacity="0.42" />
          <stop offset="1" stopColor="#D97763" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="160" cy="337" rx="96" ry="15" fill="#050914" opacity="0.52" />

      {/* Shirt and shoulders */}
      <path
        d="M72 342c4-57 28-89 72-102l16 15 17-15c46 12 69 45 72 102H72Z"
        fill="url(#memoji-shirt)"
        stroke="#91A8C2"
        strokeOpacity="0.24"
        strokeWidth="2"
      />
      <path d="m127 243 33 27 34-27-9-18h-50l-8 18Z" fill="#D99A70" />
      <path d="m129 244 31 27 31-27-12-10h-38l-12 10Z" fill="#EAF4FF" opacity="0.88" />
      <path d="m160 272 16 70h-32l16-70Z" fill="#223651" opacity="0.88" />

      {/* Raised arm and hand */}
      <motion.g
        style={{ originX: "72%", originY: "69%" }}
        animate={
          reduceMotion
            ? { rotate: 0 }
            : phase === "wave"
              ? { rotate: [0, -14, 10, -11, 7, 0] }
              : phase === "smile"
                ? { rotate: [0, -4, 0] }
                : { rotate: 0 }
        }
        transition={
          phase === "wave"
            ? { duration: 0.9, ease: "easeInOut" }
            : { duration: 0.34, ease: "easeOut" }
        }
      >
        <path
          d="M222 261c18-19 29-40 29-67v-36"
          fill="none"
          stroke="#B97657"
          strokeLinecap="round"
          strokeWidth="29"
        />
        <path
          d="M222 261c18-19 29-40 29-67v-36"
          fill="none"
          stroke="#F2C4A0"
          strokeLinecap="round"
          strokeWidth="23"
        />
        <path
          d="M238 157c-3-12-1-26 2-35 2-6 8-6 10 0l3 12 4-24c1-7 8-7 10 0l2 20 4-15c2-6 8-4 9 2l1 20 4-8c3-5 9-2 8 4l-4 24c-2 12-11 18-24 17-15-1-25-7-29-17Z"
          fill="url(#memoji-skin)"
          stroke="#A9684F"
          strokeOpacity="0.52"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </motion.g>

      {/* Neck and ears */}
      <ellipse cx="108" cy="150" rx="15" ry="23" fill="#C78560" />
      <ellipse cx="211" cy="150" rx="15" ry="23" fill="#C78560" />

      {/* Face */}
      <motion.g
        style={{ originX: "50%", originY: "50%" }}
        animate={
          reduceMotion
            ? { y: 0, rotate: 0 }
            : phase === "smile"
              ? { y: [0, 5, 0], rotate: [0, 2, 0] }
              : { y: 0, rotate: 0 }
        }
        transition={{ duration: 0.42, ease: "easeInOut" }}
      >
        <path
          d="M111 116c0-45 19-70 49-70 34 0 51 27 51 70v38c0 45-23 73-51 73s-49-28-49-73v-38Z"
          fill="url(#memoji-skin)"
          stroke="#A9684F"
          strokeOpacity="0.44"
          strokeWidth="2"
        />

        {/* Hairline, crown, and side shape */}
        <path
          d="M108 128c-8-23-7-50 1-68 8-19 26-31 49-32 11-16 36-18 49-5 19 0 34 12 39 29 10 29 3 57-1 71-5-18-13-30-25-39-21 12-49 17-77 12-11 9-24 19-35 32Z"
          fill="url(#memoji-hair)"
          stroke="#0D1422"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M130 67c18-20 44-27 68-19"
          fill="none"
          stroke="#64758D"
          strokeLinecap="round"
          strokeOpacity="0.38"
          strokeWidth="5"
        />

        {/* Brows and eyes */}
        <path d="M126 125c8-6 18-7 26-2" fill="none" stroke="#49352F" strokeLinecap="round" strokeWidth="4" />
        <path d="M169 123c8-5 17-4 24 2" fill="none" stroke="#49352F" strokeLinecap="round" strokeWidth="4" />
        <ellipse cx="140" cy="139" rx="4.5" ry="5.5" fill="#24242B" />
        <ellipse cx="180" cy="139" rx="4.5" ry="5.5" fill="#24242B" />
        <circle cx="141.5" cy="137.5" r="1.4" fill="#FFF8EE" />
        <circle cx="181.5" cy="137.5" r="1.4" fill="#FFF8EE" />
        <ellipse cx="127" cy="157" rx="14" ry="9" fill="url(#memoji-cheek)" />
        <ellipse cx="193" cy="157" rx="14" ry="9" fill="url(#memoji-cheek)" />
        <path d="M158 141c-2 10-5 19-5 23 3 3 7 4 12 2" fill="none" stroke="#A9684F" strokeLinecap="round" strokeWidth="2.5" />
        <path d="M143 177c10 12 25 13 36 0" fill="none" stroke="#6E3E3A" strokeLinecap="round" strokeWidth="4" />
        <path d="M148 180c7 4 17 4 24 0" fill="none" stroke="#FFF2E8" strokeLinecap="round" strokeWidth="2.2" />
      </motion.g>
    </svg>
  );
}

export default function MemojiStage() {
  const stageRef = useRef<HTMLButtonElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const [phase, setPhase] = useState<GreetingPhase>("wave");
  const [greetingVisible, setGreetingVisible] = useState(true);
  const [greetingRun, setGreetingRun] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [reactRequested, setReactRequested] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const reactionTimer = useRef<number | null>(null);

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, { stiffness: 300, damping: 27 });
  const springY = useSpring(pointerY, { stiffness: 300, damping: 27 });
  const rotateX = useTransform(springY, [-0.5, 0.5], [9, -9]);
  const rotateY = useTransform(springX, [-0.5, 0.5], [-9, 9]);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const smileTimer = window.setTimeout(() => setPhase("smile"), 820);
    const idleTimer = window.setTimeout(() => setPhase("idle"), 1680);
    const hideBubbleTimer = window.setTimeout(() => setGreetingVisible(false), 2900);

    return () => {
      window.clearTimeout(smileTimer);
      window.clearTimeout(idleTimer);
      window.clearTimeout(hideBubbleTimer);
    };
  }, [greetingRun, shouldReduceMotion]);

  useEffect(
    () => () => {
      if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current);
    },
    []
  );

  const replayGreeting = () => {
    setPhase("wave");
    setGreetingVisible(true);
    setGreetingRun((run) => run + 1);
    setReactRequested(true);
    if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current);
    reactionTimer.current = window.setTimeout(() => setReactRequested(false), 900);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (shouldReduceMotion || !stageRef.current) return;
    const bounds = stageRef.current.getBoundingClientRect();
    pointerX.set((event.clientX - bounds.left) / bounds.width - 0.5);
    pointerY.set((event.clientY - bounds.top) / bounds.height - 0.5);
  };

  const handlePointerLeave = () => {
    setIsHovered(false);
    pointerX.set(0);
    pointerY.set(0);
  };

  const imageSrc = isHovered || reactRequested || phase === "smile" ? REACT_IMAGE : WAVE_IMAGE;
  const showImage = !failedImages[imageSrc];

  return (
    <div className="w-full max-w-md mx-auto lg:ml-auto lg:mr-0 [perspective:1200px]">
      <motion.button
        ref={stageRef}
        type="button"
        aria-label="Replay Srihari's greeting"
        onPointerMove={handlePointerMove}
        onPointerEnter={() => {
          setIsHovered(true);
          replayGreeting();
        }}
        onPointerLeave={handlePointerLeave}
        onClick={replayGreeting}
        style={
          shouldReduceMotion
            ? undefined
            : { rotateX, rotateY, transformStyle: "preserve-3d" }
        }
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.58, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="group relative block w-full overflow-hidden rounded-[1.7rem] border border-line bg-[#101827] text-left shadow-[0_30px_70px_-28px_rgba(0,0,0,0.78)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-accent focus-visible:ring-offset-4 focus-visible:ring-offset-navy"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              "radial-gradient(ellipse at 52% 40%, rgba(34,211,238,0.15), transparent 46%), radial-gradient(ellipse at 90% 12%, rgba(245,158,11,0.12), transparent 34%)",
          }}
        />
        <div aria-hidden="true" className="absolute inset-0 navy-grid opacity-30" />
        <div aria-hidden="true" className="absolute inset-x-7 top-0 h-px bg-gradient-to-r from-transparent via-cyan-accent/70 to-transparent" />

        <div className="relative z-10 flex items-center justify-between gap-3 px-5 sm:px-6 pt-5 sm:pt-6">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-cyan-accent shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-accent">
              A little hello
            </span>
          </div>
          <span className="rounded-full border border-line bg-navy/60 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-muted">
            Tap to replay
          </span>
        </div>

        <div className="relative h-[320px] sm:h-[360px]">
          <div
            aria-hidden="true"
            className="absolute left-1/2 top-[48%] h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-accent/10"
          />
          <div
            aria-hidden="true"
            className="absolute left-1/2 top-[48%] h-48 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-accent/10"
          />
          <div
            aria-hidden="true"
            className="absolute bottom-4 left-1/2 h-7 w-52 -translate-x-1/2 rounded-[50%] bg-cyan-accent/10 blur-xl"
          />

          <AnimateCharacter
            phase={phase}
            greetingRun={greetingRun}
            shouldReduceMotion={Boolean(shouldReduceMotion)}
          >
            {showImage ? (
              <Image
                src={imageSrc}
                alt=""
                fill
                priority
                sizes="(max-width: 1024px) 90vw, 400px"
                onError={() => setFailedImages((failed) => ({ ...failed, [imageSrc]: true }))}
                className="object-contain object-bottom"
              />
            ) : (
              <FallbackCharacter
                phase={phase}
                reduceMotion={Boolean(shouldReduceMotion)}
              />
            )}
          </AnimateCharacter>

          <div className="pointer-events-none absolute inset-x-4 top-3 z-20 flex justify-end sm:inset-x-6 sm:top-5">
            <AnimatePresence>
              {greetingVisible && (
                <motion.div
                  key="greeting"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 9, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -5, scale: 0.96 }}
                  transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: "easeOut" }}
                  className="relative rounded-2xl rounded-br-md border border-white/70 bg-white px-4 py-2.5 font-serif text-xl font-semibold tracking-tight text-[#172033] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.7)]"
                >
                  Hi! 👋
                  <span aria-hidden="true" className="absolute -bottom-1.5 right-3 h-3 w-3 rotate-45 border-b border-r border-white/70 bg-white" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between gap-3 border-t border-white/[0.07] bg-navy/40 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="truncate font-serif text-lg font-medium tracking-tight text-offwhite">
              Srihari Yogaprasad
            </p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-muted">
              Bengaluru, India
            </p>
          </div>
          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-muted/70">
            Hello <span className="text-cyan-accent">01</span>
          </span>
        </div>
      </motion.button>
    </div>
  );
}

function AnimateCharacter({
  children,
  phase,
  greetingRun,
  shouldReduceMotion,
}: {
  children: React.ReactNode;
  phase: GreetingPhase;
  greetingRun: number;
  shouldReduceMotion: boolean;
}) {
  const motionState = shouldReduceMotion
    ? { y: 0, rotate: 0, scale: 1 }
    : phase === "wave"
      ? { y: [0, -5, 0, -3, 0], rotate: [0, -1.2, 1, -0.6, 0], scale: 1 }
      : phase === "smile"
        ? { y: [0, 5, 0], rotate: [0, 1.2, 0], scale: [1, 1.015, 1] }
        : { y: [0, -2, 0], rotate: 0, scale: 1 };

  return (
    <motion.div
      key={greetingRun}
      aria-hidden="true"
      animate={motionState}
      transition={{
        duration: phase === "wave" ? 0.95 : phase === "smile" ? 0.46 : 2.8,
        ease: phase === "idle" ? "easeInOut" : "easeOut",
        repeat: phase === "idle" && !shouldReduceMotion ? Infinity : 0,
      }}
      className="absolute inset-x-5 bottom-0 top-1 sm:inset-x-7"
      style={shouldReduceMotion ? undefined : { transform: "translateZ(28px)" }}
    >
      {children}
    </motion.div>
  );
}
