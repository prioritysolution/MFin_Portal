import type {
  ExactLookupOutcome,
  SearchPageResult,
  SearchResultItem,
} from "@/components/shared/search";
import { fetchMembers } from "@/features/onboarding/member-registration/services/member-client";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import type { MemberSearchFilters } from "../types/lookup.types";

export function memberCodeLabel(member: Member): string {
  return member.refCode?.trim() || String(member.memberCode ?? member.memberId);
}

export function memberToSearchItem(
  member: Member,
  options?: { disabled?: boolean; disabledReason?: string | null },
): SearchResultItem<Member> {
  return {
    id: member.memberId,
    label: member.memberName,
    code: memberCodeLabel(member),
    subtitle: [member.mobileNo, member.branchName].filter(Boolean).join(" · ") || null,
    meta: [member.groupName, member.centerName].filter(Boolean).join(" · ") || null,
    badge: member.statusDesc
      ? {
          label: member.statusDesc,
          tone:
            member.statusCd === 1
              ? "success"
              : member.statusCd === 4 || member.statusCd === 5
                ? "danger"
                : "neutral",
        }
      : null,
    disabled: options?.disabled,
    disabledReason: options?.disabledReason ?? null,
    raw: member,
  };
}

export async function searchMembersPage(
  params: {
    keyword?: string;
    page?: number;
    perPage?: number;
    filters?: MemberSearchFilters;
  },
  signal: AbortSignal,
): Promise<SearchPageResult<Member>> {
  const trimmed = params.keyword?.trim() ?? "";
  const page = params.page ?? 1;
  const perPage = params.perPage ?? 20;

  const result = await fetchMembers(
    {
      keyword: trimmed || undefined,
      branchId: params.filters?.branchId,
      centerId: params.filters?.centerId,
      groupId: params.filters?.groupId,
      statusCd: params.filters?.statusCd,
      page,
      perPage,
    },
    { signal },
  );

  return {
    items: result.items.map((member) => memberToSearchItem(member)),
    total: result.meta.total,
    page: result.meta.page,
    perPage: result.meta.perPage,
    lastPage: result.meta.lastPage,
  };
}

export async function exactLookupMember(
  rawQuery: string,
  filters: MemberSearchFilters = {},
  signal: AbortSignal,
  excludeIds?: ReadonlySet<number>,
): Promise<ExactLookupOutcome<Member>> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return { status: "notFound" };

  const normalized = trimmed.toLowerCase();
  const stripped = trimmed.replace(/^#/, "");
  const hasLeadingZero = /^0\d+$/.test(stripped);
  const numericToken = /^[1-9]\d*$/.test(stripped) ? Number(stripped) : null;

  const byKeyword = await fetchMembers(
    {
      exactCode: stripped,
      branchId: filters.branchId,
      centerId: filters.centerId,
      groupId: filters.groupId,
      statusCd: filters.statusCd,
      page: 1,
      perPage: 20,
    },
    { signal },
  );
  signal.throwIfAborted();

  const exactCodeMatches = byKeyword.items.filter((item) => {
    const ref = item.refCode?.trim().toLowerCase() ?? "";
    const code = String(item.memberCode ?? "").trim().toLowerCase();
    return ref === normalized || ref === stripped.toLowerCase() || code === normalized || code === stripped.toLowerCase();
  });

  if (byKeyword.meta.hasMore || byKeyword.meta.lastPage > 1) return { status: "incomplete" };
  if (exactCodeMatches.length === 1) {
    const match = exactCodeMatches[0]!;
    if (excludeIds?.has(match.memberId)) return { status: "excluded" };
    return { status: "matched", item: memberToSearchItem(match) };
  }
  if (exactCodeMatches.length > 1) {
    return { status: "ambiguous" };
  }
  if (byKeyword.exactLookupSupported) return { status: "notFound" };

  if (!hasLeadingZero && numericToken != null && Number.isFinite(numericToken) && numericToken > 0) {
    const localMatch = byKeyword.items.find((item) => item.memberId === numericToken);
    const idCandidates = localMatch
      ? [localMatch]
      : (
          await fetchMembers(
            {
              memberId: numericToken,
              branchId: filters.branchId,
              centerId: filters.centerId,
              groupId: filters.groupId,
              statusCd: filters.statusCd,
              page: 1,
              perPage: 5,
            },
            { signal },
          )
        ).items;
    signal.throwIfAborted();

    const exactId = idCandidates.filter((item) => item.memberId === numericToken);
    if (exactId.length === 1) {
      const match = exactId[0]!;
      if (excludeIds?.has(match.memberId)) return { status: "excluded" };
      return { status: "matched", item: memberToSearchItem(match) };
    }
  }

  return { status: "notFound" };
}
