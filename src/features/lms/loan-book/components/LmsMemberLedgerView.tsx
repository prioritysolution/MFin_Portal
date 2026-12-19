"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField } from "@/components/ui/Form";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import {
  fetchLoanBook,
  fetchLoanMemberLedger,
  isLoanBookClientError,
} from "../services/loan-book-client";
import type {
  LoanBookRow,
  LoanMemberLedgerEntry,
  LoanMemberLedgerResult,
} from "../types/loan-book.types";

export function LmsMemberLedgerView({
  initialLoanAccountId,
}: {
  initialLoanAccountId?: number | null;
}) {
  const t = useTranslations("loanModule.screens.memberLedger");
  const tBook = useTranslations("loanModule.screens.loanBook");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const [accounts, setAccounts] = useState<LoanBookRow[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState(
    initialLoanAccountId ? String(initialLoanAccountId) : "",
  );
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [ledger, setLedger] = useState<LoanMemberLedgerResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const pageMeta = useMemo(
    () => loanModulePage("/lms/member-ledger", "loanModule.screens.memberLedger"),
    [],
  );

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null || !Number.isFinite(val)) return tBook("dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, tBook],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchLoanBook({ page: 1, per_page: 100 }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setAccounts(res.items);
        setSelectedLoanId((curr) =>
          curr || (res.items[0] ? String(res.items[0].loan_account_id) : ""),
        );
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const loadLedger = useCallback(async () => {
    const id = Number(selectedLoanId);
    if (!Number.isInteger(id) || id < 1) {
      setLedger(null);
      return;
    }
    if (fromDate && toDate && toDate < fromDate) {
      setError(tBook("ledger.dateOrderError"));
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await fetchLoanMemberLedger(
        {
          loan_account_id: id,
          from_date: fromDate || undefined,
          to_date: toDate || undefined,
        },
        controller.signal,
      );
      if (!controller.signal.aborted) setLedger(res);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        isLoanBookClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : tBook("errors.ledgerFailed"),
      );
      setLedger(null);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [fromDate, selectedLoanId, tBook, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLedger();
    }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadLedger]);

  const columns = useMemo<DataTableColumn<LoanMemberLedgerEntry>[]>(
    () => [
      {
        id: "entry_date",
        header: tBook("detail.date"),
        cell: (row) => row.entry_date || row.date,
      },
      {
        id: "loan_account_no",
        header: tBook("columns.account"),
        className: "font-mono text-xs",
        cell: (row) => row.loan_account_no,
      },
      {
        id: "entry_type",
        header: tBook("ledger.type"),
        cell: (row) => <Badge tone="neutral">{row.entry_type}</Badge>,
      },
      {
        id: "ref_no",
        header: tBook("detail.refNo"),
        className: "font-mono text-xs",
        cell: (row) => (
          <div>
            <span className="block">{row.ref_no}</span>
            {row.voucher_no ? (
              <span className="text-[11px] text-muted">{row.voucher_no}</span>
            ) : null}
          </div>
        ),
      },
      {
        id: "narration",
        header: tBook("detail.narration"),
        cell: (row) => row.narration,
      },
      {
        id: "debit",
        header: tBook("detail.debit"),
        align: "end",
        cell: (row) => money(row.debit),
      },
      {
        id: "credit",
        header: tBook("detail.credit"),
        align: "end",
        cell: (row) => money(row.credit),
      },
      {
        id: "interest",
        header: tBook("detail.interest"),
        align: "end",
        cell: (row) => money(row.interest),
      },
      {
        id: "balance",
        header: tBook("detail.balance"),
        align: "end",
        className: "font-semibold",
        cell: (row) => money(row.balance),
      },
    ],
    [money, tBook],
  );

  return (
    <ModulePageShell page={pageMeta}>
      <FilterPanel
        onReset={() => {
          setFromDate("");
          setToDate("");
        }}
      >
        <div className="min-w-[16rem] flex-1">
          <SelectField
            label={tBook("columns.account")}
            value={selectedLoanId}
            options={accounts.map((acc) => ({
              value: String(acc.loan_account_id),
              label: `${acc.loan_account_no} — ${acc.member_name} (${acc.scheme_name})`,
            }))}
            placeholder={tBook("ledger.selectAccount")}
            onChange={setSelectedLoanId}
          />
        </div>
        <div className="min-w-[9rem]">
          <DateField label={tBook("ledger.fromDate")} value={fromDate} onChange={setFromDate} />
        </div>
        <div className="min-w-[9rem]">
          <DateField label={tBook("ledger.toDate")} value={toDate} onChange={setToDate} />
        </div>
      </FilterPanel>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {ledger ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
            <span className="text-xs text-muted">{tBook("detail.openingBalance")}</span>
            <p className="mt-1 text-lg font-bold text-foreground">
              {money(ledger.opening_balance)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
            <span className="text-xs text-muted">{tBook("detail.closingBalance")}</span>
            <p className="mt-1 text-lg font-bold text-teal-700 dark:text-teal-300">
              {money(ledger.closing_balance)}
            </p>
          </div>
        </div>
      ) : null}

      <DataTable
        title={t("title")}
        description={t("description")}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={RotateCw}
            onClick={() => void loadLedger()}
          >
            {tCommon("retry")}
          </Button>
        }
        data={ledger?.entries ?? []}
        columns={columns}
        getRowKey={(row, idx) => `${row.loan_account_id}-${row.ref_no}-${idx}`}
        loading={loading}
        error={error != null}
        errorMessage={error ?? undefined}
        onRetry={() => void loadLedger()}
        emptyTitle={tBook("ledger.emptyTitle")}
        emptyMessage={tBook("ledger.emptyMessage")}
        minWidth="840px"
      />
    </ModulePageShell>
  );
}
