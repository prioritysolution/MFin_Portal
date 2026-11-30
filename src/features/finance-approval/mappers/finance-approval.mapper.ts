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
