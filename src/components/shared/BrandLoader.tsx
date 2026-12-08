"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ANIMATED_LOGO_ROUND_MS } from "./brand-loader-hold";
import { BrandLoaderBase, type BrandLoaderVariant } from "./BrandLoaderBase";
import { BrandLoaderBeacon } from "./BrandLoaderHost";

type BrandLoaderProps = {
  title?: string;
  message?: string;
  variant?: BrandLoaderVariant;
  /** Delay before revealing the branded loader (use >= 350ms for controllable transitions). */
  delayMs?: number;
  /** Minimum visible duration (ms) once shown so the logo animation completes at least one round. */
  minRoundMs?: number;
  className?: string;
};

/**
 * Localized PrioSuite startup/shell-transition loader.
 * Reserved for genuine app startup and major post-authentication shell transitions.
 */
export function BrandLoader({
  title,
  message,
  variant = "fullscreen",
  delayMs = 0,
  minRoundMs = ANIMATED_LOGO_ROUND_MS,
  className,
}: BrandLoaderProps) {
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const [elapsedFor, setElapsedFor] = useState<number | null>(null);
  const visible = delayMs <= 0 || elapsedFor === delayMs;

  useEffect(() => {
    if (delayMs <= 0) return;
    const timer = window.setTimeout(() => {
      setElapsedFor(delayMs);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  if (!visible) return null;

  const appName = tCommon("appName");
  const resolvedTitle = title ?? tUi("loadingTitle");
  const resolvedMessage = message ?? tUi("loadingMessage");

  if (variant === "overlay") {
    return (
      <BrandLoaderBeacon
        appName={appName}
        title={resolvedTitle}
        message={resolvedMessage}
        minRoundMs={minRoundMs}
        hostRenders
      />
    );
  }

  return (
    <BrandLoaderBase
      appName={appName}
      title={resolvedTitle}
      message={resolvedMessage}
      variant={variant}
      minRoundMs={minRoundMs}
      className={className}
    />
  );
}
