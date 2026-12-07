import type { z } from "zod";
import { isoDateToApi } from "@/lib/date-format";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { groupCollectionBatchDto, groupCollectionBatchSummaryDto, groupCollectionMembersDto } from "../schemas/savings-group-collection.schema";
import type { GroupCollectionBatch, GroupCollectionBatchSummary, GroupCollectionInput, GroupCollectionMember } from "../types/savings-group-collection.types";

export function mapGroupCollectionMembers(dto: z.infer<typeof groupCollectionMembersDto>): GroupCollectionMember[] {
  return dto.members.map((member) => ({
    serialNo: member.serial_no,
    memberId: member.member_id,
    memberNo: String(member.member_no),
    name: member.member_name,
    // The members endpoint returns eligible SB accounts. Respect an explicit type if provided.
    accounts: member.accounts
      .filter((account) => account.deposit_type_cd == null || account.deposit_type_cd === SAVINGS_DEPOSIT_TYPE)
      .map((account) => ({
        accountId: account.account_id,
        accountNo: String(account.account_no),
        availableBalance: account.available_balance,
      })),
  }));
}

export function mapGroupCollectionBatch(dto: z.infer<typeof groupCollectionBatchDto>): GroupCollectionBatch {
  return {
    batchId: dto.batch_id,
    groupId: dto.group_id,
    transactionType: dto.trans_type_cd,
    items: dto.items.map((item) => ({
      memberId: item.member_id,
      accountId: item.account_id,
      transactionId: item.trans_id,
      transactionNo: item.trans_no,
      status: item.status_cd,
      amount: item.amount,
      balanceAfter: item.balance_after,
      voucherId: item.voucher_id ?? null,
    })),
  };
}

export function mapGroupCollectionBatchSummary(dto: z.infer<typeof groupCollectionBatchSummaryDto>): GroupCollectionBatchSummary {
  return {
    batchId: dto.batch_id,
    groupId: dto.group_id,
    groupCode: dto.group_code ?? "",
    groupName: dto.group_name ?? "",
    branchId: dto.branch_id,
    transactionType: dto.trans_type_cd,
    transactionDate: dto.trans_date ?? null,
    createdAt: dto.created_at ?? null,
    memberCount: dto.member_count,
    totalAmount: dto.total_amount,
    postedCount: dto.posted_count,
    pendingCount: dto.pending_count,
    rejectedCount: dto.rejected_count,
  };
}

export function mapGroupCollectionInput(input: GroupCollectionInput) {
  return {
    group_id: input.groupId,
    request_id: input.requestId,
    trans_mode: input.mode,
    trans_date: input.transDate ? (isoDateToApi(input.transDate) ?? input.transDate) : undefined,
    effect_date: input.effectDate ? (isoDateToApi(input.effectDate) ?? input.effectDate) : undefined,
    fo_id: input.foId,
    ledger_narration: input.narration,
    remarks: input.remarks,
    items: input.items.map((item) => ({
      member_id: item.memberId,
      account_id: item.accountId,
      amount: item.amount,
    })),
  };
}
