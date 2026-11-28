"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAccessibility } from "@/context/AccessibilityContext";

type RevealVariant = "fade-up" | "fade-in" | "fade-left" | "fade-right" | "scale-in";

interface ScrollRevealProps {
  children: React.ReactNode;
  variant?: RevealVariant;
  delay?: number;
  duration?: number;
  threshold?: number;
  className?: string;
  style?: React.CSSProperties;
}

const HIDDEN_TRANSFORMS: Record<RevealVariant, string> = {
  "fade-up": "translate3d(0, 18px, 0)",
  "fade-in": "translate3d(0, 0, 0)",
  "fade-left": "translate3d(-18px, 0, 0)",
  "fade-right": "translate3d(18px, 0, 0)",
  "scale-in": "scale(0.96)",
};

/**
 * Lightweight GPU-composited viewport reveal wrapper.
 * Respects user reduced-motion preferences and ensures initially visible
 * or above-the-fold content never remains hidden at opacity 0.
 */
export function ScrollReveal({
  children,
  variant = "fade-up",
  delay = 0,
  duration = 500,
  threshold = 0.05,
  className = "",
  style,
}: ScrollRevealProps) {
  const { reducedMotion } = useAccessibility();
  const ref = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (reducedMotion || isVisible) return;

    const el = ref.current;
    if (!el) return;

    const isNearOrAboveViewport = () => {
      const rect = el.getBoundingClientRect();
      return rect.top <= window.innerHeight + 80;
    };

    if (typeof IntersectionObserver === "undefined" || isNearOrAboveViewport()) {
      const raf = window.requestAnimationFrame(() => setIsVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }

    const safeThreshold = Math.min(Math.max(threshold, 0), 0.05);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight + 80) {
            setIsVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold: safeThreshold,
        rootMargin: "0px 0px 80px 0px",
      }
    );

    observer.observe(el);

    const fallbackTimer = window.setTimeout(() => {
      if (isNearOrAboveViewport()) {
        setIsVisible(true);
        observer.disconnect();
      }
    }, 250);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [reducedMotion, isVisible, threshold]);

  const visible = isVisible || reducedMotion;
  const easing = "cubic-bezier(0.22, 1, 0.36, 1)";

  const revealStyle: React.CSSProperties = reducedMotion
    ? {
        opacity: 1,
        transform: "none",
        transition: "none",
      }
    : {
        opacity: visible ? 1 : 0,
        transform: visible ? "none" : HIDDEN_TRANSFORMS[variant],
        transition: `opacity ${duration}ms ${easing} ${delay}ms, transform ${duration}ms ${easing} ${delay}ms`,
      };

  const combinedClassName = className ? `scroll-reveal ${className}` : "scroll-reveal";

  return (
    <div ref={ref} className={combinedClassName} style={{ ...style, ...revealStyle }}>
      {children}
    </div>
  );
}
