import Link from "next/link";
import { ArrowRight } from "lucide-react";
import StoryChapters from "@/components/StoryChapters";
import { portfolioData } from "@/data/portfolioData";

export default function MyStoryPage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 sm:pt-12 sm:pb-20">
      {/* Top Meta Rule */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-10 border-b border-line font-mono text-[11px] uppercase tracking-[0.16em] text-slate-muted">
        <span>03 · My Story</span>
        <span>RV University, Bengaluru · Second Year</span>
      </div>

      {/* Header */}
      <div className="max-w-3xl mb-12">
        <h1 className="font-serif text-[34px] sm:text-5xl lg:text-6xl font-medium tracking-[-0.025em] leading-[1.06] text-offwhite">
          Education, <span className="italic text-cyan-accent">GDG</span> &amp; Projects
        </h1>
        <p className="text-base text-slate-muted leading-relaxed mt-4">
          A straightforward chaptered overview of my second-year B.Tech (Honors) degree at RV University, Bengaluru (AIML major, FinTech minor), Assistant Lead role at GDG RV University, 3X RV Hackathon 2026 organizing work, and current projects.
        </p>
      </div>

      {/* Split Story Layout */}
      <StoryChapters />

      {/* Technical Skills Index */}
      <section className="mt-20 pt-12 border-t border-line">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-cyan-accent mb-1.5">
              Verified Foundations
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-offwhite">
              Technical <span className="italic text-amber-soft">Skills</span>
            </h2>
          </div>
          <Link
            href="/work"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-cyan-accent hover:text-amber-soft transition-colors"
          >
            <span>See Projects</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {portfolioData.skills.map((category, index) => (
            <div
              key={category.name}
              className="rounded-2xl border border-line bg-surface p-6 sm:p-7 flex flex-col gap-4 hover:border-cyan-accent/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
                <h3 className="font-serif text-xl font-medium text-offwhite">
                  {category.name}
                </h3>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-soft shrink-0">
                  0{index + 1}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {category.skills.map((skill) => (
                  <span
                    key={skill}
                    className="px-3 py-1.5 rounded-lg border border-line bg-navy text-xs font-mono text-offwhite/90 hover:border-cyan-accent/50 hover:text-cyan-accent hover:-translate-y-0.5 transition-all"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Interests Band */}
        <div className="mt-10 rounded-2xl border border-line bg-surface p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="shrink-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-soft">
              Personal Interests
            </p>
            <h3 className="font-serif text-xl font-medium text-offwhite mt-1">
              Areas I Follow
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {portfolioData.interests.map((interest) => (
              <span
                key={interest}
                className="px-3 py-1.5 rounded-full border border-cyan-accent/25 bg-cyan-accent/10 text-xs font-mono text-cyan-accent"
              >
                {interest}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
