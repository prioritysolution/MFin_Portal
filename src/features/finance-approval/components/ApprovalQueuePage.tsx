import "server-only";

import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";
import { financialCapabilitiesForPage, usesDirectSavingsWrites } from "@/lib/api/verified-financial-writes";
import { FinanceApprovalView } from "./FinanceApprovalView";
import type { FinanceApprovalPage } from "../types/finance-approval.types";

export async function approvalMetadata(page: FinanceApprovalPage | "loan" | "kyc") {
  const t = await getTranslations("financeApproval");
  return { title: t(`pages.${page}`) };
}

export async function ApprovalQueuePage({ page }: { page: FinanceApprovalPage }) {
  const user = await getSessionUser();
  const capabilities = page === "deposit" && user ? await financialCapabilitiesForPage() : null;
  return (
    <FinanceApprovalView
      approvalPage={page}
      isHead={user ? isHeadOfficeUser(user) : false}
      branchId={user?.branchId ?? null}
      branchName={user?.branchName ?? ""}
      savingsWritesEnabled={Boolean(user && usesDirectSavingsWrites(user.orgSchema)) || capabilities?.savings_transaction_writes === true}
      settlementWritesEnabled={capabilities?.td_settlement_writes === true}
    />
  );
}
