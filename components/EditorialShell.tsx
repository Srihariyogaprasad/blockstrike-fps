"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  motion,
  AnimatePresence,
  useScroll,
  useSpring,
  useMotionValue,
  useTransform,
  useReducedMotion,
} from "motion/react";
import { Menu, X, FileText, ArrowUpRight, Clock } from "lucide-react";
import { portfolioData } from "@/data/portfolioData";
import CursorAura from "@/components/CursorAura";
import AuroraAudio from "@/components/AuroraAudio";

const NAV_ITEMS = [
  { label: "Home", href: "/", folio: "01" },
  { label: "Work", href: "/work", folio: "02" },
  { label: "My Story", href: "/my-story", folio: "03" },
  { label: "Contact", href: "/contact", folio: "04" },
];

const FOLIO_MAP: Record<string, string> = {
  "/": "01 / HOME",
  "/work": "02 / WORK",
  "/my-story": "03 / MY STORY",
  "/contact": "04 / CONTACT",
  "/resume": "05 / RESUME",
};

function formatBengaluruClock(date: Date) {
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: portfolioData.personal.timezone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);

  const day = new Intl.DateTimeFormat("en-IN", {
    timeZone: portfolioData.personal.timezone,
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(date);

  return { time, day };
}

export default function EditorialShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const shouldReduceMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [clock, setClock] = useState<{ time: string; day: string } | null>(null);

  // Scroll-progress bar along the top edge
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  // Pointer-reactive ambient gradient orbs behind canvas
  const pointerX = useMotionValue(0.5);
  const pointerY = useMotionValue(0.35);
  const orbX = useSpring(pointerX, { stiffness: 45, damping: 24 });
  const orbY = useSpring(pointerY, { stiffness: 45, damping: 24 });
  const cyanLeft = useTransform(orbX, [0, 1], ["-6%", "14%"]);
  const cyanTop = useTransform(orbY, [0, 1], ["-8%", "16%"]);
  const amberRight = useTransform(orbX, [0, 1], ["12%", "-6%"]);
  const amberBottom = useTransform(orbY, [0, 1], ["10%", "-8%"]);

  useEffect(() => {
    const update = () => setClock(formatBengaluruClock(new Date()));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const onPointerMove = (e: PointerEvent) => {
      if (!window.innerWidth || !window.innerHeight) return;
      pointerX.set(e.clientX / window.innerWidth);
      pointerY.set(e.clientY / window.innerHeight);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [shouldReduceMotion, pointerX, pointerY]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const isRouteActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  const currentFolio =
    FOLIO_MAP[pathname] ??
    (pathname.startsWith("/work")
      ? "02 / WORK"
      : pathname.startsWith("/my-story")
        ? "03 / MY STORY"
        : pathname.startsWith("/contact")
          ? "04 / CONTACT"
          : pathname.startsWith("/resume")
            ? "05 / RESUME"
            : "01 / HOME");

  return (
    <div className="min-h-screen relative isolate flex flex-col bg-navy text-offwhite overflow-x-clip print:bg-white print:text-black">
      <CursorAura />
      {/* Pointer-reactive subtle ambient cyan & amber gradient orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden print:hidden"
      >
        <div className="absolute inset-0 navy-grid opacity-60" />
        <motion.div
          style={shouldReduceMotion ? undefined : { left: cyanLeft, top: cyanTop }}
          className="absolute -top-24 -left-24 w-[420px] h-[420px] sm:w-[560px] sm:h-[560px] rounded-full bg-cyan-accent/[0.08] blur-[120px]"
        />
        <motion.div
          style={
            shouldReduceMotion ? undefined : { right: amberRight, bottom: amberBottom }
          }
          className="absolute -bottom-24 -right-24 w-[380px] h-[380px] sm:w-[500px] sm:h-[500px] rounded-full bg-amber-accent/[0.06] blur-[130px]"
        />
      </div>

      {/* Top Edge Electric Cyan Scroll-Progress Indicator */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: smoothProgress, transformOrigin: "0% 50%" }}
        className="fixed top-0 left-0 right-0 h-[2px] z-[60] bg-gradient-to-r from-cyan-accent via-cyan-hover to-amber-accent print:hidden pointer-events-none"
      />

      {/* Fixed Top Navigation Bar (z-50) */}
      <header className="fixed top-0 left-0 right-0 z-50 print:hidden bg-navy/85 backdrop-blur-md border-b border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4">
          {/* Left: Brand Monogram */}
          <Link
            href="/"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-3 group shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-accent rounded-full pr-1"
          >
            <span className="w-9 h-9 rounded-xl border border-line bg-surface flex items-center justify-center font-mono text-xs font-semibold tracking-tight text-cyan-accent group-hover:border-cyan-accent/60 group-hover:shadow-[0_0_18px_rgba(34,211,238,0.22)] transition-all">
              {portfolioData.personal.monogram}
            </span>
            <span className="hidden sm:flex flex-col leading-none">
              <span className="font-serif text-[15px] font-medium tracking-tight text-offwhite">
                {portfolioData.personal.name}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-muted mt-0.5">
                AIML · FinTech
              </span>
            </span>
          </Link>

          {/* Center: Desktop Route Tabs with springy layoutId indicator */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1 rounded-full border border-line bg-surface/80 shrink-0"
          >
            {NAV_ITEMS.map((item) => {
              const active = isRouteActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium tracking-wide whitespace-nowrap transition-colors ${
                    active ? "text-navy font-semibold" : "text-slate-muted hover:text-offwhite"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="active-nav-indicator"
                      transition={{ type: "spring", stiffness: 400, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-cyan-accent shadow-[0_0_16px_rgba(34,211,238,0.3)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <span
                      className={`hidden lg:inline font-mono text-[9px] ${
                        active ? "text-navy/75" : "text-slate-muted/70"
                      }`}
                    >
                      {item.folio}
                    </span>
                    <span>{item.label}</span>
                  </span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Live Bengaluru Time/Date + Resume Link */}
          <div className="flex items-center gap-3 shrink-0">
            {!pathname.startsWith("/resume") && <AuroraAudio />}
            <div
              aria-label="Live Bengaluru time"
              className="hidden lg:flex items-center gap-2 pr-3 border-r border-line font-mono text-[11px] text-slate-muted tabular-nums whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-amber-soft shrink-0" />
              <div className="flex flex-col leading-tight text-right">
                <span className="text-offwhite font-medium">
                  {clock ? clock.time.toUpperCase() : "--:--:-- --"}
                </span>
                <span className="text-[10px] text-slate-muted uppercase tracking-wider">
                  {clock ? `${clock.day} · BLR` : "Bengaluru, IST"}
                </span>
              </div>
            </div>

            <Link
              href="/resume"
              className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-mono whitespace-nowrap transition-all ${
                pathname.startsWith("/resume")
                  ? "bg-cyan-accent text-navy border-cyan-accent font-semibold"
                  : "bg-surface text-offwhite border-line hover:border-cyan-accent/60 hover:text-cyan-accent"
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Resume</span>
              <ArrowUpRight className="w-3 h-3 opacity-75 shrink-0" />
            </Link>

            {/* Mobile Toggle */}
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-menu"
              className="md:hidden p-2 rounded-full border border-line bg-surface text-offwhite hover:border-cyan-accent transition-colors cursor-pointer"
            >
              {menuOpen ? (
                <X className="w-4 h-4 text-cyan-accent" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence initial={false}>
          {menuOpen && (
            <motion.div
              id="mobile-nav-menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="md:hidden overflow-y-auto max-h-[calc(100dvh-4rem)] border-t border-line bg-surface/98 backdrop-blur-lg shadow-2xl"
            >
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col gap-1.5">
                {NAV_ITEMS.map((item) => {
                  const active = isRouteActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMenuOpen(false)}
                      className={`flex items-center justify-between px-4 py-3 rounded-xl text-sm transition-colors ${
                        active
                          ? "bg-cyan-accent text-navy font-semibold"
                          : "text-slate-muted hover:bg-surface-elevated hover:text-offwhite"
                      }`}
                    >
                      <span>{item.label}</span>
                      <span className="font-mono text-[10px] opacity-80">{item.folio}</span>
                    </Link>
                  );
                })}
                <Link
                  href="/resume"
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center justify-between px-4 py-3 rounded-xl text-sm transition-colors mt-1 border ${
                    pathname.startsWith("/resume")
                      ? "bg-cyan-accent text-navy font-semibold border-cyan-accent"
                      : "text-offwhite border-line hover:border-cyan-accent/50"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5" />
                    Resume
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-75" />
                </Link>
                <div className="mt-2 pt-3 border-t border-line flex items-center justify-between gap-2 px-1 font-mono text-[11px] text-slate-muted tabular-nums">
                  <span className="flex items-center gap-1.5 shrink-0">
                    <Clock className="w-3.5 h-3.5 text-amber-soft" />
                    Bengaluru (IST)
                  </span>
                  <span className="truncate">
                    {clock ? `${clock.day} · ${clock.time.toUpperCase()}` : "Live clock"}
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main Content Slot */}
      <main className="relative z-10 flex-1 w-full pt-20 pb-12 print:pt-0 print:pb-0">
        {children}
      </main>

      {/* Slim Fixed Bottom Status Bar (z-40) */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 print:hidden bg-navy/90 backdrop-blur-md border-t border-line h-9 overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3 sm:gap-4 font-mono text-[10px] uppercase tracking-[0.12em] sm:tracking-[0.14em] text-slate-muted">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-accent shrink-0 shadow-[0_0_8px_#22D3EE]" />
            <span className="truncate whitespace-nowrap">
              {portfolioData.personal.institution} · B.Tech (Hons) · AIML &amp; FinTech
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-offwhite/80 shrink-0 whitespace-nowrap">
            <span>{currentFolio}</span>
          </div>

          <div className="flex items-center gap-4 shrink-0 whitespace-nowrap">
            <a
              href={`mailto:${portfolioData.personal.email}`}
              className="hover:text-cyan-accent transition-colors"
            >
              Email
            </a>
            <a
              href={portfolioData.personal.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-cyan-accent transition-colors hidden sm:inline"
            >
              LinkedIn
            </a>
            <Link href="/resume" className="hover:text-cyan-accent transition-colors hidden sm:inline">
              Resume
            </Link>
            <span className="text-offwhite/80 tabular-nums lg:hidden">
              {clock ? clock.time.toUpperCase() : "IST"}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
