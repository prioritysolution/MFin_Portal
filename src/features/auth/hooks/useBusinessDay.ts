"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchBusinessDay } from "@/features/auth/services/auth-client";
import type { BusinessDay } from "@/features/auth/types/auth";
import { todayYmd } from "@/features/deposits/savings/deposit-account.rules";

const DEFAULT_TIMEZONE = "Asia/Kolkata";
const MIDNIGHT_BUFFER_MS = 1_500;

/** Format current wall-clock date as YYYY-MM-DD in the given IANA timezone. */
function ymdInTimezone(timeZone: string, now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fall through to local calendar date if Intl timezone formatting fails.
  }
  return todayYmd(now);
}

/** Return milliseconds remaining until the next 00:00 in `timeZone` plus a small buffer. */
function msUntilNextMidnight(timeZone: string, now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    const second = Number(parts.find((p) => p.type === "second")?.value ?? "0");
    const elapsedMs = ((hour * 60 + minute) * 60 + second) * 1_000 + now.getMilliseconds();
    const remaining = 86_400_000 - elapsedMs + MIDNIGHT_BUFFER_MS;
    return Math.max(1_000, Math.min(remaining, 86_400_000 + MIDNIGHT_BUFFER_MS));
  } catch {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return Math.max(1_000, next.getTime() - now.getTime() + MIDNIGHT_BUFFER_MS);
  }
}

export type UseBusinessDayResult = {
  /** Authoritative business date (YYYY-MM-DD), falling back to todayYmd() if unavailable. */
  businessDate: string;
  /** Raw business-day metadata when supported for the tenant; null on fallback/loading. */
  businessDay: BusinessDay | null;
  /** Force a fresh fetch of GET /api/auth/business-day. */
  refresh: () => void;
};

/**
 * Resolve the tenant's business day from `GET /api/auth/business-day` and re-fetch
 * automatically whenever the session crosses midnight in the backend timezone.
 */
export function useBusinessDay(): UseBusinessDayResult {
  const [businessDay, setBusinessDay] = useState<BusinessDay | null>(null);
  const timezone = businessDay?.timezone || DEFAULT_TIMEZONE;
  const lastFetchedWallDate = useRef<string>(ymdInTimezone(timezone));

  const load = useCallback((force: boolean) => {
    let cancelled = false;
    void fetchBusinessDay({ force }).then((result) => {
      if (cancelled) return;
      const tz = result?.timezone || DEFAULT_TIMEZONE;
      lastFetchedWallDate.current = ymdInTimezone(tz);
      if (result) {
        setBusinessDay(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(false), [load]);

  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;

    const scheduleMidnightRefresh = () => {
      const delay = msUntilNextMidnight(timezone);
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        void fetchBusinessDay({ force: true }).then((result) => {
          if (cancelled) return;
          const tz = result?.timezone || timezone;
          lastFetchedWallDate.current = ymdInTimezone(tz);
          if (result) setBusinessDay(result);
          scheduleMidnightRefresh();
        });
      }, delay);
    };

    const handleResume = () => {
      if (document.visibilityState === "hidden") return;
      const currentWallDate = ymdInTimezone(timezone);
      if (currentWallDate !== lastFetchedWallDate.current) {
        void fetchBusinessDay({ force: true }).then((result) => {
          if (cancelled) return;
          const tz = result?.timezone || timezone;
          lastFetchedWallDate.current = ymdInTimezone(tz);
          if (result) setBusinessDay(result);
        });
      }
    };

    scheduleMidnightRefresh();
    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("focus", handleResume);
    };
  }, [timezone]);

  const refresh = useCallback(() => {
    load(true);
  }, [load]);

  return {
    businessDate: businessDay?.businessDate ?? todayYmd(),
    businessDay,
    refresh,
  };
}
