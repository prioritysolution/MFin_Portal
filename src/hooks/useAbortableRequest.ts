"use client";

import { useCallback, useEffect, useRef } from "react";

/** Returns true when a rejection came from an aborted fetch/AbortController. */
export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export type AbortableRunHandle = {
  signal: AbortSignal;
  requestId: number;
  isCurrent: () => boolean;
};

/**
 * Component-scoped AbortController + monotonic request ID manager.
 * Cancels in-flight work when a new request starts or when the component unmounts,
 * and prevents stale responses from updating component state.
 */
export function useAbortableRequest() {
  const controllerRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const abort = useCallback(() => {
    seqRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  const begin = useCallback((): AbortableRunHandle => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = seqRef.current + 1;
    seqRef.current = requestId;
    return {
      signal: controller.signal,
      requestId,
      isCurrent: () =>
        mountedRef.current &&
        seqRef.current === requestId &&
        !controller.signal.aborted,
    };
  }, []);

  const run = useCallback(
    async <T>(
      task: (signal: AbortSignal) => Promise<T>,
    ): Promise<{ status: "ok"; data: T } | { status: "aborted" }> => {
      const handle = begin();
      try {
        const data = await task(handle.signal);
        if (!handle.isCurrent()) {
          return { status: "aborted" };
        }
        return { status: "ok", data };
      } catch (error) {
        if (isAbortError(error) || !handle.isCurrent()) {
          return { status: "aborted" };
        }
        throw error;
      }
    },
    [begin],
  );

  return { abort, begin, run };
}
