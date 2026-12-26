"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { portfolioData } from "@/data/portfolioData";

const RING_COUNT = 7;

export default function FlipRoleCard() {
  const roles = portfolioData.focusRoles;
  const shouldReduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);

  const total = roles.length;
  const current = roles[index];
  const counterText = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;

  const goNext = () => {
    setDirection(1);
    setIndex((prev) => (prev + 1) % total);
  };

  const goPrev = () => {
    setDirection(-1);
    setIndex((prev) => (prev - 1 + total) % total);
  };

  useEffect(() => {
    if (shouldReduceMotion || isPaused) return;
    const id = window.setInterval(() => {
      setDirection(1);
      setIndex((prev) => (prev + 1) % total);
    }, 4500);
    return () => window.clearInterval(id);
  }, [shouldReduceMotion, isPaused, total]);

  return (
    <div
      className="w-full max-w-md pt-2 select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Label & Counter Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-0.5">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-muted whitespace-nowrap">
          I am a —
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="font-mono text-[11px] tabular-nums text-cyan-accent px-2.5 py-0.5 rounded-full border border-cyan-accent/30 bg-cyan-accent/10 whitespace-nowrap"
            aria-live="polite"
          >
            {counterText}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous role card"
              className="w-7 h-7 rounded-full border border-line bg-surface flex items-center justify-center text-slate-muted hover:text-cyan-accent hover:border-cyan-accent/60 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next role card"
              className="w-7 h-7 rounded-full border border-line bg-surface flex items-center justify-center text-slate-muted hover:text-cyan-accent hover:border-cyan-accent/60 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Stacked Ring-Bound Card Assembly */}
      <div className="relative pt-3 pb-3.5 [perspective:1000px]">
        {/* Cyan Metallic Binder Rings */}
        <div
          aria-hidden="true"
          className="absolute inset-x-5 top-0 z-30 flex items-center justify-around pointer-events-none"
        >
          {Array.from({ length: RING_COUNT }).map((_, i) => (
            <div
              key={i}
              className="w-2.5 h-6 rounded-full border-[2px] border-cyan-accent/80 bg-gradient-to-b from-cyan-accent/50 via-surface-elevated to-navy shadow-[0_0_8px_rgba(34,211,238,0.2)]"
            />
          ))}
        </div>

        {/* Card stage with comfortable mobile min-height so cycling never clips text */}
        <div className="relative min-h-[236px] sm:min-h-[220px]">
          <div
            aria-hidden="true"
            className="absolute inset-x-4 top-2 -bottom-3 rounded-xl bg-navy border border-line/70"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-2 top-1 -bottom-1.5 rounded-xl bg-surface border border-line"
          />

          <div className="relative z-10 h-full [transform-style:preserve-3d]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.button
                key={current.id}
                type="button"
                onClick={goNext}
                aria-label={`Flip card to next focus area. Currently showing ${current.label}`}
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, rotateX: direction > 0 ? -65 : 65 }
                }
                animate={
                  shouldReduceMotion ? { opacity: 1 } : { opacity: 1, rotateX: 0 }
                }
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, rotateX: direction > 0 ? 65 : -65 }
                }
                transition={{
                  duration: shouldReduceMotion ? 0.16 : 0.36,
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{
                  transformOrigin: "50% 0%",
                  backfaceVisibility: "hidden",
                }}
                className="w-full min-h-[236px] sm:min-h-[220px] flex flex-col justify-between gap-3 text-left rounded-xl border border-line bg-gradient-to-br from-surface-elevated to-surface shadow-[0_14px_32px_-16px_rgba(0,0,0,0.75)] px-4 sm:px-5 pt-8 pb-5 cursor-pointer group hover:border-cyan-accent/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-accent"
              >
                {/* Punched Holes */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-5 top-2.5 flex items-center justify-around pointer-events-none"
                >
                  {Array.from({ length: RING_COUNT }).map((_, i) => (
                    <span
                      key={i}
                      className="w-2.5 h-2.5 rounded-full bg-navy border border-line shadow-inner"
                    />
                  ))}
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-serif text-[21px] sm:text-[26px] font-medium tracking-tight text-offwhite leading-tight break-words [overflow-wrap:anywhere]">
                      {current.label}
                    </p>
                    <p className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.12em] text-amber-soft mt-1.5 break-words [overflow-wrap:anywhere]">
                      {current.subtitle}
                    </p>
                  </div>
                  <span className="shrink-0 mt-0.5 p-1.5 rounded-full border border-line bg-navy/70 text-slate-muted group-hover:text-cyan-accent group-hover:border-cyan-accent/50 transition-colors">
                    <RotateCw className="w-3.5 h-3.5" />
                  </span>
                </div>

                <p className="text-xs sm:text-[13px] text-slate-muted leading-relaxed break-words [overflow-wrap:anywhere]">
                  {current.detail}
                </p>
              </motion.button>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Progress Dots */}
      <div className="flex items-center justify-between gap-3 mt-2 px-0.5">
        <div className="flex items-center gap-1.5">
          {roles.map((role, i) => (
            <button
              key={role.id}
              type="button"
              onClick={() => {
                setDirection(i >= index ? 1 : -1);
                setIndex(i);
              }}
              aria-label={`Show ${role.label}`}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                i === index
                  ? "w-6 bg-cyan-accent shadow-[0_0_8px_rgba(34,211,238,0.5)]"
                  : "w-1.5 bg-line hover:bg-slate-muted"
              }`}
            />
          ))}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-muted whitespace-nowrap">
          Click card to flip
        </span>
      </div>
    </div>
  );
}
