import Image from "next/image";
import { ANIMATED_LOGO_ROUND_MS } from "./brand-loader-hold";
import { BrandLoaderBeacon } from "./BrandLoaderHost";

const ANIMATED_LOGO_SRC = "/PrioSuite_Transparent_Logo.gif";
const ANIMATED_LOGO_SIZE = 512;
const STATIC_LOGO_SRC = "/PrioSuite_Favicon_Pack/favicon-192x192.png";
const STATIC_LOGO_SIZE = 192;

export type BrandLoaderVariant = "fullscreen" | "overlay";

export type BrandLoaderBaseProps = {
  appName?: string;
  title?: string;
  message?: string;
  variant?: BrandLoaderVariant;
  minRoundMs?: number;
  trackHold?: boolean;
  className?: string;
};

/**
 * Minimal, borderless startup/shell-transition loader centered on the app background.
 * Uses `/PrioSuite_Transparent_Logo.gif` with a static PNG fallback under `prefers-reduced-motion`.
 */
export function BrandLoaderBase({
  appName = "PrioSuite LTE",
  title = "Loading",
  message = "Please wait…",
  variant = "fullscreen",
  minRoundMs = ANIMATED_LOGO_ROUND_MS,
  trackHold = true,
  className = "",
}: BrandLoaderBaseProps) {
  const containerClass =
    variant === "overlay"
      ? "fixed inset-0 z-50 flex min-h-[100dvh] w-full flex-col items-center justify-center bg-background px-4 py-8 text-center"
      : "flex min-h-[100dvh] w-full flex-col items-center justify-center bg-background px-4 py-8 text-center";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={`${appName}. ${title}. ${message}`}
      className={`${containerClass} ${className}`.trim()}
    >
      <div className="relative h-20 w-20 sm:h-24 sm:w-24 md:h-28 md:w-28">
        <Image
          src={ANIMATED_LOGO_SRC}
          alt={appName}
          width={ANIMATED_LOGO_SIZE}
          height={ANIMATED_LOGO_SIZE}
          priority
          unoptimized
          className="h-full w-full object-contain motion-reduce:hidden"
        />
        <Image
          src={STATIC_LOGO_SRC}
          alt={appName}
          width={STATIC_LOGO_SIZE}
          height={STATIC_LOGO_SIZE}
          priority
          unoptimized
          className="hidden h-full w-full object-contain motion-reduce:block"
        />
      </div>

      <p className="mt-4 text-base font-semibold tracking-tight text-foreground sm:text-lg">
        {appName}
      </p>

      <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
        {title} · {message}
      </p>

      <div
        aria-hidden="true"
        className="mt-4 h-1 w-36 overflow-hidden rounded-full bg-surface-muted sm:w-44"
      >
        <div className="brand-loader-bar h-full w-1/2 rounded-full" />
      </div>

      {trackHold ? (
        <BrandLoaderBeacon
          appName={appName}
          title={title}
          message={message}
          minRoundMs={minRoundMs}
        />
      ) : null}
    </div>
  );
}
