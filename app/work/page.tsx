import Link from "next/link";
import { ArrowRight } from "lucide-react";
import WorkShowcase from "@/components/WorkShowcase";

export default function WorkPage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 sm:pt-12 sm:pb-20">
      {/* Top Meta Rule */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-10 border-b border-line font-mono text-[11px] uppercase tracking-[0.16em] text-slate-muted">
        <span>02 · Projects &amp; Leadership</span>
        <span>03 Projects · Verified Details</span>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
        <div className="max-w-2xl">
          <h1 className="font-serif text-[34px] sm:text-5xl lg:text-6xl font-medium tracking-[-0.025em] leading-[1.06] text-offwhite">
            Projects &amp; <span className="italic text-cyan-accent">Concepts</span>
          </h1>
          <p className="text-base text-slate-muted leading-relaxed mt-4">
            A clean overview of my three real project entries — spanning FinTech advisory, Web Development &amp; MySQL DBMS coursework, and shipment-delay analysis — alongside my GDG RV University role.
          </p>
        </div>
        <Link
          href="/resume"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-cyan-accent hover:text-amber-soft transition-colors shrink-0"
        >
          <span>View Printable Resume</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Clean Editorial Cards + Detail Drawer + GDG Leadership */}
      <WorkShowcase />
    </div>
  );
}
