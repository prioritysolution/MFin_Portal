import type { ExactLookupOutcome, SearchPageResult, SearchResultItem } from "@/components/shared/search";
import { fetchDepositAccounts } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import { fetchSavingsCustomers } from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import type { SavingsCustomer, SavingsCustomerAccount } from "@/features/deposits/savings-transaction/types/savings-transaction.types";

export function matchesSavingsAccountDirectly(
  account: SavingsCustomerAccount,
  keyword: string,
): boolean {
  const normalized = keyword.trim().toLowerCase();
  if (!normalized) return false;
  return (
    account.fullAccountNo.trim().toLowerCase() === normalized ||
    account.applNo.trim().toLowerCase() === normalized
  );
}

const MAX_EXACT_ACCOUNT_PAGES = 5;

export type ExactSavingsAccountResult = {
  matches: SavingsCustomerAccount[];
  incomplete: boolean;
};

export async function findExactSavingsAccountResult(
  keyword: string,
  signal: AbortSignal,
): Promise<ExactSavingsAccountResult> {
  const exact = new Map<number, SavingsCustomerAccount>();
  let current = 1;
  let incomplete = false;
  while (current <= MAX_EXACT_ACCOUNT_PAGES) {
    const result = await fetchSavingsCustomers(
      { exactAccountNo: keyword.trim(), page: current, perPage: 20 },
      signal,
    );
    signal.throwIfAborted();
    for (const customer of result.items) {
      for (const account of customer.accounts) {
        if (matchesSavingsAccountDirectly(account, keyword)) {
          exact.set(account.accountId, account);
        }
      }
    }
    const lastPage = result.meta?.lastPage ?? 1;
    if (result.exactLookupSupported) {
      incomplete = !result.meta || current < lastPage;
      break;
    }
    const exhausted = current >= lastPage || result.items.length === 0;
    if (exact.size > 1 || exhausted) {
      break;
    }
    if (current >= MAX_EXACT_ACCOUNT_PAGES) {
      incomplete = true;
      break;
    }
    current += 1;
  }
  return { matches: Array.from(exact.values()), incomplete };
}

export async function findExactSavingsAccountMatches(
  keyword: string,
  signal: AbortSignal,
): Promise<SavingsCustomerAccount[]> {
  const { matches } = await findExactSavingsAccountResult(keyword, signal);
  return matches;
}

export function savingsCustomerAccountToSearchItem(
  account: SavingsCustomerAccount,
  customer?: Pick<SavingsCustomer, "name" | "refCode" | "groupName">,
): SearchResultItem<SavingsCustomerAccount> {
  return {
    id: account.accountId,
    label: account.holderName || customer?.name || account.applNo,
    code: account.fullAccountNo || account.applNo,
    subtitle:
      [
        customer?.refCode,
        customer?.groupName || account.groupName,
        account.schemeName || account.schemeCode,
      ]
        .filter(Boolean)
        .join(" · ") || null,
    badge: account.statusDesc
      ? {
          label: account.statusDesc,
          tone: account.statusCd === 1 ? "success" : "warning",
        }
      : null,
    raw: account,
  };
}

export async function searchSavingsCustomerAccounts(
  keyword: string,
  signal: AbortSignal,
): Promise<SearchResultItem<SavingsCustomerAccount>[]> {
  const result = await fetchSavingsCustomers(
    { keyword: keyword.trim() || undefined, page: 1, perPage: 20 },
    signal,
  );
  signal.throwIfAborted();
  return result.items.flatMap((customer) =>
    customer.accounts.map((account) => savingsCustomerAccountToSearchItem(account, customer)),
  );
}

export async function searchSavingsCustomerAccountsPage(
  keyword: string,
  page: number,
  signal: AbortSignal,
): Promise<SearchPageResult<SavingsCustomerAccount>> {
  const result = await fetchSavingsCustomers({ keyword: keyword.trim() || undefined, page, perPage: 50 }, signal);
  signal.throwIfAborted();
  return {
    items: result.items.flatMap((customer) => customer.accounts.map((account) => savingsCustomerAccountToSearchItem(account, customer))),
    total: result.meta?.total ?? result.items.length,
    page: result.meta?.page ?? page,
    perPage: result.meta?.perPage ?? 50,
    lastPage: result.meta?.lastPage ?? page,
  };
}

export async function exactLookupSavingsCustomerAccount(
  keyword: string,
  signal: AbortSignal,
): Promise<ExactLookupOutcome<SavingsCustomerAccount>> {
  const { matches, incomplete } = await findExactSavingsAccountResult(keyword, signal);
  if (matches.length === 1 && !incomplete) {
    return { status: "matched", item: savingsCustomerAccountToSearchItem(matches[0]!) };
  }
  if (incomplete) return { status: "incomplete" };
  if (matches.length > 1) return { status: "ambiguous" };
  return { status: "notFound" };
}

export function depositAccountToSearchItem(
  account: DepositAccount,
): SearchResultItem<DepositAccount> {
  return {
    id: account.accountId,
    label: account.holderName || account.primaryName || account.applNo,
    code: account.fullAccountNo || account.applNo,
    subtitle: [account.schemeCode, account.schemeName, account.branchName]
      .filter(Boolean)
      .join(" · ") || null,
    badge: account.statusDesc
      ? {
          label: account.statusDesc,
          tone: account.statusCd === 1 ? "success" : "neutral",
        }
      : null,
    raw: account,
  };
}

export async function searchDepositAccountsPage(
  params: {
    keyword?: string;
    exactAccountNo?: string;
    depositTypeCd?: number;
    branchId?: number;
    page?: number;
    perPage?: number;
  },
  signal: AbortSignal,
): Promise<SearchPageResult<DepositAccount>> {
  const page = params.page ?? 1;
  const perPage = params.perPage ?? 20;
  const result = await fetchDepositAccounts(
    {
      search: params.exactAccountNo ? undefined : params.keyword?.trim() || undefined,
      exactAccountNo: params.exactAccountNo?.trim() || undefined,
      depositTypeCd: params.depositTypeCd,
      branchId: params.branchId,
      page,
      perPage,
    },
    signal,
  );
  return {
    items: result.items.map(depositAccountToSearchItem),
    total: result.meta?.total ?? result.items.length,
    page: result.meta?.currentPage ?? page,
    perPage: result.meta?.perPage ?? perPage,
    lastPage: result.meta?.lastPage ?? 1,
  };
}
