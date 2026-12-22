"use client";

import { useState } from "react";
import { AlertTriangle, CircleDollarSign, Clock, ImageOff, Maximize2, ShieldCheck, UserRound, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDateDMY } from "@/lib/date-format";
import type { SavingsAccountBalance, SavingsCustomerAccount } from "../types/savings-transaction.types";
import { withdrawalMediaSource } from "../utils/withdrawal-media";

export function WithdrawalMedia({ source, label, onExpand }: { source: string | null; label: string; onExpand: (src: string) => void }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return <div className="relative flex h-28 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
    {source && !failed ? <><img src={source} alt={label} className={`h-full w-full object-contain ${loaded ? "" : "opacity-0"}`} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />{!loaded ? <Skeleton className="absolute inset-2" /> : <button type="button" aria-label={label} onClick={() => onExpand(source)} className="absolute right-1 top-1 rounded-md bg-white p-1.5 text-slate-700 shadow-sm"><Maximize2 className="h-4 w-4" /></button>}</> : <div className="flex flex-col items-center gap-1 text-center text-xs text-muted"><ImageOff className="h-5 w-5" />{label}</div>}
  </div>;
}

export function WithdrawalAccountDetails({ selected, balance, balanceError, postingVouchers, writesEnabled, money, onPostVouchers, onRetryBalance }: {
  selected: SavingsCustomerAccount; balance: SavingsAccountBalance | null; balanceError: boolean; postingVouchers: boolean; writesEnabled: boolean; money: (value: number | null) => string; onPostVouchers: () => void; onRetryBalance: () => void;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const w = useTranslations("withdrawalDashboard");
  const [checked, setChecked] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fields = [[t("form.holder"), selected.holderName], [t("form.applNo"), selected.applNo], [t("form.accountNo"), selected.fullAccountNo], [t("picker.columns.group"), selected.groupName], [t("form.groupCode"), selected.groupCode], [t("form.scheme"), [selected.schemeCode, selected.schemeName].filter(Boolean).join(" · ")], [t("form.depositType"), selected.depositTypeDesc], [t("form.branch"), selected.branchName], [t("form.startDate"), balance?.startDate || selected.startDate ? formatDateDMY(balance?.startDate || selected.startDate || "") : "—"]];
  const metrics = [{ label: t("form.balance"), value: balance?.currentBalance ?? selected.currentBalance, Icon: Wallet, tone: "bg-emerald-50 border-emerald-200 text-emerald-900" }, { label: t("form.available"), value: balance?.availableBalance ?? selected.availableBalance, Icon: CircleDollarSign, tone: "bg-emerald-50 border-emerald-200 text-emerald-900" }, { label: t("form.minimumBalance"), value: balance?.minBalance ?? null, Icon: ShieldCheck, tone: "bg-blue-50 border-blue-200 text-blue-900" }, { label: t("form.pendingWithdrawals"), value: balance?.pendingWithdrawals ?? null, Icon: Clock, tone: "bg-amber-50 border-amber-200 text-amber-900" }];
  return <div className="space-y-3 sm:col-span-2">
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="overflow-hidden rounded-xl border border-border bg-surface"><h3 className="flex items-center gap-2 bg-emerald-50 px-4 py-2 font-semibold text-emerald-900"><UserRound className="h-4 w-4" />{w("details")}</h3><dl className="grid grid-cols-1 gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-2">{fields.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-right font-medium">{value || "—"}</dd></div>)}<div className="flex justify-between gap-3"><dt className="text-muted">{t("form.accountStatus")}</dt><dd><Badge tone={selected.statusCd === 1 ? "success" : "warning"} caps={false}>{balance?.statusDesc || selected.statusDesc || "—"}</Badge></dd></div></dl></section>
      <section className="overflow-hidden rounded-xl border border-border bg-surface"><h3 className="flex items-center gap-2 bg-emerald-50 px-4 py-2 font-semibold text-emerald-900"><ShieldCheck className="h-4 w-4" />{w("verification")}</h3><div className="grid grid-cols-2 gap-3 p-3"><div><p className="mb-1 text-xs font-medium">{w("photo")}</p><WithdrawalMedia key={`${selected.accountId}-photo`} source={withdrawalMediaSource(selected.photoUrl, selected.accountId, "photo")} label={w("photoUnavailable")} onExpand={setPreview} /><p className="mt-1 truncate text-center text-xs font-medium">{selected.holderName}</p></div><div><p className="mb-1 text-xs font-medium">{w("signature")}</p><WithdrawalMedia key={`${selected.accountId}-signature`} source={withdrawalMediaSource(selected.signatureUrl, selected.accountId, "signature")} label={w("signatureUnavailable")} onExpand={setPreview} /></div><div className="col-span-2"><CheckboxField label={w("checked")} checked={checked} onChange={setChecked} /></div></div></section>
    </div>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{metrics.map(({ label, value, Icon, tone }) => <div key={label} className={`flex items-center gap-3 rounded-lg border p-3 ${tone}`}><Icon className="h-5 w-5 shrink-0" /><div className="min-w-0"><p className="text-xs">{label}</p><p className="text-base font-bold tabular-nums">{money(value)}</p></div></div>)}</div>
    {balanceError ? <Alert tone="error">{t("form.balanceRequired")} <Button type="button" size="sm" variant="secondary" onClick={onRetryBalance}>{t("form.retryBalance")}</Button></Alert> : null}
    {balance && balance.vouchersMissing > 0 ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" />{t("form.vouchersMissing", { count: balance.vouchersMissing })}</span><Button type="button" variant="secondary" size="sm" loading={postingVouchers} disabled={!writesEnabled} onClick={onPostVouchers}>{t("form.postVouchers")}</Button></div> : null}
    <Modal open={preview != null} onClose={() => setPreview(null)} title={w("preview")} size="lg">{preview ? <img src={preview} alt={w("preview")} className="max-h-[65vh] w-full object-contain" /> : null}</Modal>
  </div>;
}
