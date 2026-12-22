export type MakerCheckerDto = {
  id: number; vouch_type_cd: number; voucher_mode_cd: number | null; trans_source: number | null;
  approval_policy_cd: number; threshold_amt: string; checker_role_id: number | null; is_active: boolean;
  vouch_type_desc?: string | null; voucher_mode_desc?: string | null; trans_source_desc?: string | null;
  approval_policy_desc?: string | null; checker_role_name?: string | null; created_by?: number | null;
  created_at?: string | null; updated_by?: number | null; updated_at?: string | null;
};
export type MakerCheckerRule = {
  id: number; voucherType: number; voucherMode: number | null; transSource: number | null;
  approvalPolicy: number; thresholdAmount: string; checkerRoleId: number | null; isActive: boolean;
  voucherTypeDesc: string | null; voucherModeDesc: string | null; transSourceDesc: string | null;
  approvalPolicyDesc: string | null; checkerRoleName: string | null; createdBy: number | null;
  createdAt: string | null; updatedBy: number | null; updatedAt: string | null;
};
export type MakerCheckerListQuery = { page?: number; perPage?: number; id?: number; voucherType?: number; isActive?: number };
export type PaginationMetaDto = { total: number; page: number; per_page: number; last_page: number; has_more: boolean };
export type PaginationMeta = { total: number; page: number; perPage: number; lastPage: number; hasMore: boolean };
export type MakerCheckerListResult = { items: MakerCheckerRule[]; meta: PaginationMeta | null };
export type MakerCheckerCreateInput = { voucherType: number; voucherMode: number | null; transSource: number | null; approvalPolicy: number; thresholdAmount: string; checkerRoleId: number | null; isActive?: boolean };
export type MakerCheckerUpdateInput = MakerCheckerCreateInput & { id: number };
export type MakerCheckerCreateDto = { vouch_type_cd: number; voucher_mode_cd: number | null; trans_source: number | null; approval_policy_cd: number; threshold_amt: string; checker_role_id: number | null; is_active?: boolean };
export type MakerCheckerUpdateDto = MakerCheckerCreateDto & { id: number };
