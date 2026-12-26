"use client";

import Link from "next/link";
import {
  Printer,
  ArrowLeft,
  Mail,
  MapPin,
  ArrowUpRight,
  GraduationCap,
  Users,
  Database,
  Layers,
  Sparkles,
} from "lucide-react";
import { portfolioData } from "@/data/portfolioData";

export default function ResumePage() {
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 sm:pt-12 sm:pb-20 print:max-w-none print:p-0">
      <div className="max-w-4xl mx-auto">
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-8 border-b border-line print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-muted hover:text-cyan-accent transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-accent hover:bg-cyan-hover text-navy font-mono text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>

        {/* Printable Resume Sheet (Midnight Navy on screen, clean black-on-white in print) */}
        <article className="rounded-2xl border border-line bg-surface p-5 sm:p-10 shadow-[0_24px_56px_-28px_rgba(0,0,0,0.85)] flex flex-col gap-7 sm:gap-8 print:rounded-none print:border-none print:shadow-none print:p-0 print:bg-white print:text-black">
          {/* Header */}
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-line print:border-gray-300">
            <div className="flex flex-col gap-1.5">
              <h1 className="font-serif text-[32px] sm:text-4xl md:text-5xl font-medium leading-[1.08] tracking-tight text-offwhite print:text-black break-words">
                {portfolioData.personal.name}
              </h1>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-cyan-accent print:text-gray-700 font-medium">
                {portfolioData.personal.degree} · {portfolioData.personal.institution}
              </p>
            </div>
            <div className="flex flex-col gap-1 font-mono text-xs text-slate-muted print:text-gray-700 sm:text-right">
              <span className="inline-flex items-center sm:justify-end gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-soft print:text-gray-700 shrink-0" />
                {portfolioData.personal.location}
              </span>
              <span className="inline-flex items-center sm:justify-end gap-1.5 break-all">
                <Mail className="w-3.5 h-3.5 text-amber-soft print:text-gray-700 shrink-0" />
                {portfolioData.personal.email}
              </span>
              <a
                href={portfolioData.personal.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center sm:justify-end gap-1 hover:text-cyan-accent print:text-gray-700 transition-colors"
              >
                <span>LinkedIn</span>
                <ArrowUpRight className="w-3 h-3 text-amber-soft print:text-gray-700 shrink-0" />
              </a>
            </div>
          </header>

          {/* Summary */}
          <p className="text-sm text-slate-muted print:text-gray-800 leading-relaxed">
            {portfolioData.personal.bio}
          </p>

          {/* Education */}
          <section className="flex flex-col gap-3 print:break-inside-avoid">
            <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent print:text-black font-medium border-b border-line print:border-gray-300 pb-2">
              <GraduationCap className="w-3.5 h-3.5" />
              Education
            </h2>
            <div className="flex flex-col gap-1.5 pt-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-serif text-xl font-medium text-offwhite print:text-black">
                  {portfolioData.personal.degree}
                </h3>
                <span className="font-mono text-xs text-slate-muted print:text-gray-700">
                  {portfolioData.personal.institution}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="px-3 py-1 rounded-full border border-cyan-accent/30 bg-cyan-accent/10 print:border-gray-300 print:bg-gray-100 font-mono text-[11px] text-cyan-accent print:text-black">
                  Major: {portfolioData.personal.major}
                </span>
                <span className="px-3 py-1 rounded-full border border-amber-accent/30 bg-amber-accent/10 print:border-gray-300 print:bg-gray-100 font-mono text-[11px] text-amber-soft print:text-black">
                  Minor: {portfolioData.personal.minor}
                </span>
              </div>
              <p className="text-sm text-slate-muted print:text-gray-800 leading-relaxed pt-1.5">
                {portfolioData.personal.aimlNote}
              </p>
            </div>
          </section>

          {/* Leadership & Experience */}
          <section className="flex flex-col gap-3 print:break-inside-avoid">
            <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent print:text-black font-medium border-b border-line print:border-gray-300 pb-2">
              <Users className="w-3.5 h-3.5" />
              Leadership &amp; Experience
            </h2>
            {portfolioData.leadership.map((exp) => (
              <div key={exp.id} className="flex flex-col gap-2 pt-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-serif text-xl font-medium text-offwhite print:text-black">
                    {exp.role}
                  </h3>
                  <span className="font-mono text-xs text-slate-muted print:text-gray-700">
                    {exp.location}
                  </span>
                </div>
                <p className="font-mono text-xs text-amber-soft print:text-gray-700">
                  {exp.organization}
                </p>
                <ul className="flex flex-col gap-1.5 pt-1 text-sm text-slate-muted print:text-gray-800 leading-relaxed list-disc pl-5">
                  {exp.description.map((desc, i) => (
                    <li key={i}>{desc}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          {/* Projects */}
          <section className="flex flex-col gap-4">
            <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent print:text-black font-medium border-b border-line print:border-gray-300 pb-2">
              <Database className="w-3.5 h-3.5" />
              Projects
            </h2>
            <div className="flex flex-col gap-5 pt-1">
              {portfolioData.projects.map((project) => (
                <div key={project.id} className="flex flex-col gap-1.5 print:break-inside-avoid">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-serif text-xl font-medium text-offwhite print:text-black">
                      {project.title}
                    </h3>
                    <span className="font-mono text-[11px] text-amber-soft print:text-gray-700">
                      {project.status}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-offwhite/85 print:text-gray-700">
                    {project.tagline}
                  </p>
                  <p className="text-sm text-slate-muted print:text-gray-800 leading-relaxed">
                    {project.description}
                  </p>
                  <ul className="flex flex-col gap-1 pt-1 text-sm text-slate-muted print:text-gray-800 leading-relaxed list-disc pl-5">
                    {project.highlights.map((highlight) => (
                      <li key={highlight}>{highlight}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {project.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-md border border-line bg-navy print:border-gray-300 print:bg-gray-100 font-mono text-[10px] text-slate-muted print:text-black"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Technical Skills */}
          <section className="flex flex-col gap-3 print:break-inside-avoid">
            <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent print:text-black font-medium border-b border-line print:border-gray-300 pb-2">
              <Layers className="w-3.5 h-3.5" />
              Technical Skills
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-1">
              {portfolioData.skills.map((cat) => (
                <div key={cat.name} className="flex flex-col gap-1.5">
                  <h3 className="font-mono text-[11px] uppercase tracking-[0.12em] text-offwhite print:text-black font-medium">
                    {cat.name}
                  </h3>
                  <p className="text-sm text-slate-muted print:text-gray-800 leading-relaxed">
                    {cat.skills.join(" · ")}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Interests */}
          <section className="flex flex-col gap-2 print:break-inside-avoid">
            <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-accent print:text-black font-medium border-b border-line print:border-gray-300 pb-2">
              <Sparkles className="w-3.5 h-3.5" />
              Interests
            </h2>
            <p className="text-sm text-slate-muted print:text-gray-800 leading-relaxed pt-1">
              {portfolioData.interests.join(" · ")}
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
