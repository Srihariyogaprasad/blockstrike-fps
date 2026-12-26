import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import MotionProvider from "@/components/MotionProvider";
import EditorialShell from "@/components/EditorialShell";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Srihari Yogaprasad — Portfolio",
    template: "%s | Srihari Yogaprasad",
  },
  description:
    "Portfolio of Srihari Yogaprasad — second-year B.Tech (Honors) student at RV University, Bengaluru (AIML major, FinTech minor) and Assistant Lead, Tech & Development at GDG RV University.",
  keywords: [
    "Srihari Yogaprasad",
    "RV University",
    "AIML",
    "FinTech",
    "GDG RV University",
    "Percentage AI",
    "fetchyourjob.com",
    "Pivot Point",
    "Bengaluru",
  ],
  authors: [{ name: "Srihari Yogaprasad" }],
  creator: "Srihari Yogaprasad",
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "Srihari Yogaprasad",
    title: "Srihari Yogaprasad — AIML & FinTech Portfolio",
    description:
      "Second-year B.Tech (Honors) student at RV University, Bengaluru (AIML major, FinTech minor). Assistant Lead, Tech & Development at GDG RV University.",
  },
  twitter: {
    card: "summary",
    title: "Srihari Yogaprasad — Portfolio",
    description:
      "Second-year B.Tech (Honors) student at RV University, Bengaluru (AIML major, FinTech minor). Projects: Percentage AI, fetchyourjob.com, Pivot Point.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${newsreader.variable} h-full antialiased dark`}
    >
      <body className="min-h-full bg-navy text-offwhite font-sans selection:bg-cyan-accent selection:text-navy overflow-x-clip">
        <MotionProvider>
          <EditorialShell>{children}</EditorialShell>
        </MotionProvider>
      </body>
    </html>
  );
}
