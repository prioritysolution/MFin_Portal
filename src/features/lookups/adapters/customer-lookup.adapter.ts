import type {
  ExactLookupOutcome,
  SearchPageResult,
  SearchResultItem,
} from "@/components/shared/search";
import { fetchDepositCustomers, fetchDepositCustomersPage } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositCustomer } from "@/features/deposits/savings/types/deposit-account.types";
import { fetchOpeningCustomers } from "@/features/legacy-opening/services/opening-deposit-client";
import type { OpeningCustomer } from "@/features/legacy-opening/services/opening-deposit.schemas";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import { fetchMembers } from "@/features/onboarding/member-registration/services/member-client";
import type { CustomerKind, SubscriberItem } from "../types/lookup.types";

export function depositCustomerToSearchItem(
  customer: DepositCustomer,
): SearchResultItem<DepositCustomer> {
  return {
    id: customer.id,
    label: customer.name,
    code: customer.refCode || String(customer.id),
    subtitle: [customer.mobile, customer.branchName].filter(Boolean).join(" · ") || null,
    group: customer.groupName || null,
    raw: customer,
  };
}

export async function searchDepositCustomersPage(
  params: {
    kind: CustomerKind;
    keyword?: string;
    branchId?: number | null;
    savingsSchemeId?: number;
    termSchemeId?: number;
    page?: number;
    perPage?: number;
  },
  signal: AbortSignal,
): Promise<SearchPageResult<DepositCustomer>> {
  const page = params.page ?? 1;
  const perPage = params.perPage ?? 20;
  const { items, meta } = await fetchDepositCustomersPage(
    {
      kind: params.kind,
      keyword: params.keyword?.trim() || undefined,
      branchId: params.branchId ?? undefined,
      savingsSchemeId: params.savingsSchemeId,
      termSchemeId: params.termSchemeId,
      page,
      perPage,
    },
    signal,
  );
  if (meta && Number.isFinite(meta.total) && Number.isFinite(meta.last_page) && Number.isFinite(meta.page) && Number.isFinite(meta.per_page) && meta.page >= 1 && meta.per_page >= 1 && meta.last_page >= 1 && meta.total >= 0) {
    return { items: items.map(depositCustomerToSearchItem), total: meta.total, page: meta.page, perPage: meta.per_page, lastPage: (params.savingsSchemeId || params.termSchemeId) ? (meta.has_more ? Math.max(meta.last_page, meta.page + 1) : meta.page) : meta.last_page };
  }
  const hasMore = items.length === perPage;
  const knownBefore = (page - 1) * perPage + items.length;
  return {
    items: items.map(depositCustomerToSearchItem),
    total: hasMore ? knownBefore + 1 : knownBefore,
    page,
    perPage,
    lastPage: hasMore ? page + 1 : page,
  };
}

export async function resolveDepositCustomerExact(
  rawQuery: string,
  kind: CustomerKind,
  branchId: number | null | undefined,
  excludedIds: ReadonlySet<number>,
  selectedCustomerId: number | undefined,
  signal: AbortSignal,
  schemeFilter?: { savingsSchemeId?: number; termSchemeId?: number },
): Promise<ExactLookupOutcome<DepositCustomer>> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return { status: "notFound" };

  const normalized = trimmed.toLowerCase();
  const byKeyword: DepositCustomer[] = [];
  let incomplete = false;
  for (let page = 1; page <= 5; page += 1) {
    const result = await fetchDepositCustomersPage({ kind, exactCode: trimmed, branchId: branchId ?? undefined, page, perPage: 50, ...schemeFilter }, signal);
    signal.throwIfAborted();
    byKeyword.push(...result.items);
    const hasMore = result.meta ? (schemeFilter ? result.meta.has_more : result.meta.has_more || page < result.meta.last_page) : result.items.length === 50;
    if (!hasMore) break;
    if (page === 5 || result.items.length === 0) incomplete = true;
  }
  const exactRef = byKeyword.filter(
    (item) => item.refCode.trim().toLowerCase() === normalized || item.customerCode?.trim().toLowerCase() === normalized,
  );
  if (exactRef.length > 1) return { status: "ambiguous" };
  if (incomplete) return { status: "incomplete" };
  if (exactRef.length === 1) {
    const match = exactRef[0]!;
    if (excludedIds.has(match.id) && match.id !== selectedCustomerId) {
      return { status: "excluded" };
    }
    return { status: "matched", item: depositCustomerToSearchItem(match) };
  }

  if (/^[1-9]\d*$/.test(trimmed)) {
    const targetId = Number(trimmed);
    const localIdMatch = byKeyword.find((item) => item.id === targetId);
    const idCandidates = localIdMatch
      ? [localIdMatch]
      : await fetchDepositCustomers(
          {
            kind,
            customerId: targetId,
            branchId: branchId ?? undefined,
            page: 1,
            perPage: 20,
            ...schemeFilter,
          },
          signal,
        );
    signal.throwIfAborted();
    const exactId = idCandidates.filter((item) => item.id === targetId);
    if (exactId.length === 1) {
      const match = exactId[0]!;
      if (excludedIds.has(match.id) && match.id !== selectedCustomerId) {
        return { status: "excluded" };
      }
      return { status: "matched", item: depositCustomerToSearchItem(match) };
    }
  }

  return { status: "notFound" };
}

export function subscriberToSearchItem(
  subscriber: SubscriberItem,
): SearchResultItem<SubscriberItem> {
  return {
    id: subscriber.id,
    label: subscriber.name,
    code: subscriber.code,
    subtitle: [subscriber.branchName, subscriber.detail].filter(Boolean).join(" · ") || null,
    raw: subscriber,
  };
}

export async function searchSubscribersPage(
  params: {
    isGroup: boolean;
    keyword?: string;
    branchId?: number;
    includeInactiveMembers?: boolean;
    page?: number;
    perPage?: number;
  },
  signal: AbortSignal,
): Promise<SearchPageResult<SubscriberItem>> {
  const term = params.keyword?.trim() || undefined;
  const page = params.page ?? 1;
  const perPage = params.perPage ?? 20;

  if (params.isGroup) {
    const result = await fetchGroups(
      {
        keyword: term,
        branchId: params.branchId,
        statusCd: 1,
        perPage,
        page,
      },
      signal,
    );
    return {
      total: result.meta.total,
      page: result.meta.page,
      perPage: result.meta.perPage,
      lastPage: result.meta.lastPage,
      items: result.items.map((group) =>
        subscriberToSearchItem({
          id: group.groupId,
          code: group.refCode || String(group.groupCode),
          name: group.groupName,
          branchName: group.branchName,
          detail: [group.groupTypeDesc, group.centerName].filter(Boolean).join(" · "),
          group,
        }),
      ),
    };
  }

  const result = await fetchMembers(
    {
      keyword: term,
      branchId: params.branchId,
      statusCd: params.includeInactiveMembers ? undefined : 1,
      perPage,
      page,
    },
    { signal },
  );

  return {
    total: result.meta.total,
    page: result.meta.page,
    perPage: result.meta.perPage,
    lastPage: result.meta.lastPage,
    items: result.items.map((member) =>
      subscriberToSearchItem({
        id: member.memberId,
        code: member.refCode || String(member.memberCode),
        name: member.memberName,
        branchName: member.branchName,
        detail: [member.groupName, member.mobileNo].filter(Boolean).join(" · "),
        member,
      }),
    ),
  };
}

export function openingCustomerToSearchItem(
  item: OpeningCustomer,
): SearchResultItem<OpeningCustomer> {
  const code = item.ref_code?.trim() || item.customer_code || `#${item.customer_id}`;
  const groupInfo =
    item.cust_type_cd === 2 && item.group_id != null
      ? [
          item.group_name || item.group_code || `#${item.group_id}`,
          item.member_role,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  return {
    id: `${item.cust_type_cd}-${item.customer_id}`,
    label: item.customer_name,
    code,
    subtitle:
      [
        item.customer_code && item.ref_code?.trim() ? item.customer_code : null,
        item.branch_name?.trim() ||
          (item.branch_id != null ? `Branch #${item.branch_id}` : null),
      ]
        .filter(Boolean)
        .join(" · ") || null,
    group: groupInfo,
    raw: item,
  };
}

export async function searchOpeningCustomersPage(
  params: {
    type: 1 | 2;
    keyword: string;
    page?: number;
    branchId?: number;
  },
  signal: AbortSignal,
): Promise<SearchPageResult<OpeningCustomer>> {
  const page = params.page ?? 1;
  const result = await fetchOpeningCustomers(
    params.type,
    params.keyword.trim(),
    page,
    params.branchId,
    signal,
  );
  return {
    items: result.data.map(openingCustomerToSearchItem),
    total: result.meta.total,
    page: result.meta.page,
    perPage: result.meta.per_page,
    lastPage: Math.max(1, result.meta.last_page),
  };
}

const MAX_EXACT_LOOKUP_PAGES = 5;

export async function resolveOpeningCustomerExact(
  rawQuery: string,
  type: 1 | 2,
  branchId: number | undefined,
  signal: AbortSignal,
): Promise<ExactLookupOutcome<OpeningCustomer>> {
  const keyword = rawQuery.trim();
  if (!keyword) return { status: "notFound" };

  const normalized = keyword.toLocaleLowerCase();
  const matches: OpeningCustomer[] = [];
  let current = 1;
  let reachedScanLimit = false;

  while (current <= MAX_EXACT_LOOKUP_PAGES) {
    const result = await fetchOpeningCustomers(
      type,
      keyword,
      current,
      branchId,
      signal,
      true,
    );
    signal.throwIfAborted();

    matches.push(
      ...result.data.filter(
        (item) =>
          item.cust_type_cd === type &&
          (item.ref_code?.trim().toLocaleLowerCase() === normalized || item.customer_code?.trim().toLocaleLowerCase() === normalized),
      ),
    );
    const exhaustedPage =
      current >= result.meta.last_page || result.data.length === 0;
    if (matches.length > 1 || exhaustedPage) {
      break;
    }
    if (current >= MAX_EXACT_LOOKUP_PAGES) {
      reachedScanLimit = true;
      break;
    }
    current += 1;
  }

  if (reachedScanLimit) return { status: "incomplete" };
  if (matches.length === 1) {
    return { status: "matched", item: openingCustomerToSearchItem(matches[0]!) };
  }
  if (matches.length > 1) return { status: "ambiguous" };
  return { status: reachedScanLimit ? "incomplete" : "notFound" };
}
