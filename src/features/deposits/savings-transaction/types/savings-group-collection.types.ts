import type { z } from "zod";
import type { groupCollectionInputSchema, groupCollectionTypeSchema } from "../schemas/savings-group-collection.schema";

export type GroupCollectionInput = z.infer<typeof groupCollectionInputSchema>;
export type GroupCollectionType = z.infer<typeof groupCollectionTypeSchema>;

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
