import { getTranslations } from "next-intl/server";
import {
  ServiceUnavailableScreen,
  type ServiceUnavailableReason,
} from "@/components/shared/ServiceUnavailableScreen";
import { isProductionEnv, validateServerEnv } from "@/lib/config/env";

export const dynamic = "force-dynamic";

type ServiceUnavailablePageProps = {
  searchParams: Promise<{ reason?: string }>;
};

function normalizeReason(raw: string | undefined): ServiceUnavailableReason {
  if (raw === "config" || raw === "backend" || raw === "forbidden" || raw === "error") {
    return raw;
  }
  return "backend";
}

export default async function ServiceUnavailablePage({
  searchParams,
}: ServiceUnavailablePageProps) {
  const [{ reason: rawReason }, t] = await Promise.all([
    searchParams,
    getTranslations("serviceUnavailable"),
  ]);

  const reason = normalizeReason(rawReason);
  const envStatus = validateServerEnv();
  const showMissingKeys =
    reason === "config" &&
    !envStatus.ok &&
    !isProductionEnv() &&
    process.env.NODE_ENV !== "production";

  const copyByReason: Record<
    ServiceUnavailableReason,
    { statusLabel: string; title: string; message: string }
  > = {
    config: {
      statusLabel: t("configStatus"),
      title: t("configTitle"),
      message: t("configMessage"),
    },
    backend: {
      statusLabel: t("backendStatus"),
      title: t("backendTitle"),
      message: t("backendMessage"),
    },
    forbidden: {
      statusLabel: t("forbiddenStatus"),
      title: t("forbiddenTitle"),
      message: t("forbiddenMessage"),
    },
    error: {
      statusLabel: t("errorStatus"),
      title: t("errorTitle"),
      message: t("errorMessage"),
    },
  };

  const copy = copyByReason[reason];

  return (
    <ServiceUnavailableScreen
      reason={reason}
      statusLabel={copy.statusLabel}
      title={copy.title}
      message={copy.message}
      retryLabel={t("retry")}
      homeLabel={t("home")}
      homeHref="/dashboard"
      configHint={showMissingKeys ? t("configHint") : undefined}
      missingKeys={showMissingKeys ? envStatus.issues.map((issue) => issue.key) : undefined}
    />
  );
}
