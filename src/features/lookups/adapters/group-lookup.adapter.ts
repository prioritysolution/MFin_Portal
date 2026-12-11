import type {
  ExactLookupOutcome,
  SearchPageResult,
  SearchResultItem,
} from "@/components/shared/search";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import type { GroupSearchFilters } from "../types/lookup.types";

export function groupToSearchItem(group: Group): SearchResultItem<Group> {
  return {
    id: group.groupId,
    label: group.groupName,
    code: group.refCode?.trim() || String(group.groupCode),
    subtitle: [group.groupTypeDesc, group.centerName, group.branchName]
      .filter(Boolean)
      .join(" · ") || null,
    badge: group.statusDesc
      ? {
          label: group.statusDesc,
          tone:
            group.statusCd === 1
              ? "success"
              : group.statusCd === 4
                ? "danger"
                : "neutral",
        }
      : null,
    raw: group,
  };
}

export async function searchGroupsPage(
  params: {
    keyword?: string;
    page?: number;
    perPage?: number;
    filters?: GroupSearchFilters;
  },
  signal: AbortSignal,
): Promise<SearchPageResult<Group>> {
  const page = params.page ?? 1;
  const perPage = params.perPage ?? 20;
  const result = await fetchGroups(
    {
      keyword: params.keyword?.trim() || undefined,
      branchId: params.filters?.branchId,
      centerId: params.filters?.centerId,
      groupTypeCd: params.filters?.groupTypeCd,
      statusCd: params.filters?.statusCd,
      page,
      perPage,
    },
    signal,
  );
  return {
    items: result.items.map(groupToSearchItem),
    total: result.meta.total,
    page: result.meta.page,
    perPage: result.meta.perPage,
    lastPage: result.meta.lastPage,
  };
}

export async function exactLookupGroup(
  rawQuery: string,
  filters: GroupSearchFilters = {},
  signal: AbortSignal,
): Promise<ExactLookupOutcome<Group>> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return { status: "notFound" };

  const normalized = trimmed.toLowerCase();
  const stripped = trimmed.replace(/^#/, "");
  const numericToken = /^[1-9]\d*$/.test(stripped) ? Number(stripped) : null;

  const result = await fetchGroups(
    {
      exactCode: stripped,
      branchId: filters.branchId,
      centerId: filters.centerId,
      groupTypeCd: filters.groupTypeCd,
      statusCd: filters.statusCd,
      page: 1,
      perPage: 20,
    },
    signal,
  );
  signal.throwIfAborted();

  const codeMatches = result.items.filter((item) => {
    const ref = item.refCode?.trim().toLowerCase() ?? "";
    const code = String(item.groupCode ?? "").trim().toLowerCase();
    return ref === normalized || ref === stripped.toLowerCase() || code === normalized || code === stripped.toLowerCase();
  });

  if (result.meta.hasMore || result.meta.lastPage > 1) return { status: "incomplete" };
  if (codeMatches.length === 1) {
    return { status: "matched", item: groupToSearchItem(codeMatches[0]!) };
  }
  if (codeMatches.length > 1) return { status: "ambiguous" };
  if (result.exactLookupSupported) return { status: "notFound" };

  if (numericToken != null && Number.isFinite(numericToken) && numericToken > 0) {
    const idCandidates = result.items.filter((item) => item.groupId === numericToken);
    if (idCandidates.length === 1) {
      return { status: "matched", item: groupToSearchItem(idCandidates[0]!) };
    }
    const direct = await fetchGroups({ groupId: numericToken, branchId: filters.branchId, centerId: filters.centerId, groupTypeCd: filters.groupTypeCd, statusCd: filters.statusCd, page: 1, perPage: 5 }, signal);
    signal.throwIfAborted();
    if (direct.items.length === 1) {
      return { status: "matched", item: groupToSearchItem(direct.items[0]!) };
    }
  }

  return { status: "notFound" };
}
