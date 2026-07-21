"use client";

import { useEffect, useRef } from "react";

export function MarketingScrollChoreography() {
  const progressRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-marketing-page]");
    if (!root) return;

    const revealItems = [...root.querySelectorAll<HTMLElement>("[data-marketing-reveal]")];
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let progressFrame = 0;
    let observer: IntersectionObserver | null = null;

    root.dataset.motionReady = "true";

    if (reducedMotion.matches) {
      revealItems.forEach((item) => { item.dataset.revealed = "true"; });
    } else {
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          (entry.target as HTMLElement).dataset.revealed = "true";
          observer?.unobserve(entry.target);
        });
      }, { rootMargin: "0px 0px -10%", threshold: 0.12 });
      revealItems.forEach((item) => observer?.observe(item));
    }

    const updateProgress = () => {
      progressFrame = 0;
      const scrollable = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      const progress = Math.min(Math.max(window.scrollY / scrollable, 0), 1);
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${progress})`;
    };
    const scheduleProgress = () => {
      if (progressFrame) return;
      progressFrame = window.requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener("scroll", scheduleProgress, { passive: true });
    window.addEventListener("resize", scheduleProgress);

    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(progressFrame);
      window.removeEventListener("scroll", scheduleProgress);
      window.removeEventListener("resize", scheduleProgress);
      delete root.dataset.motionReady;
    };
  }, []);

  return <span ref={progressRef} className="marketing-scroll-progress" aria-hidden="true" />;
}
