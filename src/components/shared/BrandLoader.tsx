"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BrandLoaderBase, type BrandLoaderVariant } from "./BrandLoaderBase";

type BrandLoaderProps = {
  title?: string;
  message?: string;
  variant?: BrandLoaderVariant;
  /** Delay before revealing the branded loader (use >= 350ms for controllable transitions). */
  delayMs?: number;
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

  return (
    <BrandLoaderBase
      appName={tCommon("appName")}
      title={title ?? tUi("loadingTitle")}
      message={message ?? tUi("loadingMessage")}
      variant={variant}
      className={className}
    />
  );
}
