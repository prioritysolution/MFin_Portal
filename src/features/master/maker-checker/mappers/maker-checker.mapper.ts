import type { MakerCheckerCreateDto, MakerCheckerCreateInput, MakerCheckerDto, MakerCheckerRule, MakerCheckerUpdateDto, MakerCheckerUpdateInput, PaginationMeta, PaginationMetaDto } from "../types/maker-checker.types";
export function mapMakerCheckerDto(d: MakerCheckerDto): MakerCheckerRule {
  return { id: d.id, voucherType: d.vouch_type_cd, voucherMode: d.voucher_mode_cd, transSource: d.trans_source, approvalPolicy: d.approval_policy_cd, thresholdAmount: d.threshold_amt, checkerRoleId: d.checker_role_id, isActive: d.is_active, voucherTypeDesc: d.vouch_type_desc ?? null, voucherModeDesc: d.voucher_mode_desc ?? null, transSourceDesc: d.trans_source_desc ?? null, approvalPolicyDesc: d.approval_policy_desc ?? null, checkerRoleName: d.checker_role_name ?? null, createdBy: d.created_by ?? null, createdAt: d.created_at ?? null, updatedBy: d.updated_by ?? null, updatedAt: d.updated_at ?? null };
}
export function mapMakerCheckerCreateToDto(i: MakerCheckerCreateInput): MakerCheckerCreateDto {
  return { vouch_type_cd: i.voucherType, voucher_mode_cd: i.voucherMode, trans_source: i.transSource, approval_policy_cd: i.approvalPolicy, threshold_amt: i.thresholdAmount, checker_role_id: i.checkerRoleId, ...(i.isActive === undefined ? {} : { is_active: i.isActive }) };
}
export function mapMakerCheckerUpdateToDto(i: MakerCheckerUpdateInput): MakerCheckerUpdateDto { return { id: i.id, ...mapMakerCheckerCreateToDto(i) }; }
export function mapPaginationMetaDto(d: PaginationMetaDto): PaginationMeta { return { total: d.total, page: d.page, perPage: d.per_page, lastPage: d.last_page, hasMore: d.has_more }; }
