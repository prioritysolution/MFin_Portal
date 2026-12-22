"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, ChevronRight, Search, Users, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TextField } from "@/components/ui/Form";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { meetsSearchThreshold } from "@/components/shared/search";
import {
  DEFAULT_SEARCH_DEBOUNCE_MS,
  isAbortError,
  useAbortableRequest,
  useDebouncedValue,
} from "@/hooks";
import {
  fetchSavingsCustomers,
  isSavingsTransactionClientError,
} from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import type {
  SavingsCustomer,
  SavingsCustomerAccount,
} from "@/features/deposits/savings-transaction/types/savings-transaction.types";

export type SavingsAccountPickerModalProps = {
  open: boolean;
  selectedAccountId: number | null;
  initialKeyword?: string;
  onClose: () => void;
  onSelect: (account: SavingsCustomerAccount) => void;
};

const PAGE_SIZE = 50;
const MIN_CHARS = 2;

function isExactAccountToken(term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  return /^#?\d+$/.test(trimmed) || /^[A-Za-z0-9/-]*\d+[A-Za-z0-9/-]*$/.test(trimmed);
}

export function SavingsAccountPickerModal({
  open,
  selectedAccountId,
  initialKeyword = "",
  onClose,
  onSelect,
}: SavingsAccountPickerModalProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const trimmedInitial = initialKeyword.trim();
  const [draft, setDraft] = useState(trimmedInitial);
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const pagePendingRef = useRef(false);
  const [explicitKeyword, setExplicitKeyword] = useState<string | null>(null);
  const [holder, setHolder] = useState<SavingsCustomer | null>(null);
  const [seenOpen, setSeenOpen] = useState(open);
  const [resultState, setResultState] = useState<{
    key: string;
    query: string;
    customers: SavingsCustomer[];
    total: number;
    lastPage: number;
    error: string | null;
  }>({ key: "", query: "", customers: [], total: 0, lastPage: 1, error: null });

  const { abort, run } = useAbortableRequest();

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setDraft(trimmedInitial);
      setHolder(null);
      setPage(1);
      setExplicitKeyword(
        trimmedInitial === ""
          ? ""
          : meetsSearchThreshold(trimmedInitial, MIN_CHARS, isExactAccountToken)
            ? trimmedInitial
            : null,
      );
    }
  }

  const debouncedDraft = useDebouncedValue(
    draft.trim(),
    DEFAULT_SEARCH_DEBOUNCE_MS,
  );
  const effectiveKeyword =
    explicitKeyword !== null && explicitKeyword === draft.trim()
      ? explicitKeyword
      : debouncedDraft;

  const [seenKeyword, setSeenKeyword] = useState(effectiveKeyword);
  if (effectiveKeyword !== seenKeyword) {
    setSeenKeyword(effectiveKeyword);
    setPage(1);
  }

  const canQuery =
    open &&
    !holder &&
    (effectiveKeyword
      ? meetsSearchThreshold(effectiveKeyword, MIN_CHARS, isExactAccountToken)
      : explicitKeyword === "");

  const requestKey = canQuery ? `${effectiveKeyword}#${page}#${retryCount}` : "";

  useEffect(() => {
    if (!open || !requestKey) {
      abort();
      return;
    }

    let active = true;
    void run((signal) =>
      fetchSavingsCustomers(
        {
          keyword: effectiveKeyword || undefined,
          page,
          perPage: PAGE_SIZE,
        },
        signal,
      ),
    )
      .then((outcome) => {
        if (!active || outcome.status === "aborted") return;
        pagePendingRef.current = false;
        setResultState((previous) => {
          const existing = new Set(previous.customers.map((customer) => `${customer.custTypeCd}-${customer.custId}`));
          return {
            key: requestKey,
            query: effectiveKeyword,
            customers: page > 1 && previous.query === effectiveKeyword
              ? [...previous.customers, ...outcome.data.items.filter((customer) => !existing.has(`${customer.custTypeCd}-${customer.custId}`))]
              : outcome.data.items,
            total: outcome.data.meta?.total ?? outcome.data.items.length,
            lastPage: outcome.data.meta?.lastPage ?? Math.max(1, Math.ceil((outcome.data.meta?.total ?? outcome.data.items.length) / PAGE_SIZE)),
            error: null,
          };
        });
      })
      .catch((err: unknown) => {
        if (!active || isAbortError(err)) return;
        pagePendingRef.current = false;
        setResultState((previous) => ({
          key: requestKey,
          query: effectiveKeyword,
          customers: page > 1 && previous.query === effectiveKeyword ? previous.customers : [],
          total: page > 1 && previous.query === effectiveKeyword ? previous.total : 0,
          lastPage: page > 1 && previous.query === effectiveKeyword ? previous.lastPage : 1,
          error: isSavingsTransactionClientError(err) ? err.message : t("picker.loadError"),
        }));
      });

    return () => {
      active = false;
      abort();
      pagePendingRef.current = false;
    };
  }, [abort, effectiveKeyword, open, page, requestKey, run, t]);

  function submitSearch(event?: FormEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    const keyword = draft.trim();
    if (keyword && !meetsSearchThreshold(keyword, MIN_CHARS, isExactAccountToken)) {
      return;
    }
    setHolder(null);
    setPage(1);
    setExplicitKeyword(keyword);
  }

  function chooseCustomer(customer: SavingsCustomer) {
    if (customer.accounts.length === 1) {
      onSelect(customer.accounts[0]);
      return;
    }
    setHolder(customer);
  }

  const loading = Boolean(requestKey) && resultState.key !== requestKey;
  const hasLoaded = Boolean(requestKey) && resultState.key === requestKey;
  const customers = requestKey && resultState.query === effectiveKeyword ? resultState.customers : [];
  const total = requestKey && resultState.query === effectiveKeyword ? resultState.total : 0;
  const error = hasLoaded ? resultState.error : null;

  const money = (value: number | null) =>
    value == null ? "—" : format.number(value, { style: "currency", currency: "INR" });

  const from = total === 0 ? 0 : 1;
  const to = Math.min(total, customers.length);
  const lastPage = requestKey && resultState.query === effectiveKeyword ? resultState.lastPage : 1;
  function loadNextPage() {
    if (pagePendingRef.current || loading || error || page >= lastPage) return;
    pagePendingRef.current = true;
    setPage((current) => current + 1);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      confirmOnClose={false}
      confirmOnSave={false}
      title={holder ? t("picker.accountsTitle") : t("picker.title")}
      subtitle={holder ? holder.name : t("picker.subtitle")}
      size="lg"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {holder ? (
            <Button type="button" variant="secondary" onClick={() => setHolder(null)}>
              {t("picker.back")}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("picker.close")}
          </Button>
        </div>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {holder ? (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-surface-muted text-start text-xs font-semibold uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start">{t("picker.columns.account")}</th>
                  <th scope="col" className="px-3 py-2 text-start">{t("picker.columns.scheme")}</th>
                  <th scope="col" className="px-3 py-2 text-end">{t("picker.columns.balance")}</th>
                  <th scope="col" className="px-3 py-2 text-end">{t("picker.columns.action")}</th>
                </tr>
              </thead>
              <tbody>
                {holder.accounts.map((account) => {
                  const isSelected = account.accountId === selectedAccountId;
                  return (
                    <tr key={account.accountId} className="border-t border-border hover:bg-surface-muted/60">
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {account.fullAccountNo || account.applNo}
                          </span>
                          {account.statusCd !== 1 && account.statusDesc ? (
                            <Badge tone="warning" caps={false}>
                              {account.statusDesc}
                            </Badge>
                          ) : null}
                        </div>
                        <span className="block text-xs text-muted">{account.depositTypeDesc || "—"}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {[account.schemeCode, account.schemeName].filter(Boolean).join(" · ") || "—"}
                        {account.productDesc ? <span className="block text-xs text-muted">{account.productDesc}</span> : null}
                      </td>
                      <td className="px-3 py-2 text-end text-slate-700">{money(account.currentBalance)}</td>
                      <td className="px-3 py-2 text-end">
                        <Button
                          type="button"
                          size="sm"
                          variant={isSelected ? "success" : "primary"}
                          icon={Check}
                          onClick={() => onSelect(account)}
                        >
                          {isSelected ? t("picker.selected") : t("picker.select")}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <form autoComplete="off" className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={submitSearch}>
              <div className="min-w-0 flex-1">
                <TextField
                  label={t("picker.filter")}
                  value={draft}
                  onChange={(next) => {
                    setDraft(next);
                    setExplicitKeyword(null);
                  }}
                  placeholder={t("form.accountPlaceholder")}
                  autoFocus
                  trailing={
                    draft ? (
                      <button
                        type="button"
                        aria-label={tUi("selectClear")}
                        onClick={() => {
                          setDraft("");
                          setExplicitKeyword("");
                          setPage(1);
                        }}
                        className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : undefined
                  }
                />
              </div>
              <Button type="submit" icon={Search} loading={loading} className="w-full sm:w-auto">
                {t("form.search")}
              </Button>
            </form>

            {draft.trim().length > 0 &&
            !meetsSearchThreshold(draft, MIN_CHARS, isExactAccountToken) ? (
              <p className="text-xs text-muted">
                {tUi("searchMinChars", { count: MIN_CHARS })}
              </p>
            ) : null}

            {error ? <Alert tone="error"><span>{error}</span> <Button type="button" size="sm" variant="secondary" onClick={() => setRetryCount((value) => value + 1)}>{tCommon("retry")}</Button></Alert> : null}

            {!canQuery && !hasLoaded && !loading ? (
              <EmptyState
                className="rounded-xl border border-dashed border-border"
                icon={<Search className="h-5 w-5" aria-hidden="true" />}
                title={tUi("searchPromptTitle")}
                message={tUi("searchPromptMessage", { count: MIN_CHARS })}
              />
            ) : loading && customers.length === 0 ? (
              <div className="space-y-2" aria-label={t("picker.loading")}>
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : !error && customers.length === 0 ? (
              <EmptyState
                className="rounded-xl border border-dashed border-border"
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title={t("picker.empty")}
                message={t("picker.emptyHint")}
              />
            ) : customers.length > 0 ? (
              <div className="max-h-[min(55vh,32rem)] overflow-auto rounded-xl border border-border" onScroll={(event) => {
                const target = event.currentTarget;
                if (target.scrollHeight - target.scrollTop - target.clientHeight < 80) loadNextPage();
              }}>
                <table className="w-full min-w-[40rem] text-sm">
                  <thead className="sticky top-0 z-10 bg-surface-muted text-start text-xs font-semibold uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-3.5 py-2.5 text-start">{t("picker.columns.code")}</th>
                      <th scope="col" className="px-3.5 py-2.5 text-start">{t("picker.columns.account")}</th>
                      <th scope="col" className="px-3.5 py-2.5 text-start">{t("picker.columns.name")}</th>
                      <th scope="col" className="px-3.5 py-2.5 text-start">{t("picker.columns.group")}</th>
                      <th scope="col" className="px-3.5 py-2.5 text-start">{t("picker.columns.type")}</th>
                      <th scope="col" className="px-3.5 py-2.5 text-end">{t("picker.columns.balance")}</th>
                      <th scope="col" className="px-3.5 py-2.5 text-end">{t("picker.columns.action")}</th>
                    </tr>
                  </thead>
                  <tbody className={loading ? "opacity-60" : undefined}>
                    {customers.map((customer) => {
                      const primary = customer.accounts[0] ?? null;
                      const singleAccount = customer.accounts.length === 1 ? primary : null;
                      const isSelected = singleAccount?.accountId === selectedAccountId;
                      return (
                        <tr
                          key={`${customer.custTypeCd}-${customer.custId}`}
                          className="border-t border-border hover:bg-surface-muted/60"
                        >
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-slate-700">
                            {customer.refCode || String(customer.custId)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            {primary ? (
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-xs font-semibold text-slate-900">
                                    {primary.fullAccountNo || primary.applNo}
                                  </span>
                                  {customer.accounts.length > 1 ? (
                                    <Badge tone="info" caps={false}>
                                      +{customer.accounts.length - 1}
                                    </Badge>
                                  ) : primary.statusCd !== 1 && primary.statusDesc ? (
                                    <Badge tone="warning" caps={false}>
                                      {primary.statusDesc}
                                    </Badge>
                                  ) : null}
                                </div>
                                <span className="block text-xs text-muted">
                                  {[primary.schemeCode, primary.schemeName].filter(Boolean).join(" · ") || "—"}
                                </span>
                              </div>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-slate-900">
                            {customer.name || "—"}
                            {customer.mobileNo ? <span className="block text-xs font-normal text-muted">{customer.mobileNo}</span> : null}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-700">
                            {customer.groupName || "—"}
                            {customer.groupCode ? <span className="block font-mono text-xs text-muted">{customer.groupCode}</span> : null}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            {customer.custTypeDesc ? (
                              <Badge tone="neutral" caps={false}>
                                {customer.custTypeDesc}
                              </Badge>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-end font-medium tabular-nums text-slate-800">
                            {singleAccount ? money(singleAccount.currentBalance) : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-end">
                            <Button
                              type="button"
                              size="sm"
                              variant={isSelected ? "success" : "primary"}
                              icon={Check}
                              disabled={customer.accounts.length === 0}
                              onClick={() => chooseCustomer(customer)}
                            >
                              {isSelected ? t("picker.selected") : t("picker.select")}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}

            {total > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>{t("picker.showing", { from, to, total })}</span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={ChevronRight}
                    disabled={loading || (!error && page >= lastPage)}
                    onClick={() => { if (error) setRetryCount((value) => value + 1); else loadNextPage(); }}
                  >
                    {error ? tCommon("retry") : t("picker.next")}
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
