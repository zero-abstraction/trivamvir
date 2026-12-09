import { useEffect, useRef } from "react";

/**
 * Periodically invokes `callback` while the page is visible, and triggers an
 * immediate refresh when the tab becomes visible or the window regains focus.
 *
 * Designed for background live data syncing ("hot reloading" of app state)
 * without interrupting user input or showing transient error banners.
 */
export function useAutoRefresh(
  callback,
  { enabled = true, intervalMs = 5000, minGapMs = 1500 } = {}
) {
  const callbackRef = useRef(callback);
  const inFlightRef = useRef(false);
  const lastRunAtRef = useRef(0);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;

    let disposed = false;

    const triggerRefresh = async (force = false) => {
      if (disposed || inFlightRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }

      const now = Date.now();
      if (!force && now - lastRunAtRef.current < minGapMs) {
        return;
      }

      inFlightRef.current = true;
      lastRunAtRef.current = now;
      try {
        await callbackRef.current?.();
      } catch {
        // Ignore transient background refresh errors; user-initiated actions handle errors.
      } finally {
        inFlightRef.current = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void triggerRefresh(false);
    }, intervalMs);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void triggerRefresh(false);
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [enabled, intervalMs, minGapMs]);
}
