"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { bffGet, bffMutate, dedupeRequest, isBffClientError } from "@/lib/client";
import { useAbortableRequest } from "@/hooks";
import { downloadWorkbook } from "@/features/legacy-opening/services/opening-download";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

type ExportJob = { export_id: string; status: "queued" | "running" | "ready" | "failed"; retryAfter: number };

function waitForExportPoll(seconds: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, Math.min(2_147_000_000, Math.max(1, seconds) * 1000));
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function ReportDownloadButtons({ url, kind, disabled }: { url: string; kind: string; total?: number | null; disabled?: boolean }) {
  const t = useTranslations("reportDownloads");
  const ui = useTranslations("reportUi");
  const ts = useTranslations("savingsBatchReport");
  const fallback = useTranslations("reportDownloadFallback");
  const { abort, begin } = useAbortableRequest();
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

  async function fetchFile(address: string, format: "xlsx" | "pdf", signal: AbortSignal) {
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
    }, { ttlMs: 0, scope: "auth", signal });
    signal.throwIfAborted();
    await downloadWorkbook(new Response(file.blob, { headers: file.disposition ? { "Content-Disposition": file.disposition } : {} }), `report.${format}`);
  }

  async function download(format: "xlsx" | "pdf") {
    if (busy) return;
    setBusy(format); setError("");
    const { signal, isCurrent } = begin();
    try {
      if (scope === "queued" && kind === "savings-collection") {
        const filters = new URL(url, window.location.origin).searchParams;
        filters.delete("page");
        filters.delete("per_page");
        filters.delete("export_scope");
        let job = await bffMutate<ExportJob>("/api/mis/report-exports", { ...Object.fromEntries(filters), kind, format }, { signal });
        const query = new URLSearchParams({ export_id: job.export_id });
        while (job.status === "queued" || job.status === "running") {
          await waitForExportPoll(job.retryAfter, signal);
          job = await bffGet<ExportJob>(`/api/mis/report-exports/status?${query}`, { signal, dedupeKey: `report-export-status:${query}`, scope: "auth", ttlMs: 0 });
        }
        if (job.status !== "ready") throw new Error(t("error"));
        await fetchFile(`/api/mis/report-exports/download?${query}`, format, signal);
      } else {
        await fetchFile(`${url}${url.includes("?") ? "&" : "?"}format=${format}&export_scope=${scope}`, format, signal);
      }
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error || isBffClientError(err) ? err.message : t("error"));
    } finally {
      if (isCurrent()) setBusy(null);
    }
  }

  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <Select size="sm" className="w-44 max-w-full" aria-label={t("scope")} value={scope} onChange={setScope} searchable={false} clearable={false} disabled={busy != null} options={[{ value: "all", label: t("all") }, { value: "page", label: t("page") }, ...(kind === "savings-collection" ? [{ value: "queued", label: ts("queuedExport") }] : [])]} />
    <Select size="sm" className="w-28" aria-label={ui("export")} placeholder={busy ? ui("preparing") : ui("export")} value="" onChange={(value) => { if (value === "xlsx" || value === "pdf") void download(value); }} searchable={false} clearable={false} disabled={disabled || busy != null} options={[{ value: "xlsx", label: t("excel") }, { value: "pdf", label: t("pdf") }]} />
    {busy && scope === "queued" && <Button type="button" size="sm" variant="secondary" onClick={() => { abort(); setBusy(null); }}>{fallback("stopChecking")}</Button>}
    {error && <p role="alert" className="w-full text-xs text-rose-600">{error}</p>}
  </div>;
}
