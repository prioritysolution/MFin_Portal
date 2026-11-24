"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Building2, KeyRound, QrCode } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TextField } from "@/components/ui/Form";
import { clearStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { clearMenuClientCache } from "@/features/navigation/services/menu-client";
import { clearSupportInbox } from "@/features/support/services/support-inbox";
import { revealConfiguration, type RevealedSecrets } from "../services/virtual-bank-client";
import type { Configuration } from "../services/virtual-account.types";

export function VirtualAccountDetails({ record, bankName, purposeName, canReveal, onClose }: { record: Configuration; bankName: string; purposeName: string; canReveal: boolean; onClose: () => void }) {
  const t = useTranslations("virtualAccountConfig");
  const common = useTranslations("common");
  const [preview, setPreview] = useState<string | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [secrets, setSecrets] = useState<RevealedSecrets | null>(null);
  const [revealError, setRevealError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const revealRequest = useRef<AbortController | null>(null);
  useEffect(() => () => { revealRequest.current?.abort(); }, []);

  function cancelReveal() {
    revealRequest.current?.abort(); revealRequest.current = null;
    setPassword(""); setRevealError(""); setVerifying(false); setAsking(false);
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!password || verifying) return;
    const controller = new AbortController(); revealRequest.current = controller;
    setVerifying(true); setRevealError("");
    try {
      const result = await revealConfiguration(record.id, password, controller.signal);
      if (controller.signal.aborted) return;
      setPassword("");
      if (result.status === 401) {
        clearMenuClientCache(); clearStoredAuthUser(); clearSupportInbox(); window.location.assign("/login"); return;
      }
      if (result.data) { setSecrets(result.data); setAsking(false); }
      else if (result.status === 422 && result.code === "incorrect_password" && (result.remaining === 1 || result.remaining === 2)) setRevealError(t("revealIncorrect", { count: result.remaining }));
      else if (result.status === 429 && result.code === "rate_limited") setRevealError(t("revealRateLimited"));
      else if (result.status === 403) setRevealError(t("revealForbidden"));
      else if (result.status === 404) setRevealError(t("revealMissing"));
      else setRevealError(t("revealFailure"));
    } catch {
      if (!controller.signal.aborted) { setPassword(""); setRevealError(t("revealFailure")); }
    } finally {
      if (!controller.signal.aborted) { revealRequest.current = null; setVerifying(false); }
    }
  }
  useEffect(() => {
    if (!record.hasQrImage) return;
    const controller = new AbortController();
    let url: string | null = null;
    fetch(`/api/master/virtual-ac-config/qr?id=${record.id}`, { signal: controller.signal, cache: "no-store" })
      .then((response) => { if (!response.ok) throw new Error("QR unavailable"); return response.blob(); })
      .then((blob) => { if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setPreview(url); } })
      .catch(() => { if (!controller.signal.aborted) setQrFailed(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [record.id, record.hasQrImage]);

  const accountFields = [
    [t("configName"), record.configName], [t("purpose"), purposeName],
    [t("maxAmount"), record.maxAmount],
    [t("branchCode"), record.branchCode], [t("ifsCode"), record.ifscCode],
    [t("accountNumber"), record.accountNo ? `••••${record.accountNo.slice(-4)}` : ""],
    [t("cifNumber"), record.cifNo], [t("upiId"), record.upiId],
  ];
  const integrationFields = [
    [t("iblTender"), record.tenderId], [t("makerId"), record.makerId], [t("checkerId"), record.checkerId], [t("clientId"), record.clientId],
    [t("secretId"), secrets ? secrets.secret_id ?? "" : record.hasSecretId ? "••••••••" : ""],
    [t("hexKey"), secrets ? secrets.hex_key ?? "" : record.hasHexKey ? "••••••••" : ""], [t("hexIvKey"), secrets ? secrets.hex_iv_key ?? "" : record.hasHexIvKey ? "••••••••" : ""],
  ];
  const details = (items: string[][]) => <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-border bg-surface p-3"><dt className="text-xs font-semibold text-muted">{label}</dt><dd className="mt-1 break-all text-sm font-medium text-slate-900">{value || "—"}</dd></div>)}</dl>;

  return <Modal open onClose={onClose} title={t("viewConfiguration")} subtitle={t("configurationsHint")} size="lg" className="h-[min(80dvh,720px)]" confirmOnClose={false} confirmOnSave={false} footer={<Button variant="secondary" onClick={onClose}>{common("close")}</Button>}>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-brand-soft/40 p-4">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand"><Building2 className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-muted">{t("bank")} · {t("virtualId")} {record.id}</p><p className="mt-0.5 truncate text-base font-semibold text-slate-900">{bankName}</p></div>
        <Badge tone={record.isActive ? "success" : "neutral"}>{t(record.isActive ? "active" : "inactive")}</Badge>
      </div>
      <section className="space-y-3"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Building2 className="h-4 w-4 text-brand" />{t("accountDetails")}</h3>{details(accountFields)}</section>
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><KeyRound className="h-4 w-4 text-brand" />{t("integrationDetails")}</h3>{canReveal && (record.hasSecretId || record.hasHexKey || record.hasHexIvKey) && <Button variant="secondary" size="sm" onClick={() => { if (secrets) setSecrets(null); else setAsking(true); }}>{t(secrets ? "revealHide" : "revealButton")}</Button>}</div>{details(integrationFields)}
        {asking && <form onSubmit={verify} className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4"><p className="text-sm text-muted">{t("revealPrompt")}</p><TextField label={t("revealPassword")} type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={setPassword} error={revealError} required /><div className="flex gap-2"><Button type="submit" loading={verifying} disabled={!password}>{t("revealVerify")}</Button><Button variant="secondary" onClick={cancelReveal}>{common("cancel")}</Button></div></form>}
      </section>
      <section className="space-y-3"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><QrCode className="h-4 w-4 text-brand" />{t("qrUpload")}</h3><div className="rounded-xl border border-border p-3">{preview ? <img src={preview} alt={t("qrPreview")} className="h-28 w-28 rounded-lg border border-border object-contain" /> : <p className="text-sm text-muted">{!record.hasQrImage ? t("noQr") : qrFailed ? t("qrLoadError") : common("loading")}</p>}</div></section>
    </div>
  </Modal>;
}
