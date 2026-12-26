"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";

export default function RouteTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const shouldReduceMotion = useReducedMotion();
  const [settledPath, setSettledPath] = useState<string | null>(null);
  const isSettled = settledPath === pathname;

  if (shouldReduceMotion) {
    return (
      <motion.div
        key={pathname}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16 }}
        className="w-full"
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      key={pathname}
      initial={{
        opacity: 0,
        y: 16,
        rotateX: 4,
        scale: 0.988,
      }}
      animate={{
        opacity: 1,
        y: 0,
        rotateX: 0,
        scale: 1,
      }}
      onAnimationComplete={() => setSettledPath(pathname)}
      transition={{
        duration: 0.42,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={
        isSettled
          ? undefined
          : {
              transformPerspective: 1400,
              transformOrigin: "50% 16%",
              willChange: "transform, opacity",
            }
      }
      className="w-full"
    >
      {children}
    </motion.div>
  );
}
