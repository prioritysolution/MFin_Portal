import type { LoanAccount } from "@/features/lms/loan-accounts/types/loan-account.types";
import type { LoanBatchRecovery } from "../schemas/loan-batch-recovery.schema";
import { reconcileRecoveredBatch } from "../applications/utils/member-batch-workflow";
import type {
  LoanApplicationDetail,
  LoanApplicationRow,
  LoanApprovalAddResult,
  LoanApprovalRow,
} from "../types/los.types";

export type ResolvedSanctionAccountItem = {
  applicationId: number;
  applicationNo: string;
  memberId: number | null;
  memberName: string;
  sanctionedAmount: number | null;
  loanAccountId: number | null;
  loanAccountNo: string | null;
  accountCreated: boolean;
};

export type SanctionHandoffSummary = {
  primaryApplicationId: number;
  applicationNo: string;
  memberName: string;
  sanctionedAmount: number | null;
  groupId: number | null;
  groupName: string | null;
  batchId: number | null;
  loanAccountId: number | null;
  loanAccountNo: string | null;
  accountCreated: boolean;
  batchMembers: ResolvedSanctionAccountItem[];
  batchMappingIncomplete?: boolean;
};

/** Build safe `/lms/disbursement` href for an explicit verified `loan_account_id`. Returns null if absent. */
export function buildDisbursementHandoffHref(
  loanAccountId: number | null | undefined,
): string | null {
  if (loanAccountId == null || !Number.isInteger(loanAccountId) || loanAccountId < 1) {
    return null;
  }
  return `/lms/disbursement?approval=ready&loan_account_id=${loanAccountId}`;
}

/**
 * Resolve verified loan account identity from approval response, refreshed application,
 * or exact `application_id` account lookup. Never falls back to application_id or batch_id.
 */
export function resolveSanctionedAccountIdentity(params: {
  applicationId: number;
  approvalResult?: LoanApprovalAddResult | null;
  applicationDetail?: LoanApplicationDetail | LoanApplicationRow | null;
  lookedUpAccounts?: readonly LoanAccount[];
}): { loanAccountId: number | null; loanAccountNo: string | null } {
  const fromApproval = params.approvalResult?.loan_account;
  if (
    fromApproval &&
    Number.isInteger(fromApproval.loan_account_id) &&
    fromApproval.loan_account_id > 0 &&
    fromApproval.loan_account_id !== params.applicationId
  ) {
    return {
      loanAccountId: fromApproval.loan_account_id,
      loanAccountNo: fromApproval.loan_account_no || null,
    };
  }
  if (
    fromApproval &&
    Number.isInteger(fromApproval.loan_account_id) &&
    fromApproval.loan_account_id > 0 &&
    fromApproval.loan_account_no
  ) {
    return {
      loanAccountId: fromApproval.loan_account_id,
      loanAccountNo: fromApproval.loan_account_no,
    };
  }

  const detail = params.applicationDetail;
  if (
    detail &&
    detail.application_id === params.applicationId &&
    detail.loan_account_id != null &&
    Number.isInteger(detail.loan_account_id) &&
    detail.loan_account_id > 0
  ) {
    return {
      loanAccountId: detail.loan_account_id,
      loanAccountNo: detail.loan_account_no ?? null,
    };
  }

  const match = params.lookedUpAccounts?.find(
    (acc) => acc.applicationId === params.applicationId && acc.loanAccountId > 0,
  );
  if (match) {
    return {
      loanAccountId: match.loanAccountId,
      loanAccountNo: match.loanAccountNo > 0 ? String(match.loanAccountNo) : null,
    };
  }

  return { loanAccountId: null, loanAccountNo: null };
}

export async function buildSanctionHandoffSummary(params: {
  row: LoanApprovalRow;
  approvalResult: LoanApprovalAddResult;
  sanctionedAmount: number | null;
  fetchDetail: (applicationId: number) => Promise<LoanApplicationDetail | null>;
  fetchAccountsByApp: (applicationId: number) => Promise<LoanAccount[]>;
  fetchGroupApplications?: (groupId: number) => Promise<LoanApplicationRow[]>;
  fetchAccountsByGroup?: (groupId: number) => Promise<LoanAccount[]>;
  fetchBatch?: (batchId: number) => Promise<LoanBatchRecovery>;
}): Promise<SanctionHandoffSummary> {
  const detail = await params.fetchDetail(params.row.loan_application_id).catch(() => null);
  let primaryIdentity = resolveSanctionedAccountIdentity({
    applicationId: params.row.loan_application_id,
    approvalResult: params.approvalResult,
    applicationDetail: detail,
  });

  if (primaryIdentity.loanAccountId == null) {
    const accounts = await params
      .fetchAccountsByApp(params.row.loan_application_id)
      .catch(() => []);
    primaryIdentity = resolveSanctionedAccountIdentity({
      applicationId: params.row.loan_application_id,
      approvalResult: params.approvalResult,
      applicationDetail: detail,
      lookedUpAccounts: accounts,
    });
  }

  const groupId = detail?.group_id ?? null;
  const groupName = detail?.group_id != null ? `#${detail.group_id}` : null;
  const batchId = detail?.batch_id ?? null;

  const batchMembers: ResolvedSanctionAccountItem[] = [];
  let batchMappingIncomplete = false;
  if (batchId != null && params.fetchBatch) {
    try {
      const batch = await params.fetchBatch(batchId);
      await reconcileRecoveredBatch(batch, { batch_id: batchId }, async (id) => {
        const item = await params.fetchDetail(id);
        if (!item) throw new Error("Application unavailable");
        return { application_id: item.application_id, cust_id_primary: item.cust_id_primary, batch_id: item.batch_id ?? null };
      });
      if (batch.group_id !== groupId || !batch.applications.some((app) => app.application_id === params.row.loan_application_id)) throw new Error("Batch mismatch");
      for (const app of batch.applications) {
        const accounts = app.loan_account_id == null ? [] : await params.fetchAccountsByApp(app.application_id);
        const matches = accounts.filter((account) => account.applicationId === app.application_id && account.custIdPrimary === app.member_id && account.loanAccountId === app.loan_account_id && (account.batchId == null || account.batchId === batchId));
        if (app.loan_account_id != null && matches.length !== 1) throw new Error("Account identity mismatch");
        const account = matches[0];
        batchMembers.push({ applicationId: app.application_id, applicationNo: app.application_no ?? String(app.application_id), memberId: app.member_id, memberName: app.member_name ?? "", sanctionedAmount: account?.sanction?.sanctionedAmount ?? null, loanAccountId: account?.loanAccountId ?? null, loanAccountNo: app.loan_account_no == null ? null : String(app.loan_account_no), accountCreated: Boolean(account) });
      }
      const primary = batchMembers.find((item) => item.applicationId === params.row.loan_application_id);
      primaryIdentity = { loanAccountId: primary?.loanAccountId ?? null, loanAccountNo: primary?.loanAccountNo ?? null };
    } catch { batchMembers.length = 0; primaryIdentity = { loanAccountId: null, loanAccountNo: null }; batchMappingIncomplete = true; }
  } else if (batchId != null && groupId != null && params.fetchGroupApplications) {
    const [groupApps, groupAccounts] = await Promise.all([
      params.fetchGroupApplications(groupId).catch(() => []),
      params.fetchAccountsByGroup
        ? params.fetchAccountsByGroup(groupId).catch(() => [])
        : Promise.resolve([]),
    ]);

    const sameBatchApps = groupApps.filter((app) => app.batch_id === batchId);
    for (const app of sameBatchApps) {
      const resolved = resolveSanctionedAccountIdentity({
        applicationId: app.application_id,
        approvalResult:
          app.application_id === params.row.loan_application_id
            ? params.approvalResult
            : null,
        applicationDetail: app,
        lookedUpAccounts: groupAccounts,
      });
      batchMembers.push({
        applicationId: app.application_id,
        applicationNo: app.application_no,
        memberId: app.cust_id_primary ?? null,
        memberName: app.member_name,
        sanctionedAmount:
          app.application_id === params.row.loan_application_id
            ? (params.sanctionedAmount ?? params.approvalResult.sanctioned_amount)
            : (groupAccounts.find((a) => a.applicationId === app.application_id)?.loanAmount ??
              app.appl_amount),
        loanAccountId: resolved.loanAccountId,
        loanAccountNo: resolved.loanAccountNo,
        accountCreated: resolved.loanAccountId != null,
      });
    }
  }

  return {
    primaryApplicationId: params.row.loan_application_id,
    applicationNo: detail?.application_no ?? params.row.application_no,
    memberName: detail?.member_name ?? params.row.member_name,
    sanctionedAmount: params.sanctionedAmount ?? params.approvalResult.sanctioned_amount,
    groupId,
    groupName,
    batchId,
    loanAccountId: primaryIdentity.loanAccountId,
    loanAccountNo: primaryIdentity.loanAccountNo,
    accountCreated: primaryIdentity.loanAccountId != null,
    batchMembers,
    batchMappingIncomplete,
  };
}
