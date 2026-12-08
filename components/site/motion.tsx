"use client";
/* This effect synchronizes browser motion preferences after hydration. */
/* eslint-disable react-hooks/set-state-in-effect */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const MotionCtx = createContext<{ paused: boolean; toggle: () => void }>({ paused: false, toggle: () => {} });

export function MotionProvider({ children }: { children: ReactNode }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);
  useEffect(() => {
    document.documentElement.dataset["motion"] = paused ? "paused" : "running";
  }, [paused]);
  return <MotionCtx.Provider value={{ paused, toggle: () => setPaused((p) => !p) }}>{children}</MotionCtx.Provider>;
}

export const useMotion = () => useContext(MotionCtx);

/** Adds .is-visible when the element scrolls into view. */
export function Reveal({ children, className = "", delay = 0, as: Tag = "div" }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          el.classList.add("is-visible");
          io.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref as never} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  );
}

/** Returns a counter that ticks every `ms` while motion runs (and `enabled`, e.g. only while on screen). */
export function useTicker(ms: number, enabled = true) {
  const { paused } = useMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (paused || !enabled) return;
    const id = setInterval(() => setTick((t) => t + 1), ms);
    return () => clearInterval(id);
  }, [paused, ms, enabled]);
  return tick;
}
