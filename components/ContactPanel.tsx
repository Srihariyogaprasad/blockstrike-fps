"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Mail, MapPin, Copy, Check, ArrowUpRight, Send } from "lucide-react";
import { portfolioData } from "@/data/portfolioData";

export default function ContactPanel() {
  const shouldReduceMotion = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formData, setFormData] = useState({ name: "", email: "", message: "" });

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(portfolioData.personal.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) return;
    setSubmitted(true);
  };

  const mailtoHref = `mailto:${portfolioData.personal.email}?subject=${encodeURIComponent(
    `Portfolio inquiry from ${formData.name || "Visitor"}`
  )}&body=${encodeURIComponent(formData.message)}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
      {/* Left: Direct Channels */}
      <motion.div
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="lg:col-span-5 min-w-0 flex flex-col gap-6 rounded-2xl border border-line bg-surface p-5 sm:p-8 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-center justify-between pb-4 border-b border-line font-mono text-[11px] uppercase tracking-[0.16em] text-cyan-accent">
          <span>Direct Channel</span>
          <Mail className="w-4 h-4 text-cyan-accent" />
        </div>

        <p className="text-sm sm:text-[15px] text-slate-muted leading-relaxed">
          Reach out via Email or LinkedIn to connect on AIML learning, FinTech ideas, student tech initiatives, or coursework collaborations.
        </p>

        {/* Copyable Email Box */}
        <div className="flex flex-col gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-muted">
            Email Address
          </span>
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-line bg-navy">
            <span className="font-mono text-xs sm:text-sm text-offwhite select-all truncate">
              {portfolioData.personal.email}
            </span>
            <button
              type="button"
              onClick={handleCopyEmail}
              aria-label="Copy email address"
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-line bg-surface font-mono text-[10px] uppercase tracking-[0.12em] text-offwhite hover:border-cyan-accent hover:text-cyan-accent transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-cyan-accent" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Location */}
        <div className="flex items-center gap-2 text-sm text-slate-muted">
          <MapPin className="w-4 h-4 text-amber-soft shrink-0" />
          <span>
            {portfolioData.personal.institution} · {portfolioData.personal.location}
          </span>
        </div>

        {/* Profiles (Email & LinkedIn only — no GitHub link) */}
        <div className="pt-4 border-t border-line flex flex-wrap gap-3">
          <a
            href={`mailto:${portfolioData.personal.email}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-cyan-accent hover:bg-cyan-hover font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-navy transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Email</span>
          </a>
          <a
            href={portfolioData.personal.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-line bg-navy font-mono text-[11px] uppercase tracking-[0.12em] text-offwhite hover:border-cyan-accent hover:text-cyan-accent transition-colors"
          >
            <span>LinkedIn</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </motion.div>

      {/* Right: Correspondence Form */}
      <motion.div
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        className="lg:col-span-7 min-w-0 rounded-2xl border border-line bg-surface p-5 sm:p-8 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]"
      >
        {submitted ? (
          <div className="py-12 flex flex-col items-center text-center gap-4">
            <div className="w-12 h-12 rounded-full border border-cyan-accent/40 bg-cyan-accent/10 flex items-center justify-center text-cyan-accent">
              <Check className="w-5 h-5" />
            </div>
            <h2 className="font-serif text-3xl font-medium text-offwhite">Draft Ready</h2>
            <p className="text-sm text-slate-muted max-w-md leading-relaxed">
              This portfolio form runs client-side only — no server message was sent. You can open your mail client directly with the pre-filled note below, or copy my email address.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <a
                href={mailtoHref}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-cyan-accent hover:bg-cyan-hover text-navy font-mono text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Open Mail Client</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setFormData({ name: "", email: "", message: "" });
                }}
                className="px-5 py-2.5 rounded-full border border-line bg-navy font-mono text-[11px] uppercase tracking-[0.14em] text-offwhite hover:border-cyan-accent transition-colors cursor-pointer"
              >
                Write Another
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div className="flex items-center justify-between pb-4 border-b border-line font-mono text-[11px] uppercase tracking-[0.16em] text-slate-muted">
              <span>Write a Note</span>
              <Send className="w-3.5 h-3.5 text-amber-soft" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="contact-name"
                  className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-muted"
                >
                  Your Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Your full name"
                  className="px-3.5 py-2.5 rounded-xl border border-line bg-navy text-sm text-offwhite placeholder:text-slate-muted/60 focus:outline-none focus:border-cyan-accent transition-colors"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="contact-email"
                  className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-muted"
                >
                  Your Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="you@domain.com"
                  className="px-3.5 py-2.5 rounded-xl border border-line bg-navy text-sm text-offwhite placeholder:text-slate-muted/60 focus:outline-none focus:border-cyan-accent transition-colors"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="contact-message"
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-muted"
              >
                Message
              </label>
              <textarea
                id="contact-message"
                rows={5}
                required
                value={formData.message}
                onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                placeholder="Share details about a project, coursework idea, or collaboration..."
                className="px-3.5 py-2.5 rounded-xl border border-line bg-navy text-sm text-offwhite placeholder:text-slate-muted/60 focus:outline-none focus:border-cyan-accent transition-colors resize-none"
              />
            </div>

            <motion.button
              type="submit"
              whileHover={shouldReduceMotion ? undefined : { y: -1 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
              transition={{ type: "spring", stiffness: 420, damping: 24 }}
              className="mt-1 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-cyan-accent hover:bg-cyan-hover text-navy font-mono text-[11px] font-semibold uppercase tracking-[0.16em] transition-colors shadow-[0_0_24px_rgba(34,211,238,0.22)] cursor-pointer"
            >
              <span>Prepare Note</span>
              <Send className="w-3.5 h-3.5" />
            </motion.button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
