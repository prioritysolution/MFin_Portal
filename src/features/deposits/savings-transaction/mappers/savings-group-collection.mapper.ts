import type { z } from "zod";
import type { groupCollectionBatchDto, groupCollectionMembersDto } from "../schemas/savings-group-collection.schema";
import type { GroupCollectionBatch, GroupCollectionInput, GroupCollectionMember } from "../types/savings-group-collection.types";

export function mapGroupCollectionMembers(dto: z.infer<typeof groupCollectionMembersDto>): GroupCollectionMember[] {
  return dto.members.map((member) => ({
    serialNo: member.serial_no,
    memberId: member.member_id,
    memberNo: String(member.member_no),
    name: member.member_name,
    accounts: member.accounts.map((account) => ({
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

export function mapGroupCollectionInput(input: GroupCollectionInput) {
  return {
    group_id: input.groupId,
    request_id: input.requestId,
    trans_mode: input.mode,
    trans_date: input.transDate,
    effect_date: input.effectDate,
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
