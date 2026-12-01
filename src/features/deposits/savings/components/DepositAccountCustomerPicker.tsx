"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { fetchDepositCustomers } from "../services/deposit-account-client";
import type { DepositCustomer } from "../types/deposit-account.types";

type DirectLookupState =
  | "idle"
  | "loading"
  | "notFound"
  | "ambiguous"
  | "excluded"
  | "error";

type DirectLookupOutcome =
  | { status: "matched"; customer: DepositCustomer }
  | { status: "notFound" | "ambiguous" | "excluded" };

function customerCodeLabel(customer: DepositCustomer): string {
  return customer.refCode || String(customer.id);
}

async function resolveCustomerByIdentifier(
  rawQuery: string,
  kind: "member" | "group",
  branchId: number | null | undefined,
  excludedIds: Set<number>,
  selectedCustomerId: number | undefined,
  signal: AbortSignal,
): Promise<DirectLookupOutcome> {
  const trimmed = rawQuery.trim();
  const normalized = trimmed.toLowerCase();
  const byKeyword = await fetchDepositCustomers(
    {
      kind,
      keyword: trimmed,
      branchId: branchId ?? undefined,
      page: 1,
      perPage: 50,
    },
    signal,
  );
  if (signal.aborted) return { status: "notFound" };

  const exactRef = byKeyword.filter(
    (item) => item.refCode.trim().toLowerCase() === normalized,
  );
  if (exactRef.length === 1) {
    const match = exactRef[0]!;
    if (excludedIds.has(match.id) && match.id !== selectedCustomerId) {
      return { status: "excluded" };
    }
    return { status: "matched", customer: match };
  }
  if (exactRef.length > 1) {
    return { status: "ambiguous" };
  }

  if (/^\d+$/.test(trimmed) && Number(trimmed) > 0) {
    const targetId = Number(trimmed);
    const localIdMatch = byKeyword.find((item) => item.id === targetId);
    const idCandidates = localIdMatch
      ? [localIdMatch]
      : await fetchDepositCustomers(
          {
            kind,
            customerId: targetId,
            branchId: branchId ?? undefined,
            page: 1,
            perPage: 20,
          },
          signal,
        );
    if (signal.aborted) return { status: "notFound" };
    const exactId = idCandidates.filter((item) => item.id === targetId);
    if (exactId.length === 1) {
      const match = exactId[0]!;
      if (excludedIds.has(match.id) && match.id !== selectedCustomerId) {
        return { status: "excluded" };
      }
      return { status: "matched", customer: match };
    }
  }

  return { status: "notFound" };
}

export function DepositAccountCustomerPicker({
  kind,
  label,
  customer,
  onChange,
  excludeIds = [],
  branchId,
  error,
  disabled,
  required,
}: {
  kind: "member" | "group";
  label: string;
  customer: DepositCustomer | null;
  onChange: (customer: DepositCustomer | null) => void;
  excludeIds?: number[];
  branchId?: number | null;
  error?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");
  const common = useTranslations("common");
  const [keyword, setKeyword] = useState("");
  const [rows, setRows] = useState<DepositCustomer[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [directId, setDirectId] = useState(() =>
    customer ? customerCodeLabel(customer) : "",
  );
  const [lookupState, setLookupState] = useState<DirectLookupState>("idle");
  const clearedByTypingRef = useRef(false);
  const manualLookupAbortRef = useRef<AbortController | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => () => manualLookupAbortRef.current?.abort(), []);

  const excludeKey = excludeIds.join(",");
  const search = useCallback((value: string) => {
    setKeyword(value);
    setRows([]);
    setPage(1);
    setHasMore(false);
    setFailed(false);
  }, []);

  useEffect(() => {
    setRows([]);
    setPage(1);
    setHasMore(false);
    setFailed(false);
    clearedByTypingRef.current = false;
    setLookupState("idle");
  }, [kind, branchId, excludeKey]);

  useEffect(() => {
    if (customer) {
      clearedByTypingRef.current = false;
      setDirectId(customerCodeLabel(customer));
      setLookupState("idle");
      return;
    }
    if (clearedByTypingRef.current) {
      clearedByTypingRef.current = false;
      return;
    }
    setDirectId("");
    setLookupState("idle");
  }, [customer]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const timer = window.setTimeout(
      () => {
        fetchDepositCustomers({
          kind,
          keyword: keyword.trim() || undefined,
          branchId: branchId ?? undefined,
          page,
          perPage: 50,
        })
          .then((items) => {
            if (cancelled) return;
            const excluded = new Set(
              excludeKey.split(",").filter(Boolean).map(Number),
            );
            const allowed = items.filter(
              (item) => !excluded.has(item.id) || item.id === customer?.id,
            );
            setRows((current) =>
              page === 1
                ? allowed
                : [
                    ...current,
                    ...allowed.filter(
                      (item) => !current.some((row) => row.id === item.id),
                    ),
                  ],
            );
            setHasMore(items.length === 50);
          })
          .catch(() => {
            if (!cancelled) setFailed(true);
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      },
      page === 1 ? 350 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [branchId, customer?.id, excludeKey, keyword, kind, page, retry]);

  useEffect(() => {
    const trimmed = directId.trim();
    if (customer || disabled || !trimmed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLookupState("loading");
      try {
        const excluded = new Set(
          excludeKey.split(",").filter(Boolean).map(Number),
        );
        const outcome = await resolveCustomerByIdentifier(
          trimmed,
          kind,
          branchId,
          excluded,
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (outcome.status === "matched") {
          setLookupState("idle");
          onChangeRef.current(outcome.customer);
        } else {
          setLookupState(outcome.status);
        }
      } catch {
        if (!controller.signal.aborted) setLookupState("error");
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [branchId, customer, directId, disabled, excludeKey, kind]);

  async function lookupDirectNow() {
    if (customer || disabled) return;
    const trimmed = directId.trim();
    if (!trimmed) return;
    manualLookupAbortRef.current?.abort();
    const controller = new AbortController();
    manualLookupAbortRef.current = controller;
    setLookupState("loading");
    try {
      const excluded = new Set(
        excludeKey.split(",").filter(Boolean).map(Number),
      );
      const outcome = await resolveCustomerByIdentifier(
        trimmed,
        kind,
        branchId,
        excluded,
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (outcome.status === "matched") {
        setLookupState("idle");
        onChangeRef.current(outcome.customer);
      } else {
        setLookupState(outcome.status);
      }
    } catch {
      if (!controller.signal.aborted) setLookupState("error");
    }
  }

  function handleDirectIdChange(next: string) {
    manualLookupAbortRef.current?.abort();
    setDirectId(next);
    setLookupState("idle");
    if (customer) {
      clearedByTypingRef.current = true;
      onChange(null);
    }
  }

  function clearDirectId() {
    manualLookupAbortRef.current?.abort();
    clearedByTypingRef.current = false;
    setDirectId("");
    setLookupState("idle");
    if (customer) onChange(null);
  }

  const options = rows.map((row) => ({
    value: String(row.id),
    label: [row.name, row.refCode, row.mobile].filter(Boolean).join(" · "),
  }));
  if (customer && !options.some((option) => option.value === String(customer.id))) {
    options.unshift({
      value: String(customer.id),
      label: [customer.name, customer.refCode, customer.mobile]
        .filter(Boolean)
        .join(" · "),
    });
  }

  return (
    <FormField label={label} required={required} error={error}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)]">
        <div className="relative">
          <Input
            aria-label={t("form.customerIdPlaceholder")}
            aria-invalid={Boolean(error)}
            disabled={disabled}
            maxLength={150}
            value={directId}
            placeholder={t("form.customerIdPlaceholder")}
            className={directId && !disabled ? "pe-9" : ""}
            onChange={(event) => handleDirectIdChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void lookupDirectNow();
            }}
          />
          {directId && !disabled ? (
            <button
              type="button"
              onClick={clearDirectId}
              aria-label={t("form.customerIdClear")}
              className="absolute inset-y-0 end-2 my-auto h-fit rounded-md p-1 text-muted hover:bg-surface-muted hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <Select
          aria-label={label}
          aria-invalid={Boolean(error)}
          disabled={disabled}
          value={customer ? String(customer.id) : ""}
          placeholder={t("form.customerPlaceholder")}
          searchPlaceholder={t("form.customerSearchPlaceholder")}
          emptyMessage={
            loading
              ? tUi("loading")
              : failed
                ? t("form.customerSearchError")
                : tUi("selectEmpty")
          }
          onSearchChange={search}
          onReachEnd={() => {
            if (hasMore && !loading && !failed) setPage((current) => current + 1);
          }}
          onChange={(value) => {
            if (!value) {
              clearedByTypingRef.current = false;
              onChange(null);
              return;
            }
            onChange(
              rows.find((row) => String(row.id) === value) ??
                (customer && String(customer.id) === value ? customer : null),
            );
          }}
          options={options}
        />
      </div>
      {lookupState !== "idle" ? (
        <p
          role={lookupState === "error" ? "alert" : "status"}
          className="mt-1 text-xs text-muted"
        >
          {lookupState === "loading"
            ? t("form.customerIdLoading")
            : lookupState === "ambiguous"
              ? t("form.customerIdAmbiguous")
              : lookupState === "excluded"
                ? t("form.customerIdExcluded")
                : lookupState === "error"
                  ? t("form.customerIdError")
                  : t("form.customerIdNotFound")}
        </p>
      ) : null}
      {failed ? (
        <div
          className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-600"
          role="alert"
        >
          {t("form.customerSearchError")}{" "}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setRetry((current) => current + 1)}
          >
            {common("retry")}
          </Button>
        </div>
      ) : null}
    </FormField>
  );
}
