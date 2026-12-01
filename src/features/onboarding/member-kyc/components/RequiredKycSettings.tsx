"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { fetchGeneralSettings } from "@/features/master/general-settings/services/general-settings-client";

const codes = ["PanReq", "UidReq", "VoterReq"] as const;
type Code = (typeof codes)[number];

export function RequiredKycSettings({ open }: { open: boolean }) {
  const t = useTranslations("onboarding.requiredKycSettings");
  const [required, setRequired] = useState<Code[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setRequired(null);
    setFailed(false);
    fetchGeneralSettings(controller.signal)
      .then((rows) => {
        if (codes.some((code) => !rows.some((row) => row.code === code))) {
          setFailed(true);
          return;
        }
        setRequired(codes.filter((code) => rows.some((row) => row.code === code && row.isActive)));
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);

  if (failed) return <Alert tone="warning">{t("unavailable")}</Alert>;
  if (!required) return <Alert tone="info">{t("loading")}</Alert>;
  return (
    <Alert tone="info">
      {required.length ? t("required", { documents: required.map((code) => t(code)).join(", ") }) : t("none")}
    </Alert>
  );
}
