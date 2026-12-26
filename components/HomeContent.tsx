"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BookOpen, Compass, FileText, Mail } from "lucide-react";
import FlipRoleCard from "./FlipRoleCard";
import MemojiStage from "./MemojiStage";
import TiltCard3D from "./TiltCard3D";
import { portfolioData } from "@/data/portfolioData";

const DIRECTORY_ITEMS = [
  {
    index: "01",
    title: "Projects",
    href: "/work",
    icon: Compass,
    description:
      "Percentage AI (prototype in progress), fetchyourjob.com (MySQL DBMS project), and Pivot Point (pitched logistics concept).",
    cta: "View projects",
  },
  {
    index: "02",
    title: "My Story",
    href: "/my-story",
    icon: BookOpen,
    description:
      "Second-year B.Tech (Honors) at RV University (AIML major, FinTech minor), GDG Assistant Lead, and 3X RV Hackathon 2026.",
    cta: "Read chapters",
  },
  {
    index: "03",
    title: "Contact",
    href: "/contact",
    icon: Mail,
    description:
      "Direct contact via Email and LinkedIn from Bengaluru, India.",
    cta: "Get in touch",
  },
];

export default function HomeContent() {
  const shouldReduceMotion = useReducedMotion();

  const itemVariants = {
    hidden: shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 18 },
    show: (delay: number) => ({
      opacity: 1,
      y: 0,
      transition: { duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] as const },
    }),
  };

  return (
    <div className="w-full">
      {/* Primary Hero Band */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-14 sm:pt-12 sm:pb-20">
        {/* Top Meta Rule */}
        <motion.div
          variants={itemVariants}
          initial="hidden"
          animate="show"
          custom={0}
          className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-10 border-b border-line font-mono text-[11px] uppercase tracking-[0.16em] text-slate-muted"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-cyan-accent shadow-[0_0_10px_#22D3EE] shrink-0" />
            <span>{portfolioData.personal.degree}</span>
          </div>
          <span>{portfolioData.personal.institution}</span>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Column: Staggered H1, Bio, Flip Card, CTAs */}
          <div className="lg:col-span-7 flex flex-col items-start gap-5 min-w-0">
            <motion.p
              variants={itemVariants}
              initial="hidden"
              animate="show"
              custom={0.06}
              className="font-mono text-[11px] uppercase tracking-[0.18em] text-amber-soft font-medium"
            >
              AIML Major · FinTech Minor · GDG Assistant Lead
            </motion.p>

            <motion.h1
              variants={itemVariants}
              initial="hidden"
              animate="show"
              custom={0.12}
              className="font-serif text-[40px] sm:text-6xl xl:text-[72px] font-medium tracking-[-0.025em] leading-[1.04] text-offwhite break-words"
            >
              {portfolioData.personal.name}
            </motion.h1>

            <motion.p
              variants={itemVariants}
              initial="hidden"
              animate="show"
              custom={0.18}
              className="text-base sm:text-[17px] text-slate-muted leading-relaxed max-w-xl"
            >
              {portfolioData.personal.bio}
            </motion.p>

            <motion.div
              variants={itemVariants}
              initial="hidden"
              animate="show"
              custom={0.24}
              className="w-full"
            >
              <FlipRoleCard />
            </motion.div>

            {/* Action CTAs */}
            <motion.div
              variants={itemVariants}
              initial="hidden"
              animate="show"
              custom={0.3}
              className="flex flex-wrap items-center gap-3 pt-2"
            >
              <motion.div
                whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.02 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
              >
                <Link
                  href="/work"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-cyan-accent hover:bg-cyan-hover text-navy text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors shadow-[0_0_24px_rgba(34,211,238,0.28)]"
                >
                  <span>Explore Work</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </motion.div>

              <motion.div
                whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
              >
                <Link
                  href="/my-story"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-line bg-surface hover:border-cyan-accent/60 text-offwhite hover:text-cyan-accent text-xs font-mono uppercase tracking-[0.14em] transition-colors"
                >
                  <span>My Story</span>
                </Link>
              </motion.div>

              <Link
                href="/resume"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono uppercase tracking-[0.14em] text-slate-muted hover:text-cyan-accent transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Resume</span>
              </Link>
            </motion.div>
          </div>

          {/* Right Column: Animated Memoji-inspired greeting stage */}
          <div className="lg:col-span-5 min-w-0">
            <MemojiStage />
          </div>
        </div>
      </section>

      {/* Directory Index Band */}
      <section className="border-t border-line bg-surface/35">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent mb-2">
                Directory
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-offwhite">
                Explore the <span className="italic text-amber-soft">portfolio</span>
              </h2>
            </div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-muted">
              03 Sections · Verified Info
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {DIRECTORY_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.href}
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{
                    duration: 0.42,
                    delay: idx * 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="h-full"
                >
                  <TiltCard3D
                    maxTilt={5}
                    wrapperClassName="h-full"
                    className="h-full rounded-2xl"
                  >
                    <Link
                      href={item.href}
                      className="group h-full flex flex-col justify-between p-6 sm:p-7 rounded-2xl border border-line bg-surface hover:border-cyan-accent/50 shadow-[0_14px_34px_-22px_rgba(0,0,0,0.75)] transition-colors"
                    >
                      <div>
                        <div className="flex items-center justify-between pb-4 mb-5 border-b border-line">
                          <span className="font-mono text-[11px] tracking-[0.16em] text-amber-soft">
                            {item.index}
                          </span>
                          <Icon className="w-4 h-4 text-slate-muted group-hover:text-cyan-accent transition-colors" />
                        </div>
                        <h3 className="font-serif text-2xl font-medium tracking-tight text-offwhite mb-2 group-hover:text-cyan-accent transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-sm text-slate-muted leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-6 mt-6 border-t border-line font-mono text-[11px] uppercase tracking-[0.14em] text-slate-muted group-hover:text-cyan-accent transition-colors">
                        <span>{item.cta}</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                      </div>
                    </Link>
                  </TiltCard3D>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
