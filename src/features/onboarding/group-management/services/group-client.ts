import { endpoints } from "@/lib/api/endpoints";
import { dedupeRequest } from "@/lib/client/request-dedupe";
import { bffGet } from "@/lib/client";
import type {
  Group,
  GroupListQuery,
  GroupListResult,
  GroupSaveInput,
  GroupStatus,
  GroupTabCounts,
  GroupAdmissionFeeOptions,
} from "@/features/onboarding/group-management/types/group.types";

export function fetchGroupAdmissionFeeOptions(signal?: AbortSignal): Promise<GroupAdmissionFeeOptions> {
  return bffGet<GroupAdmissionFeeOptions>(`${endpoints.bff.groupManagement}/admission-fee-options`, {
    signal, dedupeKey: "group-admission-fee-options", ttlMs: 0, scope: "auth",
  });
}

type Envelope<T> = { success?: boolean; message?: string; data?: T; meta?: GroupListResult["meta"] };

export type GroupClientError = { status: number; message: string; details?: unknown };

async function parse<T>(response: Response): Promise<{ data: T; message: string }> {
  const payload = (await response.json().catch(() => ({}))) as Envelope<T> & { errors?: unknown };
  if (!response.ok || payload.success === false) {
    throw {
      status: response.status || 500,
      message: payload.message || "Group request failed",
      details: payload.errors,
    } satisfies GroupClientError;
  }
  return { data: payload.data as T, message: payload.message ?? "" };
}

export function isGroupClientError(value: unknown): value is GroupClientError {
  return typeof value === "object" && value !== null && "status" in value && "message" in value;
}

export async function fetchGroups(
  query: GroupListQuery,
  signal?: AbortSignal,
): Promise<GroupListResult> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({
    page: query.page,
    per_page: query.perPage,
    group_id: query.groupId,
    keyword: query.keyword,
    exact_code: query.exactCode,
    branch_id: query.branchId,
    center_id: query.centerId,
    fo_id: query.foId,
    group_type_cd: query.groupTypeCd,
    status_cd: query.statusCd,
  })) {
    if (value != null && value !== "") params.set(key, String(value));
  }
  const load = async (requestSignal?: AbortSignal) => {
    const result = await parse<GroupListResult>(
      await fetch(`${endpoints.bff.groupManagement}?${params}`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: requestSignal,
      }),
    );
    return result.data;
  };
  return dedupeRequest(
    `group-list:${params}`,
    (upstreamSignal) => load(upstreamSignal),
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function fetchGroupById(groupId: number): Promise<Group | null> {
  const result = await fetchGroups({ groupId, perPage: 1 });
  return result.items[0] ?? null;
}

export async function fetchGroupTabCounts(
  filters: Omit<GroupListQuery, "statusCd" | "page" | "perPage"> = {},
): Promise<GroupTabCounts> {
  const [allRes, activeRes, inactiveRes, suspendedRes, closedRes] = await Promise.all([
    fetchGroups({ ...filters, perPage: 1 }),
    fetchGroups({ ...filters, statusCd: 1, perPage: 1 }),
    fetchGroups({ ...filters, statusCd: 2, perPage: 1 }),
    fetchGroups({ ...filters, statusCd: 3, perPage: 1 }),
    fetchGroups({ ...filters, statusCd: 4, perPage: 1 }),
  ]);
  return {
    all: allRes.meta?.total ?? allRes.items.length,
    active: activeRes.meta?.total ?? activeRes.items.length,
    inactive: inactiveRes.meta?.total ?? inactiveRes.items.length,
    suspended: suspendedRes.meta?.total ?? suspendedRes.items.length,
    closed: closedRes.meta?.total ?? closedRes.items.length,
  };
}

export async function saveGroup(
  input: GroupSaveInput,
): Promise<{ group: Group | null; message: string }> {
  const result = await parse<Group | null>(
    await fetch(endpoints.bff.groupManagement, {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save", ...input }),
    }),
  );
  return { group: result.data, message: result.message };
}

export async function updateGroupStatus(
  groupId: number,
  statusCd: GroupStatus,
): Promise<{ group: Group | null; message: string }> {
  const result = await parse<Group | null>(
    await fetch(endpoints.bff.groupManagement, {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status", group_id: groupId, status_cd: statusCd }),
    }),
  );
  return { group: result.data, message: result.message };
}
