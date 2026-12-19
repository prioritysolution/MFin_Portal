"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import {
  ServiceUnavailableScreen,
  type ServiceUnavailableReason,
} from "@/components/shared/ServiceUnavailableScreen";

export type RouteErrorProps = {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
};

function classifyRouteError(error: unknown): ServiceUnavailableReason {
  if (!(error instanceof Error)) return "error";
  const msg = error.message.toLowerCase();
  if (
    error.name === "EnvConfigError" ||
    msg.includes("environment configuration") ||
    msg.includes("next_public_") ||
    msg.includes("auth_session_secret")
  ) {
    return "config";
  }
  if (
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("econnrefused") ||
    msg.includes("fetch failed") ||
    msg.includes("unreachable")
  ) {
    return "backend";
  }
  return "error";
}

export function LocaleErrorFallback({
  error,
  retry,
  reset,
  fullHeight = true,
  logTag = "[route-error]",
}: RouteErrorProps & { fullHeight?: boolean; logTag?: string }) {
  const t = useTranslations("serviceUnavailable");

  useEffect(() => {
    console.error(logTag, error);
  }, [error, logTag]);

  const reason = classifyRouteError(error);
  const copy =
    reason === "config"
      ? {
          statusLabel: t("configStatus"),
          title: t("configTitle"),
          message: t("configMessage"),
        }
      : reason === "backend"
        ? {
            statusLabel: t("backendStatus"),
            title: t("backendTitle"),
            message: t("backendMessage"),
          }
        : {
            statusLabel: t("errorStatus"),
            title: t("errorTitle"),
            message: t("errorMessage"),
          };

  return (
    <ServiceUnavailableScreen
      reason={reason}
      fullHeight={fullHeight}
      statusLabel={copy.statusLabel}
      title={copy.title}
      message={copy.message}
      retryLabel={t("retry")}
      homeLabel={t("home")}
      homeHref="/dashboard"
      onRetry={() => (retry ?? reset ?? (() => window.location.reload()))()}
    />
  );
}
