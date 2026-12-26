import ContactPanel from "@/components/ContactPanel";

export default function ContactPage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 sm:pt-12 sm:pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-10 border-b border-line font-mono text-[11px] uppercase tracking-[0.16em] text-slate-muted">
        <span>04 · Contact</span>
        <span>Bengaluru, India · IST</span>
      </div>

      <div className="max-w-2xl mb-12">
        <h1 className="font-serif text-[34px] sm:text-5xl lg:text-6xl font-medium tracking-[-0.025em] leading-[1.06] text-offwhite">
          Get in <span className="italic text-cyan-accent">Touch</span>
        </h1>
        <p className="text-base text-slate-muted leading-relaxed mt-4">
          Connect with me via Email or LinkedIn to discuss AIML fundamentals, FinTech &amp; investment sectors, GDG RV University events, or collaborations.
        </p>
      </div>

      <ContactPanel />
    </div>
  );
}
