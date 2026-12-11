import type { Member, MemberStatus } from "@/features/onboarding/member-registration/types/member.types";
import type { Group, GroupStatus } from "@/features/onboarding/group-management/types/group.types";
import type { DepositCustomer } from "@/features/deposits/savings/types/deposit-account.types";
import type { OpeningCustomer } from "@/features/legacy-opening/services/opening-deposit.schemas";
import type {
  SavingsCustomer,
  SavingsCustomerAccount,
} from "@/features/deposits/savings-transaction/types/savings-transaction.types";

export type {
  Member,
  MemberStatus,
  Group,
  GroupStatus,
  DepositCustomer,
  OpeningCustomer,
  SavingsCustomer,
  SavingsCustomerAccount,
};

export type MemberSearchFilters = {
  branchId?: number;
  centerId?: number;
  groupId?: number;
  statusCd?: MemberStatus;
};

export type GroupSearchFilters = {
  branchId?: number;
  centerId?: number;
  groupTypeCd?: number;
  statusCd?: GroupStatus;
};

export type CustomerKind = "member" | "group";

export type SubscriberItem = {
  id: number;
  code: string;
  name: string;
  branchName: string;
  detail: string;
  member?: Member;
  group?: Group;
};
