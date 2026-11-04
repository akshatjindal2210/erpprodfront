"use client";

import { useEffect } from "react";

/** Portrait lock only in installed PWA; desktop/unsupported APIs stay silent. */
export default function PwaOrientationLock() {
  useEffect(() => {
    if (!window.matchMedia("(display-mode: standalone)").matches) return;
    if (typeof screen?.orientation?.lock !== "function") return;

    screen.orientation.lock("portrait").catch(() => {});
  }, []);

  return null;
}
