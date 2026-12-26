"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { GraduationCap, Users, Sparkles, Compass, CheckCircle2 } from "lucide-react";
import { portfolioData, StoryChapter } from "@/data/portfolioData";

function getChapterIcon(type: StoryChapter["type"]) {
  switch (type) {
    case "education":
      return GraduationCap;
    case "leadership":
      return Users;
    case "hackathon":
      return Sparkles;
    case "projects":
      return Compass;
  }
}

export default function StoryChapters() {
  const chapters = portfolioData.storyChapters;
  const shouldReduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const chapterRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const elements = chapterRefs.current.filter(Boolean) as HTMLElement[];
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          const idx = Number(visible[0].target.getAttribute("data-chapter-index"));
          if (!Number.isNaN(idx)) {
            setActiveIndex(idx);
          }
        }
      },
      {
        rootMargin: "-25% 0px -45% 0px",
        threshold: [0.2, 0.5, 0.8],
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const activeChapter = chapters[activeIndex];
  const total = chapters.length;
  const progressPct = ((activeIndex + 1) / total) * 100;

  const jumpToChapter = (idx: number) => {
    setActiveIndex(idx);
    const target = chapterRefs.current[idx];
    if (target) {
      target.scrollIntoView({
        behavior: shouldReduceMotion ? "auto" : "smooth",
        block: "center",
      });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
      {/* Left Sticky Chapter Indicator */}
      <aside className="lg:col-span-5 lg:sticky lg:top-24 min-w-0 flex flex-col gap-6 p-5 sm:p-8 rounded-2xl border border-line bg-surface shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
        <div className="flex items-center justify-between border-b border-line pb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-muted">
          <span>Chapter Indicator</span>
          <span
            className="tabular-nums text-cyan-accent font-medium"
            aria-live="polite"
          >
            {activeChapter.index} / {String(total).padStart(2, "0")}
          </span>
        </div>

        {/* Animated Large Indicator */}
        <div className="min-h-[124px] sm:min-h-[144px] flex flex-col justify-center [perspective:900px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeChapter.id}
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, rotateX: -48, y: 14 }
              }
              animate={
                shouldReduceMotion ? { opacity: 1 } : { opacity: 1, rotateX: 0, y: 0 }
              }
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, rotateX: 48, y: -14 }
              }
              transition={{
                duration: shouldReduceMotion ? 0.16 : 0.36,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ transformOrigin: "50% 50%" }}
            >
              <span className="block font-mono text-[11px] uppercase tracking-[0.18em] text-amber-soft mb-2">
                {activeChapter.periodLabel} · {activeChapter.eyebrow}
              </span>
              <div className="font-serif text-5xl sm:text-7xl xl:text-8xl font-medium tracking-[-0.04em] leading-none text-offwhite tabular-nums">
                {activeChapter.displayYear}
              </div>
              <p className="font-serif italic text-lg text-cyan-accent mt-3">
                {activeChapter.title}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Cyan Progress Bar */}
        <div className="w-full h-[2px] bg-line rounded-full relative overflow-hidden">
          <motion.div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-cyan-accent to-amber-accent"
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          />
        </div>

        {/* Chapter Navigation Buttons */}
        <nav aria-label="Story chapters" className="flex flex-col gap-1.5">
          {chapters.map((ch, idx) => {
            const isActive = idx === activeIndex;
            return (
              <motion.button
                key={ch.id}
                type="button"
                aria-current={isActive ? "true" : undefined}
                onClick={() => jumpToChapter(idx)}
                whileHover={shouldReduceMotion ? undefined : { x: 3 }}
                transition={{ type: "spring", stiffness: 400, damping: 28 }}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                  isActive
                    ? "bg-cyan-accent text-navy font-semibold shadow-[0_0_18px_rgba(34,211,238,0.22)]"
                    : "text-slate-muted hover:bg-surface-elevated hover:text-offwhite"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-mono text-[10px] tabular-nums shrink-0 ${
                      isActive ? "text-navy/75" : "text-slate-muted"
                    }`}
                  >
                    {ch.index}
                  </span>
                  <span className="text-xs sm:text-[13px] truncate">{ch.title}</span>
                </span>
                <span
                  className={`font-mono text-[10px] shrink-0 ${
                    isActive ? "text-navy/80" : "text-amber-soft/85"
                  }`}
                >
                  {ch.displayYear}
                </span>
              </motion.button>
            );
          })}
        </nav>
      </aside>

      {/* Right Column: Chapter Cards */}
      <div className="lg:col-span-7 min-w-0 flex flex-col gap-6">
        {chapters.map((chapter, idx) => {
          const Icon = getChapterIcon(chapter.type);
          const isActive = idx === activeIndex;
          return (
            <motion.article
              key={chapter.id}
              ref={(el) => {
                chapterRefs.current[idx] = el;
              }}
              data-chapter-index={idx}
              onClick={() => setActiveIndex(idx)}
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className={`scroll-mt-24 rounded-2xl border p-5 sm:p-8 transition-all cursor-pointer ${
                isActive
                  ? "bg-surface border-cyan-accent/50 shadow-[0_18px_42px_-24px_rgba(34,211,238,0.18)]"
                  : "bg-surface/75 border-line hover:border-line-subtle"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg border border-cyan-accent/30 bg-cyan-accent/10 flex items-center justify-center text-cyan-accent">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-amber-soft font-medium">
                    Chapter {chapter.index} · {chapter.eyebrow}
                  </span>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-slate-muted">
                  {chapter.periodLabel}
                </span>
              </div>

              <h2 className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-offwhite">
                {chapter.title}
              </h2>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-cyan-accent mt-1.5">
                {chapter.institution}
              </p>

              <p className="text-sm sm:text-[15px] text-slate-muted leading-relaxed mt-4">
                {chapter.summary}
              </p>

              <ul className="mt-5 flex flex-col gap-2.5 pt-4 border-t border-line">
                {chapter.highlights.map((item, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 text-sm text-offwhite/90 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-cyan-accent shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-line">
                {chapter.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-md border border-line bg-navy/80 font-mono text-[10px] text-slate-muted"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </motion.article>
          );
        })}
      </div>
    </div>
  );
}
