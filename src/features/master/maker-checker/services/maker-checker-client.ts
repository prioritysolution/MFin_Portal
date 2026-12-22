import { bffGet, bffMutate, isBffClientError } from "@/lib/client";
import { endpoints } from "@/lib/api/endpoints";
import type { MakerCheckerCreateInput, MakerCheckerListQuery, MakerCheckerListResult, MakerCheckerRule, MakerCheckerUpdateInput } from "../types/maker-checker.types";
export const isMakerCheckerClientError = isBffClientError;
export async function fetchMakerCheckerList(query: MakerCheckerListQuery = {}, signal?: AbortSignal): Promise<MakerCheckerListResult> {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.id != null) params.set("id", String(query.id));
  if (query.voucherType != null) params.set("vouch_type_cd", String(query.voucherType));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return bffGet(`${endpoints.bff.makerChecker}?${params}`, { signal, dedupeKey: `master:maker-checker:${params}`, ttlMs: 0, scope: "auth" });
}
export function createMakerCheckerRule(input: MakerCheckerCreateInput): Promise<MakerCheckerRule> {
  return bffMutate(endpoints.bff.makerChecker, { action: "create", ...input }, { invalidateKeys: ["master:maker-checker:*"] });
}
export function updateMakerCheckerRule(input: MakerCheckerUpdateInput): Promise<MakerCheckerRule> {
  return bffMutate(endpoints.bff.makerChecker, { action: "update", ...input }, { invalidateKeys: ["master:maker-checker:*"] });
}
