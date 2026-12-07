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
  accounts: { accountId: number; accountNo: string; availableBalance: number }[];
};

export type GroupCollectionBatch = {
  batchId: number;
  groupId: number;
  transactionType: GroupCollectionType;
  items: {
    memberId: number;
    accountId: number;
    transactionId: number;
    transactionNo: string;
    status: 1 | 2 | 3;
    amount: number;
    balanceAfter: number | null;
    voucherId: number | null;
  }[];
};
