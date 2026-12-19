import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

const enMessages = JSON.parse(readFileSync("messages/en.json", "utf8"));
const bnMessages = JSON.parse(readFileSync("messages/bn.json", "utf8"));
const hiMessages = JSON.parse(readFileSync("messages/hi.json", "utf8"));
const orMessages = JSON.parse(readFileSync("messages/or.json", "utf8"));
import {
  buildBalanceTrendPoints,
  computeLedgerDatePresetRange,
  filterLedgerAccounts,
  fromMemberLedgerTransaction,
  fromSavingsTransaction,
  resolveAccountMemberId,
  splitAccountsBySection,
  toPrintSavingsTransaction,
  type LedgerAccountItem,
} from "../src/features/deposits/member-ledger/member-ledger.utils";
import {
  fetchMemberLedger,
  fetchMemberLedgerTransactions,
} from "../src/features/deposits/member-ledger/services/member-ledger-client";
import {
  memberLedgerBranchScope,
  memberLedgerTxnQuery,
} from "../src/features/deposits/member-ledger/member-ledger-query";
import { MemberLedgerAccountHeader } from "../src/features/deposits/member-ledger/components/MemberLedgerAccountHeader";
import { MemberLedgerSummaryCards } from "../src/features/deposits/member-ledger/components/MemberLedgerSummaryCards";
import { MemberLedgerAnalytics } from "../src/features/deposits/member-ledger/components/MemberLedgerAnalytics";
import { MemberLedgerAccountExplorer } from "../src/features/deposits/member-ledger/components/MemberLedgerAccountExplorer";
import { MemberLedgerTransactionTable } from "../src/features/deposits/member-ledger/components/MemberLedgerTransactionTable";
import type {
  MemberLedgerSummary,
  MemberLedgerTransaction,
} from "../src/features/deposits/member-ledger/types/member-ledger.types";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function withIntl(children: ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
      {children}
    </NextIntlClientProvider>
  );
}

function makeAccount(overrides: Partial<LedgerAccountItem> = {}): LedgerAccountItem {
  return {
    accountId: 101,
    applNo: "SB-APP-101",
    applDate: "2026-04-01",
    depositTypeCd: 1,
    depositTypeDesc: "Savings Deposit",
    schemeId: 10,
    schemeCode: "SB-01",
    schemeName: "Regular Savings",
    schemeRoiPercent: 4,
    specialCatgCd: 1,
    specialCatgDesc: "Normal",
    custTypeCd: 2,
    custTypeDesc: "Individual",
    custIdPrimary: 9046,
    primaryRefCode: "MEM-9046",
    primaryName: "Basanti Naskar",
    primaryMobile: "9000000000",
    custIdJoint1: null,
    joint1RefCode: "",
    joint1Name: "",
    custIdJoint2: null,
    joint2RefCode: "",
    joint2Name: "",
    holderName: "Basanti Naskar",
    opModeCd: 1,
    opModeDesc: "Single",
    nomRegd: false,
    nomineeCount: 0,
    signatoryCount: 1,
    accountNo: 1,
    fullAccountNo: "SB-000001",
    prodTypeCd: 1,
    prodTypeDesc: "Individual Savings",
    memberCount: 1,
    refAcNo: null,
    startDate: "2026-04-01",
    currentBalance: 8500,
    availableBalance: 8500,
    closingDate: null,
    closingReason: null,
    isClosed: false,
    foId: null,
    foCode: "",
    foName: "",
    branchId: 1,
    branchCode: "HO",
    branchName: "Head Office",
    statusCd: 1,
    statusDesc: "Active",
    applStatusCd: 2,
    operationalStatusCd: 1,
    hasSavingsDetail: true,
    closingDateVerified: true,
    isActive: true,
    createdBy: 1,
    createdByName: "Admin",
    createdAt: "2026-04-01",
    cbsAcNo: null,
    openingDeposit: 500,
    sbRoi: 4,
    sbId: 1,
    td: null,
    groupName: "Titli Mahila Samiti",
    resolvedMemberId: 9046,
    ...overrides,
  };
}

function makeTxn(overrides: Partial<MemberLedgerTransaction> = {}): MemberLedgerTransaction {
  return {
    transId: 1,
    transNo: "ST-000001",
    transDate: "2026-12-10",
    transModeDesc: "Cash",
    transTypeDesc: "Deposit",
    creditAmount: 500,
    debitAmount: 0,
    runningBalance: 8500,
    ledgerNarration: "Weekly savings deposit",
    voucherNo: "V-001",
    statusCd: 2,
    statusDesc: "Posted",
    ...overrides,
  };
}

const sampleSummary: MemberLedgerSummary = {
  fromDate: "2026-12-01",
  toDate: "2026-12-18",
  openingBalance: 8000,
  totalCredit: 1500,
  totalDebit: 1000,
  closingBalance: 8500,
  postedCount: 4,
  pendingCount: 1,
  rejectedCount: 1,
};

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

describe("Member ledger utilities & calculations", () => {
  it("computes date presets accurately against businessDate and FinYear", () => {
    assert.deepEqual(computeLedgerDatePresetRange("all", "2026-12-18"), {
      fromDate: "",
      toDate: "",
    });
    assert.deepEqual(computeLedgerDatePresetRange("today", "2026-12-18"), {
      fromDate: "2026-12-18",
      toDate: "2026-12-18",
    });
    assert.deepEqual(computeLedgerDatePresetRange("this_month", "2026-12-18"), {
      fromDate: "2026-12-01",
      toDate: "2026-12-18",
    });
    assert.deepEqual(computeLedgerDatePresetRange("last_month", "2026-03-10"), {
      fromDate: "2026-02-01",
      toDate: "2026-02-28",
    });
    assert.deepEqual(
      computeLedgerDatePresetRange("fin_year", "2026-12-18", {
        yearId: 5,
        yearName: "FY 2026-27",
        startDate: "01/04/2026",
        endDate: "31/03/2027",
        isActive: true,
      }),
      { fromDate: "2026-04-01", toDate: "2027-03-31" },
    );
    assert.deepEqual(computeLedgerDatePresetRange("fin_year", "2026-02-15", null), {
      fromDate: "",
      toDate: "",
    });
  });

  it("never mistakes a group-owned cust_id_primary for a member_id", () => {
    const groupOwned = makeAccount({
      custTypeCd: 1,
      custIdPrimary: 22,
      resolvedMemberId: null,
    });
    assert.equal(resolveAccountMemberId(groupOwned, null), null);
    assert.equal(resolveAccountMemberId(groupOwned, 9046), null);

    const individual = makeAccount({ custTypeCd: 2, custIdPrimary: 9046, resolvedMemberId: null });
    assert.equal(resolveAccountMemberId(individual, null), 9046);
    assert.equal(resolveAccountMemberId(individual, 9999), 9999);
  });

  it("filters accounts by scheme, open/closed status, search keyword and splits counts", () => {
    const sbOpen = makeAccount({ accountId: 1, depositTypeCd: 1, schemeId: 10, isClosed: false });
    const sbClosed = makeAccount({
      accountId: 2,
      depositTypeCd: 1,
      schemeId: 11,
      fullAccountNo: "SB-000002",
      holderName: "Anjali Das",
      isClosed: true,
    });
    const tdOpen = makeAccount({
      accountId: 3,
      depositTypeCd: 2,
      schemeId: 20,
      fullAccountNo: "TD-000003",
      schemeName: "Fixed Deposit",
      isClosed: false,
    });

    const filteredOpen = filterLedgerAccounts([sbOpen, sbClosed, tdOpen], {
      schemeId: "",
      statusFilter: "open",
      keyword: "",
    });
    const split = splitAccountsBySection(filteredOpen);
    assert.equal(split.savings.length, 1);
    assert.equal(split.term.length, 1);

    const searched = filterLedgerAccounts([sbOpen, sbClosed, tdOpen], {
      schemeId: "",
      statusFilter: "all",
      keyword: "anjali",
    });
    assert.deepEqual(
      searched.map((a) => a.accountId),
      [2],
    );
  });

  it("builds chronological balance trend from posted rows only", () => {
    const rows = [
      makeTxn({ transId: 3, transDate: "2026-12-12", runningBalance: 9000, statusCd: 1 }), // pending excluded
      makeTxn({ transId: 4, transDate: "2026-12-13", runningBalance: 9000, statusCd: 3 }), // rejected excluded
      makeTxn({ transId: 2, transDate: "2026-12-11", runningBalance: 8500, statusCd: 2 }),
      makeTxn({ transId: 1, transDate: "2026-12-10", runningBalance: 8000, statusCd: 2 }),
    ];
    const points = buildBalanceTrendPoints(rows);
    assert.deepEqual(
      points.map((p) => ({ transId: p.transId, balance: p.balance })),
      [
        { transId: 1, balance: 8000 },
        { transId: 2, balance: 8500 },
      ],
    );
  });

  it("adapts transactions cleanly between ledger and print representations", () => {
    const account = makeAccount();
    const row = fromMemberLedgerTransaction(makeTxn({ creditAmount: 0, debitAmount: 400 }));
    const printRow = toPrintSavingsTransaction(row, account);
    assert.equal(printRow.transAmount, 400);
    assert.equal(printRow.transTypeCd, 2);

    const back = fromSavingsTransaction(printRow);
    assert.equal(back.debitAmount, 400);
    assert.equal(back.creditAmount, 0);
  });
});

describe("Member ledger query validation & client signal forwarding", () => {
  it("enforces branch scope and rejects invalid sort or inverted dates", () => {
    assert.equal(memberLedgerBranchScope({ isHead: true, branchId: null }), undefined);
    assert.equal(memberLedgerBranchScope({ isHead: false, branchId: 3 }), 3);
    assert.throws(() => memberLedgerBranchScope({ isHead: false, branchId: null }));

    assert.throws(() =>
      memberLedgerTxnQuery(
        new Request("http://localhost/api/deposits/member-ledger/transactions?member_id=1&account_id=2&sort=invalid"),
      ),
    );
    assert.throws(() =>
      memberLedgerTxnQuery(
        new Request("http://localhost/api/deposits/member-ledger/transactions?member_id=1&account_id=2&from_date=2026-12-18&to_date=2026-12-01"),
      ),
    );

    const valid = memberLedgerTxnQuery(
      new Request("http://localhost/api/deposits/member-ledger/transactions?member_id=1&account_id=2&sort=asc&include_pending=1"),
    );
    assert.equal(valid.sort, "asc");
    assert.equal(valid.includePending, true);
  });

  it("forwards sort, signal and no-store cache policy from member-ledger-client", async () => {
    const seenUrls: string[] = [];
    const seenSignals: (AbortSignal | undefined)[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenUrls.push(String(input));
      seenSignals.push(init?.signal ?? undefined);
      assert.equal(init?.cache, "no-store");
      if (String(input).includes("/transactions")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { summary: sampleSummary, transactions: [makeTxn()], meta: { total: 1, page: 1, perPage: 20, lastPage: 1, hasMore: false } },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            member: { memberId: 9046, memberCode: "1001", refCode: "MEM-1", memberName: "Basanti", mobileNo: "900", branchId: 1 },
            savings: { accountCount: 1, openAccountCount: 1, totalBalance: 8500, totalCredit: 1500, totalDebit: 1000, accounts: [] },
            termDeposit: { accountCount: 0, openAccountCount: 0, totalBalance: 0, totalCredit: 0, totalDebit: 0, accounts: [] },
          },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const ac = new AbortController();
    await fetchMemberLedger(9046, ac.signal);
    const txRes = await fetchMemberLedgerTransactions(
      { memberId: 9046, accountId: 101, section: "savings", sort: "asc", includePending: true },
      ac.signal,
    );
    assert.equal(txRes.summary.closingBalance, 8500);
    assert.ok(seenUrls[0].includes("member_id=9046"));
    assert.ok(seenUrls[1].includes("sort=asc"));
    assert.ok(seenSignals[0] instanceof AbortSignal);
    assert.ok(seenSignals[1] instanceof AbortSignal);
  });
});

describe("Member ledger UI components & i18n parity", () => {
  it("renders profile header, summary KPI cards, SVG analytics, explorer and ledger table cleanly", () => {
    const tdAccount = makeAccount({
      accountId: 202,
      depositTypeCd: 2,
      fullAccountNo: "TD-000009",
      currentBalance: 50000,
      td: {
        autoDebit: true,
        sbCreditAcId: 101,
        slabId: 3,
        confirmedTerms: null,
        startDate: "2026-04-01",
        accountNo: 9,
        refAcNo: null,
        periodYy: 1,
        periodMm: 6,
        periodDd: 0,
        roi: 8.5,
        instNo: 18,
        instAmount: 2500,
        maturityDate: "2027-10-01",
        maturityAmount: 54500,
        interestPayable: 4500,
        maturityInstruction: "Pay to S/B",
        currentBalance: 50000,
      },
    });

    const headerHtml = renderToStaticMarkup(
      withIntl(
        <MemberLedgerAccountHeader
          account={tdAccount}
          memberProfile={{
            memberId: 9046,
            memberCode: "MEM-9046",
            refCode: "REF-1",
            memberName: "Basanti Naskar",
            mobileNo: "9000000000",
            branchId: 1,
          }}
        />,
      ),
    );
    assert.ok(headerHtml.includes("TD-000009"));
    assert.ok(headerHtml.includes("Titli Mahila Samiti"));
    assert.ok(headerHtml.includes("54,500.00"));

    const summaryHtml = renderToStaticMarkup(
      withIntl(
        <MemberLedgerSummaryCards
          summary={{ ...sampleSummary, closingBalance: 7200 }}
          currentBalance={8500}
          isGroupOwnedAccount={false}
          hasDateRange
          loading={false}
        />,
      ),
    );
    assert.ok(summaryHtml.includes("Period closing balance"));
    assert.ok(summaryHtml.includes("Current account balance"));
    assert.ok(summaryHtml.includes("Posted: 4"));

    const analyticsHtml = renderToStaticMarkup(
      withIntl(
        <MemberLedgerAnalytics
          expanded
          onExpandedChange={() => {}}
          summary={sampleSummary}
          trendPoints={buildBalanceTrendPoints([
            makeTxn({ transId: 1, transDate: "2026-12-10", runningBalance: 8000 }),
            makeTxn({ transId: 2, transDate: "2026-12-12", runningBalance: 8500 }),
          ])}
          trendTruncated
          loading={false}
          error={null}
          isGroupOwnedAccount={false}
        />,
      ),
    );
    assert.ok(analyticsHtml.includes("<svg"));
    assert.ok(analyticsHtml.includes("Latest 200 posted entries"));

    const explorerHtml = renderToStaticMarkup(
      withIntl(
        <MemberLedgerAccountExplorer
          tab="savings"
          accounts={[makeAccount()]}
          accountsTotal={60}
          accountsHasMore
          loading={false}
          selectedAccountId={101}
          selectedAccount={makeAccount()}
          searchKeyword=""
          groupMemberLimitReached={false}
          mobileOpen={false}
          onToggleMobile={() => {}}
          onSearchChange={() => {}}
          onSelectAccount={() => {}}
          onLoadMore={() => {}}
        />,
      ),
    );
    assert.ok(explorerHtml.includes("Load more (1 of 60)"));
    assert.ok(explorerHtml.includes("60 matching accounts"));

    const tableHtml = renderToStaticMarkup(
      withIntl(
        <MemberLedgerTransactionTable
          account={makeAccount()}
          businessDate="2026-12-18"
          datePreset="this_month"
          financialYearAvailable
          usesMemberLedgerTransactions
          summary={null}
          pageSummary={null}
          fromDate="2026-12-01"
          toDate="2026-12-18"
          dateError={false}
          txnType=""
          txnStatus="posted_pending"
          sort="asc"
          txnSearch=""
          rows={[
            fromMemberLedgerTransaction(makeTxn({ transId: 1, statusCd: 2, runningBalance: 8500 })),
            fromMemberLedgerTransaction(
              makeTxn({ transId: 2, statusCd: 1, statusDesc: "Pending", runningBalance: 9999 }),
            ),
            fromMemberLedgerTransaction(
              makeTxn({ transId: 3, statusCd: 3, statusDesc: "Rejected", runningBalance: 9999 }),
            ),
          ]}
          total={3}
          page={1}
          pageSize={20}
          loading={false}
          sortLimitedNotice={false}
          printPreparing={false}
          printBusy={false}
          onDatePresetChange={() => {}}
          onDateRangeChange={() => {}}
          onTxnTypeChange={() => {}}
          onTxnStatusChange={() => {}}
          onSortChange={() => {}}
          onTxnSearchChange={() => {}}
          onResetTxnFilters={() => {}}
          onPageChange={() => {}}
          onPageSizeChange={() => {}}
          onStartPrint={() => {}}
        />,
      ),
    );
    assert.ok(tableHtml.includes("Sent for approval"));
    assert.ok(!tableHtml.includes("9,999.00"));
    assert.ok(tableHtml.includes("Current FY"));
  });

  it("keeps memberLedger translation keys in complete parity across en, bn, hi, or", () => {
    const enKeys = collectLeafKeys(enMessages.deposits.memberLedger);
    assert.deepEqual(collectLeafKeys(bnMessages.deposits.memberLedger), enKeys);
    assert.deepEqual(collectLeafKeys(hiMessages.deposits.memberLedger), enKeys);
    assert.deepEqual(collectLeafKeys(orMessages.deposits.memberLedger), enKeys);
  });

  it("does not reference collection_group_id in member ledger source files", () => {
    const hookSrc = readFileSync(
      "src/features/deposits/member-ledger/hooks/useMemberLedgerDashboard.ts",
      "utf8",
    );
    const serviceSrc = readFileSync(
      "src/features/deposits/member-ledger/services/member-ledger.service.ts",
      "utf8",
    );
    assert.equal(hookSrc.includes("collection_group_id"), false);
    assert.equal(serviceSrc.includes("collection_group_id"), false);
  });
});
