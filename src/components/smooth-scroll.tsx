"use client";

import { useEffect } from "react";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const precisePointerQuery = "(hover: hover) and (pointer: fine)";
const nativeScrollSelector = [
  "[data-lenis-prevent]",
  "[data-native-scroll]",
  "[data-resume-editor]",
  "[role='dialog']",
  "textarea",
  "select",
  "[contenteditable='true']",
].join(",");

function shouldUseNativeScroll(node: HTMLElement) {
  if (node.matches(nativeScrollSelector)) return true;
  if (node === document.body || node === document.documentElement) return false;

  const overflowY = window.getComputedStyle(node).overflowY;
  return /auto|scroll/.test(overflowY) && node.scrollHeight > node.clientHeight + 1;
}

export function SmoothScroll() {
  useEffect(() => {
    const reducedMotion = window.matchMedia(reducedMotionQuery);
    const precisePointer = window.matchMedia(precisePointerQuery);
    let disposed = false;
    let generation = 0;
    let instance: import("lenis").default | null = null;

    const syncPreference = async () => {
      const currentGeneration = ++generation;
      instance?.destroy();
      instance = null;

      if (reducedMotion.matches || !precisePointer.matches) return;

      const { default: Lenis } = await import("lenis");
      if (
        disposed
        || currentGeneration !== generation
        || reducedMotion.matches
        || !precisePointer.matches
      ) return;

      instance = new Lenis({
        anchors: true,
        autoRaf: true,
        lerp: 0.1,
        smoothWheel: true,
        stopInertiaOnNavigate: true,
        syncTouch: false,
        wheelMultiplier: 0.9,
        prevent: shouldUseNativeScroll,
      });
    };

    const handlePreferenceChange = () => void syncPreference();
    reducedMotion.addEventListener("change", handlePreferenceChange);
    precisePointer.addEventListener("change", handlePreferenceChange);
    void syncPreference();

    return () => {
      disposed = true;
      generation += 1;
      reducedMotion.removeEventListener("change", handlePreferenceChange);
      precisePointer.removeEventListener("change", handlePreferenceChange);
      instance?.destroy();
    };
  }, []);

  return null;
}
