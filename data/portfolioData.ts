export interface Project {
  id: string;
  title: string;
  status: string;
  statusTone: "amber" | "cyan" | "slate";
  tagline: string;
  description: string;
  highlights: string[];
  tags: string[];
  iconName: "trending" | "database" | "ship" | "wallet";
  featured: boolean;
}

export interface Experience {
  id: string;
  role: string;
  organization: string;
  location: string;
  description: string[];
  skills: string[];
}

export interface SkillCategory {
  name: string;
  skills: string[];
}

export interface FocusRole {
  id: string;
  label: string;
  subtitle: string;
  detail: string;
}

export interface StoryChapter {
  id: string;
  index: string;
  displayYear: string;
  periodLabel: string;
  eyebrow: string;
  title: string;
  institution: string;
  summary: string;
  highlights: string[];
  tags: string[];
  type: "education" | "leadership" | "hackathon" | "projects";
}

export const portfolioData = {
  personal: {
    name: "Srihari Yogaprasad",
    monogram: "SY",
    title: "B.Tech (Honors) — Second Year Student",
    degree: "B.Tech (Honors) — Second Year",
    institution: "RV University, Bengaluru",
    major: "Artificial Intelligence and Machine Learning (AIML)",
    minor: "Financial Technology (FinTech)",
    aimlNote:
      "Primary focus is AIML: studied supervised, unsupervised, and reinforcement learning concepts. Deep learning begins in 4th semester.",
    location: "Bengaluru, India",
    timezone: "Asia/Kolkata",
    email: "Srihariyogaprasadbtech25@rvu.edu.in",
    linkedin: "https://www.linkedin.com/in/srihari-yogaprasad-673a391a6/",
    bio: "Second-year B.Tech (Honors) student at RV University, Bengaluru, majoring in Artificial Intelligence and Machine Learning (AIML) with a minor in Financial Technology (FinTech). Serving as Assistant Lead, Tech and Development at GDG RV University.",
  },
  interests: [
    "Artificial Intelligence & Machine Learning (AIML)",
    "Stock market, mutual funds, and investment sectors",
    "Automobiles",
  ],
  focusRoles: [
    {
      id: "rvu-student",
      label: "B.Tech (Hons) Student",
      subtitle: "Second Year · RV University, Bengaluru",
      detail:
        "Majoring in AIML with a minor in FinTech. Deep learning starts in 4th semester.",
    },
    {
      id: "aiml-fintech",
      label: "AIML & FinTech Learner",
      subtitle: "Foundational ML & Investment Domains",
      detail:
        "Studied supervised, unsupervised, and reinforcement learning concepts alongside markets and investing.",
    },
    {
      id: "gdg-lead",
      label: "GDG Assistant Lead",
      subtitle: "Tech & Development · RV University",
      detail:
        "Volunteer organizer for 3X RV Hackathon 2026, co-managing monitoring and Round 1 screening coordination.",
    },
    {
      id: "builder-interests",
      label: "Builder & Enthusiast",
      subtitle: "Percentage AI · fetchyourjob.com · Pivot Point",
      detail:
        "Working across finance advisory, DBMS web apps, and logistics concepts with interests in AIML, markets, and automobiles.",
    },
  ] as FocusRole[],
  projects: [
    {
      id: "percentage-ai",
      title: "Percentage AI",
      status: "Concept & Prototype in Progress",
      statusTone: "amber",
      tagline: "Finance & Investment Advisory Platform",
      description:
        "Finance and investment advisory platform designed to evaluate stocks and mutual funds using current conditions and historical performance, while factoring in taxation policies and instruments such as RBI Direct, Fixed Deposits (FDs), and Public Provident Fund (PPF).",
      highlights: [
        "Evaluates stocks and mutual funds using current conditions and historical performance.",
        "Factors in taxation policies alongside instruments like RBI Direct, Fixed Deposits (FDs), and Public Provident Fund (PPF).",
        "Current stage: concept and prototype in progress.",
      ],
      tags: [
        "FinTech",
        "Stocks & Mutual Funds",
        "Taxation Policies",
        "RBI Direct",
        "FDs & PPF",
      ],
      iconName: "trending",
      featured: true,
    },
    {
      id: "fetch-your-job",
      title: "fetchyourjob.com",
      status: "Web Dev & DBMS MySQL Project",
      statusTone: "cyan",
      tagline: "Job Acquisition Web Platform",
      description:
        "Job acquisition web platform built as a Web Development & DBMS course project with a frontend for job seekers and a MySQL backend storing employee and company data.",
      highlights: [
        "Frontend interface designed for job seekers.",
        "MySQL backend database storing structured employee and company data.",
        "Completed as part of Web Development & DBMS coursework.",
      ],
      tags: ["Web Development", "MySQL", "DBMS", "Frontend & DB Integration"],
      iconName: "database",
      featured: true,
    },
    {
      id: "pivot-point",
      title: "Pivot Point",
      status: "Pitched Concept",
      statusTone: "slate",
      tagline: "Shipment-Delay Analysis Concept",
      description:
        "Pitched concept focused on shipment-delay analysis across sea, air, and roadways logistics.",
      highlights: [
        "Scope covers sea, air, and roadways freight modes.",
        "Centered on analyzing shipment delays across multimodal routes.",
        "Presented as a pitched concept.",
      ],
      tags: ["Pitched Concept", "Sea Freight", "Air Freight", "Roadways"],
      iconName: "ship",
      featured: true,
    },
    {
      id: "split-pay",
      title: "Split Pay — FinTech Assignment Pitch (Faculty Appreciated)",
      status: "Pitched concept (academic coursework)",
      statusTone: "amber",
      tagline: "Shared Payments & Split-Settlement Concept",
      description:
        "A shared-payment concept framed through financial primitives: cash-flow timing, obligation tracking, liquidity trade-offs, and risk-aware settlement design. The framing draws on introductory business finance concepts from RV University coursework; no product metrics or implementation claims are implied.",
      highlights: [
        "Conceptualized shared-payment and split-settlement mechanics with clear cash inflows, outflows, and user-level obligations.",
        "Connected AIML/CSE systems thinking with introductory financial analytics concepts from RV University coursework.",
        "Pitched as a FinTech assignment and received positive faculty appreciation.",
      ],
      tags: ["FinTech Coursework", "Shared Payments", "Cash-Flow Clarity", "Obligation Tracking"],
      iconName: "wallet",
      featured: true,
    },
  ] as Project[],
  leadership: [
    {
      id: "gdg-rvu",
      role: "Assistant Lead, Tech and Development",
      organization: "Google Developer Group (GDG), RV University",
      location: "Bengaluru, India",
      description: [
        "Served as a volunteer organizer for 3X RV Hackathon 2026.",
        "Co-managed hackathon GitHub monitoring with the team to prevent malpractice (detecting teams pushing pre-built projects all at once instead of developing during the hackathon window).",
        "Supported technical and aptitude filtering coordination for Round 1 under the vertical lead.",
      ],
      skills: [
        "Volunteer Event Organizing",
        "Hackathon Monitoring",
        "Round 1 Screening Coordination",
        "Team Collaboration",
      ],
    },
  ] as Experience[],
  skills: [
    {
      name: "Languages",
      skills: [
        "C",
        "C++ (familiar)",
        "Python (currently learning)",
        "Java (currently learning)",
      ],
    },
    {
      name: "AI / ML (Foundational Concepts)",
      skills: [
        "Supervised Learning",
        "Unsupervised Learning",
        "Reinforcement Learning (foundational concepts)",
      ],
    },
    {
      name: "Database & Web",
      skills: ["MySQL", "Web Development (frontend & DBMS integration)"],
    },
  ] as SkillCategory[],
  storyChapters: [
    {
      id: "rvu-education",
      index: "01",
      displayYear: "YR 2",
      periodLabel: "Second Year",
      eyebrow: "Education",
      title: "B.Tech (Honors) at RV University",
      institution: "RV University, Bengaluru",
      summary:
        "Currently a second-year B.Tech (Honors) student majoring in Artificial Intelligence and Machine Learning (AIML) with a minor in Financial Technology (FinTech).",
      highlights: [
        "Primary focus is AIML: studied supervised, unsupervised, and reinforcement learning concepts.",
        "Deep learning begins in 4th semester — building fundamentals first before moving into neural architectures.",
        "FinTech minor connects coursework with interests in the stock market, mutual funds, and investment sectors.",
      ],
      tags: ["B.Tech (Honors)", "AIML Major", "FinTech Minor"],
      type: "education",
    },
    {
      id: "gdg-role",
      index: "02",
      displayYear: "GDG",
      periodLabel: "Current Role",
      eyebrow: "Leadership",
      title: "Assistant Lead, Tech and Development",
      institution: "Google Developer Group (GDG), RV University",
      summary:
        "Serving as Assistant Lead for Tech and Development at GDG RV University, working alongside the vertical lead to support technical event execution and screening.",
      highlights: [
        "Supported technical and aptitude filtering coordination for Round 1 under the vertical lead.",
        "Collaborated with the tech and development team on campus GDG activities.",
      ],
      tags: ["GDG RV University", "Assistant Lead", "Round 1 Coordination"],
      type: "leadership",
    },
    {
      id: "hackathon-2026",
      index: "03",
      displayYear: "2026",
      periodLabel: "3X RV Hackathon 2026",
      eyebrow: "Event Organizing",
      title: "3X RV Hackathon 2026",
      institution: "Google Developer Group (GDG), RV University",
      summary:
        "Served as a volunteer organizer for 3X RV Hackathon 2026, helping maintain fair play across participating teams during the event window.",
      highlights: [
        "Co-managed hackathon GitHub monitoring with the team to prevent malpractice.",
        "Focused on detecting teams pushing pre-built projects all at once instead of developing during the hackathon window.",
      ],
      tags: ["Volunteer Organizer", "Malpractice Monitoring", "3X RV Hackathon"],
      type: "hackathon",
    },
    {
      id: "projects-interests",
      index: "04",
      displayYear: "WORK",
      periodLabel: "Projects & Concepts",
      eyebrow: "Projects",
      title: "Percentage AI, fetchyourjob.com & Pivot Point",
      institution: "Prototype, Coursework & Pitched Concept",
      summary:
        "Applying coursework and domain interests across an advisory platform prototype, a database-backed web platform, and a logistics delay concept.",
      highlights: [
        "Percentage AI (Concept & Prototype in Progress): evaluating stocks and mutual funds with current conditions, historical performance, taxation policies, RBI Direct, FDs, and PPF.",
        "fetchyourjob.com (Web Development & DBMS Course Project): job acquisition frontend paired with a MySQL backend storing employee and company data.",
        "Pivot Point (Pitched Concept): shipment-delay analysis across sea, air, and roadways logistics.",
      ],
      tags: ["Percentage AI", "fetchyourjob.com", "Pivot Point"],
      type: "projects",
    },
  ] as StoryChapter[],
};
