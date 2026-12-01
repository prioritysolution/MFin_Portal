import "server-only";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { getAccessToken } from "@/lib/auth/session";
import type { LaravelResponse } from "@/types/api";
import type { SlabChargeTerms } from "../schemas/slab-charge-terms.schema";

export type SlabChargeAssignment = {
  chargeId: number;
  chargeName?: string | null;
  chargeRate: number | null;
  figureCd: number | null;
  figureDesc?: string | null;
  maxAmount: number | null;
  taxPercent: number | null;
  hasSlabTerms: boolean;
};
function optionalNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Invalid slab charge pricing" });
  return number;
}

function requireDeployedContract() {
  if (process.env.LOAN_SLAB_CHARGES_DEPLOYED !== "true") {
    throw new ApiError({ status: 503, code: "SERVER", message: "Slab charge API is not enabled" });
  }
}

async function token() {
  const value = await getAccessToken();
  if (!value) throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Unauthorized" });
  return value;
}

export async function listSlabCharges(slabId: number) {
  requireDeployedContract();
  const accessToken = await token();
  const assignments: SlabChargeAssignment[] = [];
  let page = 1;
  let hasMore = false;
  do {
    const payload = await api.get<LaravelResponse<unknown[]>>(endpoints.loanSchemeCharges.list, {
      accessToken, expectEnvelope: false,
      searchParams: { slab_id: slabId, is_active: 1, page, per_page: 200 },
    });
    if (!payload.success || !Array.isArray(payload.data) || !payload.meta) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Slab charge response was unexpected" });
    for (const value of payload.data) {
      if (!value || typeof value !== "object") throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Slab charge response was unexpected" });
      const row = value as Record<string, unknown>;
      if (Number(row.slab_id) !== slabId || !Number.isInteger(Number(row.charge_id)) || Number(row.charge_id) <= 0) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Slab charge response was unexpected" });
      assignments.push({
        chargeId: Number(row.charge_id),
        chargeName: typeof row.charge_name === "string" ? row.charge_name : null,
        chargeRate: optionalNumber(row.charge_rate),
        figureCd: optionalNumber(row.figure_cd),
        figureDesc: typeof row.figure_desc === "string" ? row.figure_desc : null,
        maxAmount: optionalNumber(row.max_amount),
        taxPercent: optionalNumber(row.tax_prcent),
        hasSlabTerms: row.has_slab_terms === true || row.has_slab_terms === 1 || row.has_slab_terms === "1",
      });
    }
    const meta = payload.meta;
    if (Number(meta.page) !== page || typeof meta.has_more !== "boolean" || !Number.isInteger(Number(meta.last_page)) || Number(meta.last_page) < 1 || meta.has_more !== (page < Number(meta.last_page)) || (meta.has_more && payload.data.length === 0)) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Slab charge pagination was unexpected" });
    hasMore = meta.has_more;
    page++;
  } while (hasMore);
  if (new Set(assignments.map((item) => item.chargeId)).size !== assignments.length) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Duplicate slab charge assignments" });
  return assignments;
}

export async function saveSlabCharges(slabId: number, chargeIds: number[], action: "add" | "edit", terms?: SlabChargeTerms[]) {
  requireDeployedContract();
  if (terms && process.env.LOAN_SLAB_CHARGE_TERMS_DEPLOYED !== "true") throw new ApiError({ status: 503, code: "SERVER", message: "Slab pricing API is not enabled" });
  const accessToken = await token();
  const selection = terms ? { charges: terms.map((item) => ({ charge_id: item.chargeId, figure_cd: item.figureCd, charge_rate: item.chargeRate, max_amount: item.maxAmount, tax_prcent: item.taxPercent })) } : { charge_ids: chargeIds };
  const data = await api.post<unknown>(action === "add" ? endpoints.loanSchemeCharges.add : endpoints.loanSchemeCharges.edit, { slab_id: slabId, ...selection }, { accessToken, expectEnvelope: true });
  if (!data || typeof data !== "object" || Number((data as Record<string, unknown>).slab_id) !== slabId) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Slab charge response was unexpected" });
  return data;
}

export async function changeSlabChargeStatus(id: number, isActive: boolean) {
  requireDeployedContract();
  const accessToken = await token();
  const data = await api.post<unknown>(endpoints.loanSchemeCharges.status, { id, is_active: isActive }, { accessToken, expectEnvelope: true });
  if (!data || typeof data !== "object" || Number((data as Record<string, unknown>).id) !== id || !Number.isInteger(Number((data as Record<string, unknown>).slab_id)) || Number((data as Record<string, unknown>).slab_id) <= 0) throw new ApiError({ status: 500, code: "UNEXPECTED", message: "Slab charge response was unexpected" });
  return data;
}
