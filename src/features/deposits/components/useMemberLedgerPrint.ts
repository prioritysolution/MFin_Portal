"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import {
  fromMemberLedgerTransaction,
  toPrintSavingsTransaction,
} from "@/features/deposits/member-ledger/member-ledger.utils";
import {
  fetchMemberLedgerTransactions,
  isMemberLedgerClientError,
} from "@/features/deposits/member-ledger/services/member-ledger-client";
import type {
  MemberLedgerSectionKey,
  MemberLedgerSummary,
} from "@/features/deposits/member-ledger/types/member-ledger.types";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import {
  fetchSavingsTransactions,
  isSavingsTransactionClientError,
} from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import type {
  SavingsTransaction,
  SavingsTransactionListQuery,
} from "@/features/deposits/savings-transaction/types/savings-transaction.types";

const PRINT_PAGE_SIZE = 200;
const PRINT_MAX_PAGES = 25;
export const MEMBER_LEDGER_PRINT_ROW_LIMIT = PRINT_PAGE_SIZE * PRINT_MAX_PAGES;

type PrintQuery = Omit<SavingsTransactionListQuery, "page" | "perPage"> & {
  section: MemberLedgerSectionKey;
  effectiveMemberId: number | null;
  includePending: boolean;
  sort: "asc" | "desc";
  useMemberLedgerApi: boolean;
};

export type MemberLedgerPrintReport = {
  rows: SavingsTransaction[];
  summary: MemberLedgerSummary | null;
  generatedAt: Date;
  truncated: boolean;
  account: DepositAccount;
  fromDate: string;
  toDate: string;
  sort: "asc" | "desc";
  showFinancialYearOpening: boolean;
};

type PrintContext = Pick<MemberLedgerPrintReport, "account" | "fromDate" | "toDate" | "sort" | "showFinancialYearOpening">;

export function useMemberLedgerPrint() {
  const t = useTranslations("deposits.savingsTransaction");
  const [preparing, setPreparing] = useState(false);
  const [report, setReport] = useState<MemberLedgerPrintReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(
    async (query: PrintQuery, context: PrintContext) => {
      setPreparing(true);
      setError(null);
      try {
        const rows: SavingsTransaction[] = [];
        let summary: MemberLedgerSummary | null = null;
        let expected = 0;

        if (query.useMemberLedgerApi && query.effectiveMemberId) {
          for (let page = 1; page <= PRINT_MAX_PAGES; page += 1) {
            const result = await fetchMemberLedgerTransactions({
              memberId: query.effectiveMemberId,
              accountId: context.account.accountId,
              section: query.section,
              fromDate: query.fromDate,
              toDate: query.toDate,
              includePending: query.includePending,
              sort: query.sort,
              page,
              perPage: PRINT_PAGE_SIZE,
            });
            if (page === 1) summary = result.summary;
            const mapped = result.transactions.map((row) =>
              toPrintSavingsTransaction(fromMemberLedgerTransaction(row), context.account),
            );
            rows.push(...mapped);
            expected = result.meta.total ?? rows.length;
            if (!result.meta.hasMore || mapped.length < PRINT_PAGE_SIZE || rows.length >= expected) {
              break;
            }
          }
        } else {
          for (let page = 1; page <= PRINT_MAX_PAGES; page += 1) {
            const result = await fetchSavingsTransactions({
              accountId: query.accountId,
              groupId: query.groupId,
              depositTypeCd: query.depositTypeCd,
              fromDate: query.fromDate,
              toDate: query.toDate,
              transTypeCd: query.transTypeCd,
              statusCd: query.statusCd,
              search: query.search,
              page,
              perPage: PRINT_PAGE_SIZE,
            });
            const items = result.items ?? [];
            rows.push(...items);
            expected = result.meta?.total ?? rows.length;
            if (items.length < PRINT_PAGE_SIZE || rows.length >= expected) break;
          }
        }

        setReport({
          ...context,
          rows,
          summary,
          generatedAt: new Date(),
          truncated: expected > rows.length,
        });
      } catch (cause) {
        setError(
          isMemberLedgerClientError(cause)
            ? cause.message
            : isSavingsTransactionClientError(cause)
              ? cause.message
              : t("print.failed"),
        );
      } finally {
        setPreparing(false);
      }
    },
    [t],
  );

  const close = useCallback(() => setReport(null), []);

  return {
    report,
    error,
    preparing,
    busy: preparing || report != null,
    start,
    close,
  };
}
