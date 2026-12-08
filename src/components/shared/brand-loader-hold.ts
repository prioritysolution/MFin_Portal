/** Duration (ms) of one complete cycle of `/PrioSuite_Transparent_Logo.gif` (29 frames). */
export const ANIMATED_LOGO_ROUND_MS = 3_200;

export type BrandLoaderMeta = {
  appName: string;
  title: string;
  message: string;
};

type HoldState = {
  active: boolean;
  /** True while the caller component (e.g. loading.tsx or LoginForm) is still mounted/pending. */
  pending: boolean;
  /** True when the host should render the overlay itself (for overlay transitions or post-unmount hold). */
  hostRenders: boolean;
  startAt: number;
  minUntil: number;
  meta: BrandLoaderMeta;
};

const listeners = new Set<() => void>();
let activeTokens = new Set<symbol>();
let releaseTimer: number | null = null;

let state: HoldState = {
  active: false,
  pending: false,
  hostRenders: false,
  startAt: 0,
  minUntil: 0,
  meta: {
    appName: "PrioSuite LTE",
    title: "Loading",
    message: "Please wait…",
  },
};

function notify() {
  for (const listener of listeners) listener();
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clearReleaseTimer() {
  if (releaseTimer != null && typeof window !== "undefined") {
    window.clearTimeout(releaseTimer);
    releaseTimer = null;
  }
}

function scheduleFinishCheck() {
  clearReleaseTimer();
  if (!state.active || state.pending || activeTokens.size > 0) return;
  const remaining = state.minUntil - Date.now();
  if (remaining <= 0) {
    state = { ...state, active: false, hostRenders: false, startAt: 0, minUntil: 0 };
    notify();
    return;
  }
  if (typeof window !== "undefined") {
    releaseTimer = window.setTimeout(() => {
      releaseTimer = null;
      if (!state.pending && activeTokens.size === 0) {
        state = { ...state, active: false, hostRenders: false, startAt: 0, minUntil: 0 };
        notify();
      }
    }, remaining);
  }
}

/**
 * Register an active BrandLoader display so it stays visible for at least `minRoundMs`
 * (one complete animation round), even if the triggering Suspense boundary or form unmounts early.
 */
export function startBrandLoaderHold(
  token: symbol,
  meta: BrandLoaderMeta,
  options: { minRoundMs?: number; hostRenders?: boolean } = {},
) {
  const { minRoundMs = ANIMATED_LOGO_ROUND_MS, hostRenders = false } = options;
  const effectiveDuration = prefersReducedMotion() ? 0 : Math.max(0, minRoundMs);
  const now = Date.now();
  activeTokens.add(token);
  clearReleaseTimer();

  const startAt = state.active ? state.startAt : now;
  const minUntil = Math.max(state.minUntil, startAt + effectiveDuration);

  state = {
    active: true,
    pending: true,
    hostRenders: state.hostRenders || hostRenders,
    startAt,
    minUntil,
    meta,
  };
  notify();
}

/**
 * Mark a BrandLoader caller as unmounted. If the minimum animation round has not finished,
 * hand off rendering to `BrandLoaderHost` for the remaining duration.
 */
export function releaseBrandLoaderHold(token: symbol) {
  if (!activeTokens.delete(token)) return;
  if (activeTokens.size > 0) return;

  const remaining = state.minUntil - Date.now();
  if (remaining <= 0 || !state.active) {
    state = { ...state, active: false, pending: false, hostRenders: false, startAt: 0, minUntil: 0 };
    clearReleaseTimer();
    notify();
    return;
  }

  state = {
    ...state,
    pending: false,
    hostRenders: true,
  };
  notify();
  scheduleFinishCheck();
}

export function subscribeBrandLoaderHold(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBrandLoaderHoldSnapshot(): HoldState {
  return state;
}
