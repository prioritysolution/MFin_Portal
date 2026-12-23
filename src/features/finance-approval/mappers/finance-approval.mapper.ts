import type { z } from "zod";
import type {
  FinanceApprovalActionInput,
  FinanceApprovalItem,
  FinanceApprovalMeta,
} from "../types/finance-approval.types";
import type {
  financeApprovalItemDtoSchema,
  financeApprovalMetaDtoSchema,
} from "../schemas/finance-approval.schema";

type ItemDto = z.infer<typeof financeApprovalItemDtoSchema>;
type MetaDto = z.infer<typeof financeApprovalMetaDtoSchema>;

export function mapFinanceApprovalItem(dto: ItemDto): FinanceApprovalItem {
  const opening = dto.opening_transaction;
  const openingRef =
    typeof opening === "string"
      ? opening.trim() || null
      : opening
        ? opening.trans_no?.trim() || (opening.trans_id != null ? `#${opening.trans_id}` : null)
        : null;
  const openingObj = opening && typeof opening === "object" ? opening : null;
  return {
    itemType: dto.item_type,
    recordId: dto.record_id,
    referenceNo: dto.reference_no,
    title: dto.title,
    partyName: dto.party_name,
    amount: dto.amount,
    branchId: dto.branch_id,
    branchName: dto.branch_name,
    statusCode: dto.status_cd,
    statusDescription: dto.status_desc,
    requestedBy: dto.requested_by,
    requestedByName: dto.requested_by_name,
    requestedAt: dto.requested_at,
    canApprove: dto.can_approve,
    requiresSeparateChecker: dto.requires_separate_checker ?? null,
    loanFee: dto.loan_fee ? { applicationId: dto.loan_fee.application_id, applicationNo: dto.loan_fee.application_no ?? null, stageCode: dto.loan_fee.stage_cd, requiresSeparateChecker: dto.loan_fee.requires_separate_checker } : null,
    ...(dto.can_reject != null ? { canReject: dto.can_reject } : {}),
    settlementTypeCode: dto.settlement_type_cd ?? null,
    paymentModeCode: dto.payment_mode_cd ?? openingObj?.payment_mode_cd ?? null,
    utrNo: dto.utr_no ?? (openingObj?.utr_no?.trim() || null),
    openingTransactionRef: openingRef,
    closure: dto.closure ?? null,
    transfer: dto.transfer
      ? {
          source: {
            accountId: dto.transfer.source.account_id,
            accountNo: dto.transfer.source.account_no,
            transactionId: dto.transfer.source.transaction_id,
            transactionNo: dto.transfer.source.transaction_no,
          },
          destination: {
            accountId: dto.transfer.destination.account_id,
            accountNo: dto.transfer.destination.account_no,
            transactionId: dto.transfer.destination.transaction_id,
            transactionNo: dto.transfer.destination.transaction_no,
          },
        }
      : null,
  };
}

export function mapFinanceApprovalMeta(dto: MetaDto): FinanceApprovalMeta {
  return {
    total: dto.total,
    page: dto.page,
    perPage: dto.per_page,
    lastPage: dto.last_page,
    hasMore: dto.has_more ?? dto.page < dto.last_page,
  };
}

export function mapFinanceApprovalAction(input: FinanceApprovalActionInput) {
  return {
    item_type: input.itemType,
    record_id: input.recordId,
    approve: input.approve,
    remarks: input.remarks || null,
  };
}
