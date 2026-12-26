"use client";

import { useRef } from "react";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useReducedMotion,
} from "motion/react";

interface TiltCard3DProps {
  children: React.ReactNode;
  className?: string;
  wrapperClassName?: string;
  maxTilt?: number;
  glare?: boolean;
}

export default function TiltCard3D({
  children,
  className = "",
  wrapperClassName = "",
  maxTilt = 7,
  glare = true,
}: TiltCard3DProps) {
  const ref = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();

  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const springX = useSpring(x, { stiffness: 320, damping: 28 });
  const springY = useSpring(y, { stiffness: 320, damping: 28 });

  const rotateX = useTransform(springY, [-0.5, 0.5], [maxTilt, -maxTilt]);
  const rotateY = useTransform(springX, [-0.5, 0.5], [-maxTilt, maxTilt]);
  const glareX = useTransform(springX, [-0.5, 0.5], ["10%", "90%"]);
  const glareY = useTransform(springY, [-0.5, 0.5], ["10%", "90%"]);
  const glareBg = useTransform(
    [glareX, glareY],
    ([lx, ly]) =>
      `radial-gradient(circle 250px at ${lx} ${ly}, rgba(34, 211, 238, 0.16), rgba(245, 158, 11, 0.08) 42%, transparent 78%)`
  );

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (shouldReduceMotion || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    x.set((e.clientX - rect.left) / rect.width - 0.5);
    y.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleMouseLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <div className={`[perspective:1100px] ${wrapperClassName}`}>
      <motion.div
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          shouldReduceMotion
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
        }
        className={`group relative will-change-transform ${className}`}
      >
        {children}
        {glare && !shouldReduceMotion && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-20"
          >
            <motion.div
              style={{ background: glareBg }}
              className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            />
          </div>
        )}
      </motion.div>
    </div>
  );
}
