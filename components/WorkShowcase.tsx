"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  TrendingUp,
  Database,
  Ship,
  ArrowUpRight,
  X,
  CheckCircle2,
  Users,
  WalletCards,
} from "lucide-react";
import TiltCard3D from "./TiltCard3D";
import { portfolioData, Project } from "@/data/portfolioData";

function getProjectIcon(name: Project["iconName"]) {
  switch (name) {
    case "trending":
      return TrendingUp;
    case "database":
      return Database;
    case "ship":
      return Ship;
    case "wallet":
      return WalletCards;
  }
}

function getStatusClasses(tone: Project["statusTone"]) {
  switch (tone) {
    case "amber":
      return "border-amber-accent/35 bg-amber-accent/10 text-amber-soft";
    case "cyan":
      return "border-cyan-accent/35 bg-cyan-accent/10 text-cyan-accent";
    case "slate":
      return "border-line bg-navy/70 text-offwhite/85";
  }
}

const emptySubscribe = () => () => {};

export default function WorkShowcase() {
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (!selectedProject) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedProject(null);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedProject]);

  return (
    <>
      {/* 3-Column Clean Editorial Project Cards (2-col on tablet, 3-col on lg+) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
        {portfolioData.projects.map((project, idx) => {
          const Icon = getProjectIcon(project.iconName);
          const statusClasses = getStatusClasses(project.statusTone);

          return (
            <motion.div
              key={project.id}
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.44,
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
                <button
                  type="button"
                  onClick={() => setSelectedProject(project)}
                  className="group h-full w-full text-left flex flex-col justify-between p-5 sm:p-7 rounded-2xl border border-line bg-surface hover:border-cyan-accent/55 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-accent"
                >
                  <div className="flex flex-col gap-5">
                    {/* Top Row: Icon + Index */}
                    <div className="flex items-center justify-between gap-3">
                      <span className="w-10 h-10 rounded-xl border border-line bg-navy flex items-center justify-center text-cyan-accent group-hover:border-cyan-accent/50 transition-colors">
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="font-mono text-[11px] tracking-[0.16em] text-slate-muted">
                        0{idx + 1}
                      </span>
                    </div>

                    {/* Status Badge */}
                    <span
                      className={`inline-flex w-fit items-center px-2.5 py-1 rounded-full border font-mono text-[10px] uppercase tracking-[0.1em] ${statusClasses}`}
                    >
                      {project.status}
                    </span>

                    {/* Title & Tagline */}
                    <div>
                      <h2 className="font-serif text-2xl font-medium tracking-tight text-offwhite group-hover:text-cyan-accent transition-colors">
                        {project.title}
                      </h2>
                      <p className="font-mono text-[11px] text-amber-soft mt-1">
                        {project.tagline}
                      </p>
                    </div>

                    {/* Description */}
                    <p className="text-sm text-slate-muted leading-relaxed">
                      {project.description}
                    </p>
                  </div>

                  {/* Footer Tags + Inspect Action */}
                  <div className="pt-5 mt-6 border-t border-line flex flex-col gap-4">
                    <div className="flex flex-wrap gap-1.5">
                      {project.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2.5 py-0.5 rounded-md border border-line bg-navy/75 font-mono text-[10px] text-slate-muted"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em] text-cyan-accent">
                      <span>Inspect Details</span>
                      <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                  </div>
                </button>
              </TiltCard3D>
            </motion.div>
          );
        })}
      </div>

      {/* Leadership Card (GDG RV University) */}
      <section className="mt-16 pt-12 border-t border-line">
        <div className="mb-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent mb-1.5">
            Leadership &amp; Campus Role
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-offwhite">
            GDG <span className="italic text-amber-soft">RV University</span>
          </h2>
        </div>

        {portfolioData.leadership.map((exp) => (
          <motion.article
            key={exp.id}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl border border-line bg-surface p-6 sm:p-8 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
          >
            <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
              <span className="inline-flex w-fit items-center gap-2 px-3 py-1 rounded-full border border-cyan-accent/30 bg-cyan-accent/10 font-mono text-[10px] uppercase tracking-[0.14em] text-cyan-accent">
                <Users className="w-3.5 h-3.5 shrink-0" />
                {exp.location}
              </span>
              <h3 className="font-serif text-2xl sm:text-3xl font-medium text-offwhite leading-tight">
                {exp.role}
              </h3>
              <p className="font-mono text-xs text-amber-soft">{exp.organization}</p>
              <div className="flex flex-wrap gap-2 pt-2">
                {exp.skills.map((skill) => (
                  <span
                    key={skill}
                    className="px-2.5 py-1 rounded-md border border-line bg-navy/75 font-mono text-[10px] text-slate-muted"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 min-w-0 rounded-xl border border-line bg-navy/60 p-5 sm:p-6">
              <h4 className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-muted mb-4">
                Key Responsibilities
              </h4>
              <ul className="flex flex-col gap-3.5">
                {exp.description.map((line, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 text-sm text-offwhite/90 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-cyan-accent shrink-0 mt-0.5" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.article>
        ))}
      </section>

      {/* Project Detail Drawer (Portal z-[60]) */}
      {isClient &&
        createPortal(
          <AnimatePresence>
            {selectedProject && (
              <div
                className="fixed inset-0 z-[60] flex items-center justify-end sm:p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="project-drawer-title"
              >
                <motion.button
                  type="button"
                  aria-label="Close project details"
                  onClick={() => setSelectedProject(null)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="absolute inset-0 bg-black/65 backdrop-blur-xs cursor-pointer"
                />

                <motion.div
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 32 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 w-full max-w-xl h-[100dvh] sm:h-auto sm:max-h-[88vh] overflow-y-auto bg-surface border-l sm:border border-line sm:rounded-2xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.85)] flex flex-col"
                >
                  <div className="sticky top-0 z-10 bg-surface/95 backdrop-blur-md px-6 sm:px-8 py-5 border-b border-line flex items-center justify-between gap-4">
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full border font-mono text-[10px] uppercase tracking-[0.12em] ${getStatusClasses(
                        selectedProject.statusTone
                      )}`}
                    >
                      {selectedProject.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedProject(null)}
                      aria-label="Close drawer"
                      className="p-2 rounded-full border border-line bg-navy text-slate-muted hover:text-cyan-accent hover:border-cyan-accent transition-colors shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-6 sm:p-8 flex flex-col gap-6">
                    <div>
                      <h2
                        id="project-drawer-title"
                        className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-offwhite"
                      >
                        {selectedProject.title}
                      </h2>
                      <p className="font-mono text-xs text-amber-soft mt-1.5">
                        {selectedProject.tagline}
                      </p>
                      <p className="text-sm sm:text-base text-slate-muted leading-relaxed mt-4">
                        {selectedProject.description}
                      </p>
                    </div>

                    <div className="p-5 rounded-xl border border-line bg-navy/70">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-accent mb-3">
                        Verified Scope
                      </h3>
                      <ul className="flex flex-col gap-3">
                        {selectedProject.highlights.map((item, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2.5 text-sm text-offwhite/90 leading-relaxed"
                          >
                            <CheckCircle2 className="w-4 h-4 text-cyan-accent shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-muted mb-3">
                        Focus Areas &amp; Technologies
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {selectedProject.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-3 py-1 rounded-full border border-line bg-navy text-xs font-mono text-offwhite/85"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="pt-5 border-t border-line flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSelectedProject(null)}
                        className="px-5 py-2 rounded-full bg-cyan-accent hover:bg-cyan-hover text-navy font-mono text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
