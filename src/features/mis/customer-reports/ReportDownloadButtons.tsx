"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/Select";
import { dedupeRequest } from "@/lib/client";
import { downloadWorkbook } from "@/features/legacy-opening/services/opening-download";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

export function ReportDownloadButtons({ url, kind, disabled }: { url: string; kind: string; total?: number | null; disabled?: boolean }) {
  const t = useTranslations("reportDownloads");
  const ui = useTranslations("reportUi");
  const [scope, setScope] = useState("all");
  const [busy, setBusy] = useState<"xlsx" | "pdf" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const user = getStoredAuthUser();
    if (!user) return;
    try {
      sessionStorage.removeItem(`mfin.report-export:${user.orgId}:${user.userId}:${kind}`);
    } catch { /* Storage can be unavailable. */ }
  }, [kind]);

  async function fetchFile(address: string, format: "xlsx" | "pdf") {
    const file = await dedupeRequest(`report-download:${address}`, async (signal) => {
      const response = await fetch(address, { signal, credentials: "same-origin", cache: "no-store" });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string" ? payload.message : t("error");
        throw new Error(message);
      }
      const expected = format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== expected) throw new Error(t("error"));
      return { blob: await response.blob(), disposition: response.headers.get("content-disposition") };
    }, { ttlMs: 0, scope: "auth" });
    await downloadWorkbook(new Response(file.blob, { headers: file.disposition ? { "Content-Disposition": file.disposition } : {} }), `report.${format}`);
  }

  async function download(format: "xlsx" | "pdf") {
    if (busy) return;
    setBusy(format); setError("");
    try {
      await fetchFile(`${url}${url.includes("?") ? "&" : "?"}format=${format}&export_scope=${scope}`, format);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("error"));
    } finally {
      setBusy(null);
    }
  }

  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <Select size="sm" className="w-44 max-w-full" aria-label={t("scope")} value={scope} onChange={setScope} searchable={false} clearable={false} options={[{ value: "all", label: t("all") }, { value: "page", label: t("page") }]} />
    <Select size="sm" className="w-28" aria-label={ui("export")} placeholder={busy ? ui("preparing") : ui("export")} value="" onChange={(value) => { if (value === "xlsx" || value === "pdf") void download(value); }} searchable={false} clearable={false} disabled={disabled || busy != null} options={[{ value: "xlsx", label: t("excel") }, { value: "pdf", label: t("pdf") }]} />
    {error && <p role="alert" className="w-full text-xs text-rose-600">{error}</p>}
  </div>;
}
