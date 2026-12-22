import type { z } from "zod";
import type { groupCollectionInputSchema, groupCollectionTypeSchema } from "../schemas/savings-group-collection.schema";

export type GroupCollectionInput = z.infer<typeof groupCollectionInputSchema>;
export type GroupCollectionType = z.infer<typeof groupCollectionTypeSchema>;

export type GroupCollectionBatchListQuery = {
  groupId?: number;
  transactionType?: GroupCollectionType;
  keyword?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  perPage?: number;
};

export type GroupCollectionBatchSummary = {
  batchId: number;
  groupId: number;
  groupCode: string;
  groupName: string;
  branchId: number;
  transactionType: GroupCollectionType;
  transactionDate: string | null;
  createdAt: string | null;
  memberCount: number;
  totalAmount: number;
  postedCount: number;
  pendingCount: number;
  rejectedCount: number;
  utrNo?: string | null;
};

export type GroupCollectionBatchList = {
  items: GroupCollectionBatchSummary[];
  meta: { total: number; page: number; perPage: number; lastPage: number; hasMore: boolean };
};

export type GroupCollectionMember = {
  serialNo: number;
  memberId: number;
  memberNo: string;
  name: string;
  accounts: {
    accountId: number;
    accountNo: string;
    schemeName: string | null;
    startDate?: string | null;
    photoUrl?: string | null;
    signatureUrl?: string | null;
    prodTypeCd: number | null;
    availableBalance: number;
  }[];
};

export type GroupCollectionBatch = {
  batchId: number;
  groupId: number;
  transactionType: GroupCollectionType;
  approvalScope: string | null;
  pendingCount: number;
  postedCount: number;
  rejectedCount: number;
  utrNo?: string | null;
  items: {
    memberId: number;
    accountId: number;
    transactionId: number;
    transactionNo: string;
    memberName: string | null;
    accountNo: string | null;
    status: 1 | 2 | 3;
    canApprove: boolean;
    amount: number;
    balanceAfter: number | null;
    voucherId: number | null;
    voucherNo?: string | null;
    utrNo?: string | null;
  }[];
};

export type GroupCollectionBatchDecisionInput = {
  batchId: number;
  approve: boolean;
  remarks?: string;
};
