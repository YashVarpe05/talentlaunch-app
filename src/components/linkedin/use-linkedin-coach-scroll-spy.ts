"use client";

import { useEffect, useState } from "react";

const STICKY_HEADER_OFFSET = 112;

export function useLinkedInCoachScrollSpy(
  anchors: string[],
  activeIndex: number,
  renderVersion: string,
) {
  const [visibleIndex, setVisibleIndex] = useState(activeIndex);

  useEffect(() => {
    let animationFrame = 0;

    const updateVisibleStep = () => {
      animationFrame = 0;
      const renderedSteps = anchors.flatMap((anchor, index) => {
        const element = document.getElementById(anchor);
        return element ? [{ element, index }] : [];
      });
      if (!renderedSteps.length) return;

      let nextIndex = renderedSteps[0].index;
      for (const renderedStep of renderedSteps) {
        const bounds = renderedStep.element.getBoundingClientRect();
        if (bounds.top <= STICKY_HEADER_OFFSET) nextIndex = renderedStep.index;
        if (bounds.top <= STICKY_HEADER_OFFSET && bounds.bottom > STICKY_HEADER_OFFSET) break;
        if (bounds.top > STICKY_HEADER_OFFSET) break;
      }
      setVisibleIndex((current) => current === nextIndex ? current : nextIndex);
    };

    const scheduleUpdate = () => {
      if (animationFrame) return;
      animationFrame = window.requestAnimationFrame(updateVisibleStep);
    };

    scheduleUpdate();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
    };
  }, [anchors, renderVersion]);

  return { visibleIndex, setVisibleIndex };
}
