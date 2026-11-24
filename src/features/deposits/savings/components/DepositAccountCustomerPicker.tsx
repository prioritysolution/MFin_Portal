"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FormField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { fetchDepositCustomers } from "../services/deposit-account-client";
import type { DepositCustomer } from "../types/deposit-account.types";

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
  const excludeKey = excludeIds.join(",");
  const search = useCallback((value: string) => {
    setKeyword(value); setRows([]); setPage(1); setHasMore(false); setFailed(false);
  }, []);

  useEffect(() => { setRows([]); setPage(1); setHasMore(false); setFailed(false); }, [kind, branchId, excludeKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setFailed(false);
    const timer = window.setTimeout(() => {
      fetchDepositCustomers({
        kind,
        keyword: keyword.trim() || undefined,
        branchId: branchId ?? undefined,
        page, perPage: 50,
      })
        .then((items) => {
          if (cancelled) return;
          const excluded = new Set(excludeKey.split(",").filter(Boolean).map(Number));
          const allowed = items.filter((item) => !excluded.has(item.id) || item.id === customer?.id);
          setRows((current) => page === 1 ? allowed : [...current, ...allowed.filter((item) => !current.some((row) => row.id === item.id))]);
          setHasMore(items.length === 50);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        }).finally(() => { if (!cancelled) setLoading(false); });
    }, page === 1 ? 350 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [branchId, customer?.id, excludeKey, keyword, kind, page, retry]);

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
      <Select
        aria-label={label}
        aria-invalid={Boolean(error)}
        disabled={disabled}
        value={customer ? String(customer.id) : ""}
        placeholder={t("form.customerPlaceholder")}
        searchPlaceholder={t("form.customerSearchPlaceholder")}
        emptyMessage={loading ? tUi("loading") : failed ? t("form.customerSearchError") : tUi("selectEmpty")}
        onSearchChange={search}
        onReachEnd={() => { if (hasMore && !loading && !failed) setPage((current) => current + 1); }}
        onChange={(value) => {
          if (!value) {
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
      {failed && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-600" role="alert">{t("form.customerSearchError")} <Button size="sm" variant="secondary" onClick={() => setRetry((current) => current + 1)}>{common("retry")}</Button></div>}
    </FormField>
  );
}
