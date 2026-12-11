"use client";

import { useEffect, useState } from "react";

export const DEFAULT_SEARCH_DEBOUNCE_MS = 300;

/**
 * Returns a debounced copy of `value` after `delayMs` milliseconds of inactivity.
 * Passing `delayMs <= 0` updates synchronously on the next micro-effect tick.
 */
export function useDebouncedValue<T>(
  value: T,
  delayMs: number = DEFAULT_SEARCH_DEBOUNCE_MS,
): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const delay = Math.max(0, delayMs);
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}
