"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { BrandLoaderBase } from "./BrandLoaderBase";
import {
  ANIMATED_LOGO_ROUND_MS,
  getBrandLoaderHoldSnapshot,
  releaseBrandLoaderHold,
  startBrandLoaderHold,
  subscribeBrandLoaderHold,
} from "./brand-loader-hold";

type BrandLoaderBeaconProps = {
  appName: string;
  title: string;
  message: string;
  minRoundMs?: number;
  hostRenders?: boolean;
};

/** Keeps the root loader hold alive while this loader is mounted, then completes the round. */
export function BrandLoaderBeacon({
  appName,
  title,
  message,
  minRoundMs = ANIMATED_LOGO_ROUND_MS,
  hostRenders = false,
}: BrandLoaderBeaconProps) {
  const tokenRef = useRef<symbol | null>(null);

  useEffect(() => {
    const token = tokenRef.current ?? Symbol("brand-loader");
    tokenRef.current = token;
    startBrandLoaderHold(
      token,
      { appName, title, message },
      { minRoundMs, hostRenders },
    );
    return () => {
      releaseBrandLoaderHold(token);
    };
  }, [appName, title, message, minRoundMs, hostRenders]);

  return null;
}

/**
 * Root-mounted overlay host that guarantees any triggered BrandLoader plays
 * at least one complete round even after Suspense/route unmounts finish early.
 */
export function BrandLoaderHost() {
  const snapshot = useSyncExternalStore(
    subscribeBrandLoaderHold,
    getBrandLoaderHoldSnapshot,
    getBrandLoaderHoldSnapshot,
  );

  if (!snapshot.active || !snapshot.hostRenders) return null;

  return (
    <BrandLoaderBase
      appName={snapshot.meta.appName}
      title={snapshot.meta.title}
      message={snapshot.meta.message}
      variant="overlay"
      trackHold={false}
    />
  );
}
