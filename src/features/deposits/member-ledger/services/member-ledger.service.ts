import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { isoDateToApi } from "@/lib/date-format";
import { mapDepositAccountDto } from "@/features/deposits/savings/mappers/deposit-account.mapper";
import { z } from "zod";
import { STATUS_POSTED, STATUS_PENDING, STATUS_REJECTED } from "@/features/deposits/savings-transaction/savings-transaction.constants";
import type { LaravelResponse, PaginationMeta } from "@/types/api";
import type {
  MemberLedger,
  MemberLedgerAccount,
  MemberLedgerMember,
  MemberLedgerMeta,
  MemberLedgerPageSummary,
  MemberLedgerSection,
  MemberLedgerSummary,
  MemberLedgerTransaction,
  MemberLedgerTransactionQuery,
  MemberLedgerTransactions,
  GroupLedgerQuery,
  GroupLedgerResult,
} from "../types/member-ledger.types";

type Raw = Record<string, unknown>;

function asRecord(value: unknown): Raw {
  return value && typeof value === "object" ? (value as Raw) : {};
}

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function requiredNumber(raw: Raw, key: string): number {
  const value = num(raw[key]);
  if (value == null) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Incomplete member ledger response" });
  return value;
}

function requireBranch(raw: Raw, branchId: number | null): void {
  if (branchId != null && num(raw.branch_id) !== branchId) throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Member ledger account is outside your branch" });
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

async function token(): Promise<string> {
  const value = await getAccessToken();
  if (!value) {
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  return value;
}

async function run<T>(callback: (accessToken: string) => Promise<T>): Promise<T> {
  try {
    return await callback(await token());
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) await clearAuthSession();
    throw error;
  }
}

function mapMember(raw: Raw): MemberLedgerMember {
  return {
    memberId: num(raw.member_id) ?? 0,
    memberCode: text(raw.member_code),
    refCode: text(raw.ref_code),
    memberName: text(raw.member_name),
    mobileNo: text(raw.mobile_no),
    branchId: num(raw.branch_id),
  };
}

function mapAccount(value: unknown): MemberLedgerAccount | null {
  const raw = asRecord(value);
  const accountId = num(raw.account_id);
  if (accountId == null || accountId <= 0) return null;
  return {
    accountId,
    holderRole: text(raw.holder_role),
    fullAccountNo: text(raw.full_account_no),
    applNo: text(raw.appl_no),
    holderName: text(raw.holder_name),
    depositTypeCd: num(raw.deposit_type_cd) ?? 0,
    depositTypeDesc: text(raw.deposit_type_desc),
    schemeCode: text(raw.scheme_code),
    schemeName: text(raw.scheme_name),
    prodTypeDesc: text(raw.prod_type_desc),
    statusCd: num(raw.status_cd) ?? 0,
    statusDesc: text(raw.status_desc),
    isClosed: flag(raw.is_closed),
    closingDate: text(raw.closing_date) || null,
    currentBalance: num(raw.current_balance),
    instAmount: num(raw.inst_amount),
    instNo: num(raw.inst_no),
    maturityDate: text(raw.maturity_date) || null,
    maturityAmt: num(raw.maturity_amt),
  };
}

function mapSection(value: unknown, depositType: number): MemberLedgerSection {
  const raw = asRecord(value);
  if (!Array.isArray(raw.accounts)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Incomplete member ledger accounts" });
  const accounts = raw.accounts.map((item) => {
    const account = mapAccount(item);
    if (!account || account.depositTypeCd !== depositType) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid member ledger account" });
    return account;
  });
  if (requiredNumber(raw, "account_count") !== accounts.length || new Set(accounts.map((account) => account.accountId)).size !== accounts.length) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Inconsistent member ledger accounts" });
  return {
    accountCount: requiredNumber(raw, "account_count"),
    openAccountCount: requiredNumber(raw, "open_account_count"),
    totalBalance: requiredNumber(raw, "total_balance"),
    totalCredit: requiredNumber(raw, "total_credit"),
    totalDebit: requiredNumber(raw, "total_debit"),
    accounts,
  };
}

function mapSummary(value: unknown): MemberLedgerSummary {
  const raw = asRecord(value);
  return {
    fromDate: text(raw.from_date) || null,
    toDate: text(raw.to_date) || null,
    openingBalance: requiredNumber(raw, "opening_balance"),
    openingDate: text(raw.opening_date) || null,
    accountOpeningDeposit: num(raw.account_opening_deposit),
    openingEntryMatched: typeof raw.opening_entry_matched === "boolean" ? raw.opening_entry_matched : null,
    totalCredit: requiredNumber(raw, "total_credit"),
    totalDebit: requiredNumber(raw, "total_debit"),
    closingBalance: requiredNumber(raw, "closing_balance"),
    postedCount: requiredNumber(raw, "posted_count"),
    pendingCount: requiredNumber(raw, "pending_count"),
    rejectedCount: requiredNumber(raw, "rejected_count"),
  };
}

function mapPageSummary(value: unknown): MemberLedgerPageSummary | null {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid member ledger page summary" });
  const raw = value as Raw;
  const keys = ["first_date", "last_date", "opening_balance", "closing_balance"];
  if (keys.some((key) => !(key in raw))) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Incomplete member ledger page summary" });
  const firstDate = raw.first_date == null ? null : text(raw.first_date);
  const lastDate = raw.last_date == null ? null : text(raw.last_date);
  const openingBalance = num(raw.opening_balance);
  const closingBalance = num(raw.closing_balance);
  const allNull = keys.every((key) => raw[key] === null);
  if (!allNull && (!firstDate || !lastDate || openingBalance == null || closingBalance == null)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid member ledger page summary" });
  return { firstDate, lastDate, openingBalance, closingBalance };
}

function mapTransaction(value: unknown): MemberLedgerTransaction | null {
  const raw = asRecord(value);
  const transId = num(raw.trans_id);
  if (transId == null) return null;
  return {
    transId,
    transNo: text(raw.trans_no),
    transDate: text(raw.trans_date),
    transModeDesc: text(raw.trans_mode_desc),
    transTypeDesc: text(raw.trans_type_desc),
    creditAmount: requiredNumber(raw, "credit_amount"),
    debitAmount: requiredNumber(raw, "debit_amount"),
    runningBalance: num(raw.running_balance),
    ledgerNarration: text(raw.ledger_narration),
    voucherNo: text(raw.voucher_no),
    statusCd: num(raw.status_cd) ?? 0,
    statusDesc: text(raw.status_desc),
  };
}

function mapMeta(meta: PaginationMeta): MemberLedgerMeta {
  if (![meta.total, meta.page, meta.per_page, meta.last_page].every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0) || typeof meta.has_more !== "boolean") throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Incomplete member ledger pagination" });
  return {
    total: meta.total,
    page: meta.page!,
    perPage: meta.per_page!,
    lastPage: meta.last_page!,
    hasMore: meta.has_more,
  };
}

const holderSchema = z.object({ member_id: z.number().int().positive(), member_name: z.string(), ref_code: z.string().nullable() });
const amountSchema = z.union([z.string().regex(/^-?\d+(?:\.\d+)?$/), z.number().finite()]).nullable().transform((value) => value == null ? null : Number(value));
const groupAccountSchema = z.object({
  account_id: z.number().int().positive(), account_no: z.string(), deposit_type_cd: z.union([z.literal(1), z.literal(2)]), cust_type_cd: z.union([z.literal(1), z.literal(2)]), owner_type: z.enum(["group", "individual"]), holder_name: z.string(), branch_id: z.number().int().positive(), branch_code: z.string(), branch_name: z.string(), scheme_id: z.number().int().positive(), scheme_code: z.string(), scheme_name: z.string(), prod_type_cd: z.number().int().nullable(), prod_type_desc: z.string(), status_cd: z.number().int(), status_desc: z.string(), is_closed: z.boolean(), closing_date: z.string().nullable(), start_date: z.string().nullable(), current_balance: amountSchema, available_balance: amountSchema, inst_amount: amountSchema, inst_no: z.number().int().nullable(), maturity_date: z.string().nullable(), maturity_amt: amountSchema,
  holders: z.object({ primary: holderSchema.nullable(), joint1: holderSchema.nullable(), joint2: holderSchema.nullable() }).nullable(),
});
const groupResponseSchema = z.object({
  group: z.object({ group_id: z.number().int().positive(), group_name: z.string(), branch_id: z.number().int().positive() }),
  sections: z.object({ savings: z.object({ account_count: z.number().int().nonnegative(), total_balance: amountSchema, balance_unknown_count: z.number().int().nonnegative() }), term_deposit: z.object({ account_count: z.number().int().nonnegative(), total_balance: amountSchema, balance_unknown_count: z.number().int().nonnegative() }) }),
  accounts: z.array(groupAccountSchema),
});

/** Laravel: GET /api/MemberLedgerGroupAccounts. Never cache live balances. */
export async function getGroupLedgerAccounts(query: GroupLedgerQuery, signal?: AbortSignal): Promise<GroupLedgerResult> {
  return run(async (accessToken) => {
    const user = await requireSessionUser();
    const branch = user.isHead || user.isAdmin ? query.branchId : user.branchId;
    if (!user.isHead && !user.isAdmin && (!branch || (query.branchId && query.branchId !== branch))) throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Unauthorized branch" });
    const response = await api.get<LaravelResponse<unknown>>(endpoints.memberLedger.groupAccounts, { accessToken, expectEnvelope: false, signal, searchParams: { group_id: query.groupId, branch_id: branch ?? undefined, deposit_type_cd: query.depositTypeCd, account_state: query.accountState, scheme_id: query.schemeId, keyword: query.keyword, page: query.page, per_page: query.perPage } });
    if (response.success !== true) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid group ledger response" });
    const parsed = groupResponseSchema.safeParse(response.data);
    if (!parsed.success || !response.meta || parsed.data.group.group_id !== query.groupId) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid group ledger response" });
    const data = parsed.data;
    const restrictedBranch = user.isHead || user.isAdmin ? null : user.branchId;
    if (restrictedBranch != null && data.group.branch_id !== restrictedBranch) throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Unauthorized branch" });
    const seen = new Set<number>();
    const accounts = data.accounts.map((row) => {
      const eligibleHolder = row.holders?.primary ?? row.holders?.joint1 ?? row.holders?.joint2 ?? null;
      if (seen.has(row.account_id) || row.deposit_type_cd !== query.depositTypeCd || (branch != null && row.branch_id !== branch) || (row.owner_type === "group" ? row.cust_type_cd !== 1 || row.holders !== null : row.cust_type_cd !== 2 || !eligibleHolder)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid group ledger account" });
      seen.add(row.account_id);
      const base = mapDepositAccountDto({ account_id: row.account_id, appl_no: "", appl_date: "", deposit_type_cd: row.deposit_type_cd, scheme_id: row.scheme_id, scheme_code: row.scheme_code, scheme_name: row.scheme_name, cust_type_cd: row.cust_type_cd, cust_id_primary: row.owner_type === "group" ? query.groupId : row.holders?.primary?.member_id ?? 0, primary_ref_code: row.holders?.primary?.ref_code, primary_name: row.holder_name, holder_name: row.holder_name, op_mode_cd: 0, full_account_no: row.account_no, prod_type_cd: row.prod_type_cd, prod_type_desc: row.prod_type_desc, start_date: row.start_date, current_balance: row.current_balance, closing_date: row.closing_date, is_closed: row.is_closed, branch_id: row.branch_id, branch_code: row.branch_code, branch_name: row.branch_name, status_cd: row.status_cd, status_desc: row.status_desc, ...(row.deposit_type_cd === 2 ? { td: { inst_amount: row.inst_amount, inst_no: row.inst_no, maturity_date: row.maturity_date, maturity_amt: row.maturity_amt, current_balance: row.current_balance } } : {}) });
      return { ...base, availableBalance: row.available_balance, groupName: data.group.group_name, resolvedMemberId: eligibleHolder?.member_id ?? null };
    });
    return { accounts, savingsCount: data.sections.savings.account_count, termCount: data.sections.term_deposit.account_count, sections: { savings: { totalBalance: data.sections.savings.total_balance, unknownCount: data.sections.savings.balance_unknown_count }, term: { totalBalance: data.sections.term_deposit.total_balance, unknownCount: data.sections.term_deposit.balance_unknown_count } }, meta: mapMeta(response.meta) };
  });
}

/** Laravel: GET /api/MemberLedger */
export async function getMemberLedger(
  memberId: number,
  includeClosed = true,
  signal?: AbortSignal,
): Promise<MemberLedger> {
  return run(async (accessToken) => {
    const user = await requireSessionUser();
    const branchId = user.isHead || user.isAdmin ? null : user.branchId;
    if (!user.isHead && !user.isAdmin && branchId == null) throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Branch assignment is required" });
    const payload = await api.get<LaravelResponse<Raw>>(endpoints.memberLedger.accounts, {
      accessToken,
      expectEnvelope: false,
      signal,
      searchParams: {
        member_id: memberId,
        include_closed: includeClosed ? 1 : 0,
      },
    });
    if (!payload || payload.success !== true || !payload.data) {
      throw new ApiError({
        message: payload?.message || "Failed to load the member ledger",
        status: payload?.success === false ? 422 : 500,
        code: "VALIDATION",
      });
    }
    const data = payload.data;
    const member = asRecord(data.member);
    if (num(member.member_id) !== memberId) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Member ledger identity mismatch" });
    const sections = [asRecord(data.savings), asRecord(data.term_deposit)];
    const accounts = sections.flatMap((section) => Array.isArray(section.accounts) ? section.accounts : []);
    for (const account of accounts) requireBranch(asRecord(account), branchId);
    if (branchId != null && !accounts.length && num(member.branch_id) !== branchId) throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Member ledger is outside your branch" });
    return {
      member: mapMember(asRecord(data.member)),
      savings: mapSection(data.savings, 1),
      termDeposit: mapSection(data.term_deposit, 2),
    };
  });
}

/** Laravel: GET MemberLedgerSavingsTransactions or MemberLedgerTermTransactions */
export async function getMemberLedgerTransactions(
  query: MemberLedgerTransactionQuery,
  signal?: AbortSignal,
): Promise<MemberLedgerTransactions> {
  return run(async (accessToken) => {
    const user = await requireSessionUser();
    const branchId = user.isHead || user.isAdmin ? null : user.branchId;
    if (!user.isHead && !user.isAdmin && branchId == null) throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Branch assignment is required" });
    const path =
      query.section === "term"
        ? endpoints.memberLedger.termTransactions
        : endpoints.memberLedger.savingsTransactions;
    const payload = await api.get<LaravelResponse<Raw>>(path, {
      accessToken,
      expectEnvelope: false,
      signal,
      searchParams: {
        member_id: query.memberId,
        account_id: query.accountId,
        from_date: query.fromDate ? (isoDateToApi(query.fromDate) ?? query.fromDate) : undefined,
        to_date: query.toDate ? (isoDateToApi(query.toDate) ?? query.toDate) : undefined,
        include_pending: query.includePending ? 1 : 0,
        sort: query.sort === "asc" ? "asc" : "desc",
        page: query.page ?? 1,
        per_page: query.perPage ?? 20,
      },
    });
    if (!payload || payload.success !== true || !payload.data) {
      throw new ApiError({
        message: payload?.message || "Failed to load ledger transactions",
        status: payload?.success === false ? 422 : 500,
        code: "VALIDATION",
      });
    }
    const member = asRecord(payload.data.member);
    const account = asRecord(payload.data.account);
    if (num(member.member_id) !== query.memberId || num(account.account_id) !== query.accountId || num(account.deposit_type_cd) !== (query.section === "term" ? 2 : 1)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Member ledger identity mismatch" });
    requireBranch(account, branchId);
    if (!Array.isArray(payload.data.transactions) || !payload.meta) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Incomplete member ledger response" });
    const transactions = payload.data.transactions.map((item) => {
      const raw = asRecord(item); const row = mapTransaction(raw);
      if (!row || num(raw.account_id) !== query.accountId || ![STATUS_POSTED, STATUS_PENDING, STATUS_REJECTED].includes(row.statusCd) || (!query.includePending && row.statusCd !== STATUS_POSTED) || (row.statusCd === STATUS_POSTED && row.runningBalance == null) || (row.statusCd !== STATUS_POSTED && (raw.running_balance !== null))) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid member ledger transaction" });
      return row;
    });
    return {
      summary: mapSummary(payload.data.summary),
      pageSummary: mapPageSummary(payload.data.page_summary),
      transactions,
      meta: mapMeta(payload.meta),
    };
  });
}
