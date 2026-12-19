"use client";

import { ArrowLeft, CloudOff, RefreshCw, ServerCrash, Settings2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";

export type ServiceUnavailableReason = "config" | "backend" | "forbidden" | "error";

type ServiceUnavailableScreenProps = {
  reason?: ServiceUnavailableReason;
  title: string;
  message: string;
  statusLabel: string;
  retryLabel: string;
  homeLabel?: string;
  homeHref?: string;
  missingKeys?: string[];
  configHint?: string;
  onRetry?: () => void;
  fullHeight?: boolean;
};

function iconForReason(reason: ServiceUnavailableReason) {
  if (reason === "config") return Settings2;
  if (reason === "backend") return CloudOff;
  if (reason === "forbidden") return ShieldAlert;
  return ServerCrash;
}

export function ServiceUnavailableScreen({
  reason = "backend",
  title,
  message,
  statusLabel,
  retryLabel,
  homeLabel,
  homeHref = "/dashboard",
  missingKeys,
  configHint,
  onRetry,
  fullHeight = true,
}: ServiceUnavailableScreenProps) {
  const Icon = iconForReason(reason);
  const handleRetry = onRetry ?? (() => window.location.reload());

  return (
    <div
      role="alert"
      className={`error-state flex w-full items-center justify-center px-4 py-10 text-center ${
        fullHeight ? "min-h-dvh bg-background" : "min-h-[60vh]"
      }`}
    >
      <div className="error-state-card relative w-full max-w-lg overflow-hidden rounded-3xl border border-border bg-surface px-6 py-9 shadow-[var(--shadow-card)] sm:px-10 sm:py-10">
        <div className="error-state-sheen pointer-events-none absolute inset-0" aria-hidden="true" />
        <div
          className="error-state-blob error-state-blob--one pointer-events-none absolute -top-8 -right-6 h-24 w-24 rounded-full bg-accent-rose-soft/80 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="error-state-blob error-state-blob--two pointer-events-none absolute -bottom-8 -left-6 h-24 w-24 rounded-full bg-accent-rose-soft/50 blur-2xl"
          aria-hidden="true"
        />

        <div className="error-state-icon-wrap relative z-10 mx-auto mb-5 flex h-20 w-20 items-center justify-center">
          <span className="error-state-wave error-state-wave--1 absolute inset-0 rounded-full" aria-hidden="true" />
          <span className="error-state-wave error-state-wave--2 absolute inset-0 rounded-full" aria-hidden="true" />
          <span className="error-state-wave error-state-wave--3 absolute inset-0 rounded-full" aria-hidden="true" />
          <span className="error-state-orbit absolute inset-[0.25rem]" aria-hidden="true" />
          <span className="error-state-glow absolute inset-4 rounded-full bg-accent-rose-soft blur-[3px]" aria-hidden="true" />
          <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-rose-soft text-accent-rose ring-1 ring-border">
            <Icon className="error-state-icon h-6 w-6" aria-hidden="true" strokeWidth={1.75} />
          </span>
        </div>

        <div className="error-state-copy relative z-10 space-y-2.5">
          <span className="error-state-status inline-flex items-center gap-1.5 rounded-full border border-border bg-accent-rose-soft px-3 py-0.5 text-[11px] font-semibold tracking-wide text-accent-rose uppercase">
            <span className="error-state-status-dot h-1.5 w-1.5 rounded-full bg-accent-rose" />
            {statusLabel}
          </span>

          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {title}
          </h1>

          <p className="mx-auto max-w-md text-sm leading-relaxed text-muted">
            {message}
          </p>

          {missingKeys && missingKeys.length > 0 ? (
            <div className="mx-auto mt-3 max-w-md rounded-xl border border-border bg-surface-muted px-4 py-3 text-left">
              {configHint ? (
                <p className="mb-1.5 text-xs font-semibold text-foreground">{configHint}</p>
              ) : null}
              <ul className="space-y-1 font-mono text-xs text-muted">
                {missingKeys.map((key) => (
                  <li key={key}>• {key}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="error-state-action relative z-10 mt-6 flex flex-wrap items-center justify-center gap-3">
          {reason !== "forbidden" ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              className="error-state-retry min-w-[8.5rem]"
              icon={RefreshCw}
              onClick={handleRetry}
            >
              {retryLabel}
            </Button>
          ) : null}

          {homeLabel && reason !== "config" ? (
            <a
              href={homeHref}
              className="btn btn-secondary inline-flex items-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {homeLabel}
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
