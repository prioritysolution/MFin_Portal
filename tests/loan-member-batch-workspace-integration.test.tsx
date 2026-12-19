import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import {
  createWorkspaceMemberBatchAttempt,
  runWorkspaceMemberBatchPersist,
} from "../src/features/los/applications/components/LoanApplicationWorkspace";
import { LoanApplicationReview } from "../src/features/los/applications/components/LoanApplicationReview";
import { LoanBatchChildren } from "../src/features/los/applications/components/LoanBatchChildren";
import { LoanGroupMembersTable } from "../src/features/los/applications/components/LoanGroupMembersTable";
import { LoanGroupSetup } from "../src/features/los/applications/components/LoanGroupSetup";
import {
  emptyDisbursementDraft,
  emptyHouseholdDraft,
  type GroupMemberDraft,
} from "../src/features/los/applications/schemas/loan-application.schema";
import {
  getRepaymentFrequencyMeta,
  maskAccountNumber,
  type LoanQuotationResult,
} from "../src/features/los/applications/utils/loan-calculations";
import { verifyQuoteUnchanged } from "../src/features/los/applications/utils/quote-validation";
import { fetchLoanApplicationQuote } from "../src/features/los/services/los-client";
import type { LoanApplicationQuote, LoanMemberBatchResult } from "../src/features/los/types/los.types";
import type { LoanSchemeSlab } from "../src/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { LoanSchemeSetup } from "../src/features/master/loan-schemes/types/loan-schemes.types";
import type { Group } from "../src/features/onboarding/group-management/types/group.types";
import { emptyHouseholdFields } from "../src/features/los/applications/utils/loan-household";

const scheme = {
  id: 5,
  schemeName: "Group Enterprise",
  isActive: true,
  repayScheduleCd: 2,
  defaultRepayDurationCd: 2,
  repayScheduleDesc: "Weekly",
  isGuarantorReqd: false,
  isMortgageReqd: false,
} as LoanSchemeSetup;

const slabs: LoanSchemeSlab[] = [
  {
    id: 1,
    schemeId: 5,
    schemeCode: "LS-005",
    schemeName: "Group Enterprise",
    repayScheduleCd: 2,
    repayScheduleDesc: "Weekly",
    schemeIsActive: true,
    minAmount: 1000,
    maxAmount: 15000,
    roi: 12,
    maxDuration: 30,
    amtPer1000: null,
    effectFrom: "2026-01-01",
    isActive: true,
    createdBy: 1,
    createdAt: null,
  },
  {
    id: 2,
    schemeId: 5,
    schemeCode: "LS-005",
    schemeName: "Group Enterprise",
    repayScheduleCd: 2,
    repayScheduleDesc: "Weekly",
    schemeIsActive: true,
    minAmount: 15001,
    maxAmount: 30000,
    roi: 12.5,
    maxDuration: 40,
    amtPer1000: null,
    effectFrom: "2026-01-01",
    isActive: true,
    createdBy: 1,
    createdAt: null,
  },
];

const group = {
  groupId: 3,
  groupName: "Basundhara SHG",
  groupCode: "GRP-003",
  centerId: 8,
  centerName: "Center East",
} as Group;

function makeServerQuote(amount: number, tenure: number, slabId: number, emi: number): LoanApplicationQuote {
  return {
    scheme_id: 5,
    slab_id: slabId,
    slab_max_duration: tenure,
    repay_schedule_cd: 2,
    repay_schedule: "Weekly",
    repay_duration_cd: 2,
    intt_type: "Reducing",
    interest_rate: slabId === 1 ? 12 : 12.5,
    principal_amount: amount,
    tenure,
    installment_amount: emi,
    final_installment_amount: emi,
    total_interest: 400,
    total_repayable: amount + 400,
    application_charges_total: 0,
    sanction_charges_total: 0,
    disbursement_charges_total: 0,
    total_charges: 0,
    net_disbursal_amount: amount,
    apr_percent: null,
    savings_balance: null,
    required_savings: null,
    fees: [],
    schedule_preview: [],
  };
}

function makeQuotation(serverDetails: LoanApplicationQuote): LoanQuotationResult {
  return {
    source: "authoritative",
    serverDetails,
    principal: serverDetails.principal_amount,
    roiPercent: serverDetails.interest_rate,
    calculationMethod: "reducing_balance",
    calculationMethodLabel: serverDetails.intt_type,
    tenure: serverDetails.tenure,
    installmentCount: serverDetails.tenure,
    frequency: getRepaymentFrequencyMeta(2, "Weekly"),
    installmentAmount: serverDetails.installment_amount,
    monthlyEquivalentInstallment: null,
    totalInterestPayable: serverDetails.total_interest,
    totalRepaymentAmount: serverDetails.total_repayable,
    applicableChargesTotal: serverDetails.total_charges,
    upfrontDeductionsTotal: 0,
    estimatedNetDisbursement: serverDetails.net_disbursal_amount,
    proposedDisbursementDate: "2026-10-15",
    firstInstallmentDate: "2026-10-22",
    estimatedMaturityDate: "2027-05-15",
    aprPercent: serverDetails.apr_percent,
    schedulePreview: [],
  };
}

const serverQuoteA = makeServerQuote(10000, 30, 1, 350);
const serverQuoteB = makeServerQuote(20000, 40, 2, 520);

const members: GroupMemberDraft[] = [
  {
    customerId: 10,
    memberCode: "MEM-010",
    memberName: "Asha Devi",
    mobileNo: "9000000010",
    branchId: 1,
    branchName: "Main",
    centerId: 8,
    centerName: "Center East",
    kycVerifiedCount: 2,
    kycCount: 2,
    loanPurpose: "Dairy",
    purposeId: 1,
    tenure: 30,
    requestedAmount: "10000",
    household: emptyHouseholdDraft(),
    disbursement: {
      ...emptyDisbursementDraft(),
      paymentModeCd: "3",
      beneficiaryName: "Asha Devi",
      bankName: "SBI",
      bankBranch: "Cuttack",
      bankAccountNo: "000012341234",
      confirmAccountNo: "000012341234",
      ifscCode: "SBIN0001234",
    },
    quotation: makeQuotation(serverQuoteA),
    quoteKey: JSON.stringify([
      { scheme_id: 5, application_date: "2026-10-15", appl_amount: 10000, appl_tenure: 30, repay_duration_cd: 2, purpose_id: 1, member_id: 10 },
      1,
      2,
      "1:3",
    ]),
  },
  {
    customerId: 11,
    memberCode: "MEM-011",
    memberName: "Mina Das",
    mobileNo: "9000000011",
    branchId: 1,
    branchName: "Main",
    centerId: 8,
    centerName: "Center East",
    kycVerifiedCount: 2,
    kycCount: 2,
    loanPurpose: "Tailoring",
    purposeId: 2,
    tenure: 40,
    requestedAmount: "20000",
    household: emptyHouseholdDraft(),
    disbursement: {
      ...emptyDisbursementDraft(),
      paymentModeCd: "4",
      sbAccountId: "90",
    },
    quotation: makeQuotation(serverQuoteB),
    quoteKey: JSON.stringify([
      { scheme_id: 5, application_date: "2026-10-15", appl_amount: 20000, appl_tenure: 40, repay_duration_cd: 2, purpose_id: 2, member_id: 11 },
      2,
      2,
      "1:3",
    ]),
  },
];

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("connected workspace member-batch submission path", () => {
  it("revalidates quotes, submits frozen batch via BFF, and reconciles out-of-order IDs", async () => {
    const requests: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    let submittedRequestId = "";

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      requests.push({ url, method, body: parsedBody });

      if (url === "/api/los/applications/quote" && method === "POST") {
        const memberId = parsedBody?.member_id;
        return jsonResponse({ success: true, data: memberId === 10 ? serverQuoteA : serverQuoteB });
      }
      if (url === "/api/los/applications" && method === "POST") {
        assert.equal(parsedBody?.action, "bulk_create");
        assert.equal(parsedBody?.member_terms_mode, "member");
        submittedRequestId = String(parsedBody?.request_id);
        return jsonResponse(
          {
            success: true,
            data: {
              status: 201,
              batch: {
                batch_id: 77,
                request_id: submittedRequestId,
                replayed: false,
                applications: [{ application_id: 202 }, { application_id: 201 }],
              } satisfies LoanMemberBatchResult,
            },
          },
          201,
        );
      }
      if (url === "/api/los/applications/202" && method === "GET") {
        return jsonResponse({
          success: true,
          data: { application_id: 202, cust_id_primary: 11, batch_id: 77 },
        });
      }
      if (url === "/api/los/applications/201" && method === "GET") {
        return jsonResponse({
          success: true,
          data: { application_id: 201, cust_id_primary: 10, batch_id: 77 },
        });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    }) as typeof fetch;

    for (const member of members) {
      const [quoteInput] = JSON.parse(member.quoteKey!);
      const unchanged = await verifyQuoteUnchanged(
        quoteInput,
        member.quotation!.serverDetails!,
        fetchLoanApplicationQuote,
      );
      assert.equal(unchanged, true);
    }

    const attempt = createWorkspaceMemberBatchAttempt({
      groupMembers: members,
      selectedScheme: scheme,
      schemeSlabs: slabs,
      applicationDate: "2026-10-15",
      branchId: "1",
      selectedGroup: group,
      foId: "9",
      remarks: "Joint SHG cycle",
      invalidTermsMessage: "Fix validation errors",
    });

    const receipts: LoanMemberBatchResult[] = [];
    const outcome = await runWorkspaceMemberBatchPersist(attempt, (result) => receipts.push(result));
    assert.equal(outcome.ok, true);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0]?.batch_id, 77);
    assert.equal(outcome.mapping.get(10), 201);
    assert.equal(outcome.mapping.get(11), 202);
    assert.deepEqual(
      requests.map((r) => `${r.method} ${r.url}`),
      [
        "POST /api/los/applications/quote",
        "POST /api/los/applications/quote",
        "POST /api/los/applications",
        "GET /api/los/applications/202",
        "GET /api/los/applications/201",
      ],
    );
  });

  it("serializes each member's outstanding amount and remarks without a previous account reference", () => {
    const scopedMembers = members.map((member, index) => ({ ...member, previousAccountId: index === 0 ? 91 : undefined, previousOutstanding: index === 0 ? 125.5 : undefined, remarks: index === 0 ? "Member A note" : "Member B note" }));
    const attempt = createWorkspaceMemberBatchAttempt({ groupMembers: scopedMembers, selectedScheme: scheme, schemeSlabs: slabs, applicationDate:"2026-10-15", branchId:"1", selectedGroup:group, foId:"9", remarks:"Header note", invalidTermsMessage:"invalid" });
    const payload = JSON.parse(attempt.frozen);
    assert.equal("prev_account_id" in payload.members[0],false); assert.equal(payload.members[0].prev_outs_amt,125.5); assert.equal(payload.members[0].remarks,"Member A note");
    assert.equal(payload.members[1].remarks,"Member B note"); assert.equal("prev_account_id" in payload.members[1],false);
    assert.equal("loan_purpose" in payload.members[0],false);
  });

  it("includes only the selected household for each member in the submitted workspace batch", () => {
    const assessed = members.map((member, index) => ({ ...member, householdEnabled: index === 0, householdFields: { ...emptyHouseholdFields(), monthly_income: index === 0 ? "12500" : "9999", family_member: "3" } }));
    const attempt = createWorkspaceMemberBatchAttempt({ groupMembers: assessed, selectedScheme: scheme, schemeSlabs: slabs, applicationDate: "2026-10-15", branchId: "1", selectedGroup: group, foId: "9", remarks: "", invalidTermsMessage: "invalid" });
    const payload = JSON.parse(attempt.frozen);
    assert.deepEqual(payload.members[0].household, { family_member: 3, monthly_income: 12500 });
    assert.equal("household" in payload.members[1], false);
  });

  it("retains the receipt and does not repost when a member household read-back differs", async () => {
    const assessed = members.map((member, index) => ({ ...member, householdEnabled: index === 0, householdFields: { ...emptyHouseholdFields(), monthly_income: "12500" } }));
    const attempt = createWorkspaceMemberBatchAttempt({ groupMembers: assessed, selectedScheme: scheme, schemeSlabs: slabs, applicationDate: "2026-10-15", branchId: "1", selectedGroup: group, foId: "9", remarks: "", invalidTermsMessage: "invalid" });
    const requestId = JSON.parse(attempt.frozen).request_id;
    let posts = 0;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (url === "/api/los/applications" && init?.method === "POST") { posts++; return jsonResponse({ success: true, data: { status: 201, batch: { batch_id: 77, request_id: requestId, replayed: false, applications: [{ application_id: 201 }, { application_id: 202 }] } } }, 201); }
      if (url === "/api/los/applications/201") return jsonResponse({ success: true, data: { application_id: 201, cust_id_primary: 10, batch_id: 77, household: { id: 1, loan_application_id: 201, monthly_income: 99 } } });
      if (url === "/api/los/applications/202") return jsonResponse({ success: true, data: { application_id: 202, cust_id_primary: 11, batch_id: 77, household: null } });
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;
    let receipt: LoanMemberBatchResult | null = null;
    const first = await runWorkspaceMemberBatchPersist(attempt, (value) => { receipt = value; });
    assert.equal(first.ok, false); assert.ok(receipt); assert.equal(posts, 1);
    const second = await runWorkspaceMemberBatchPersist({ ...attempt, result: receipt }, () => assert.fail("Unexpected repost"));
    assert.equal(second.ok, false); assert.equal(posts, 1);
  });

  it("retries with identical frozen UUID/payload on timeout, skips POST if read-back fails, and maps 422/409", async () => {
    const attempt = createWorkspaceMemberBatchAttempt({
      groupMembers: members,
      selectedScheme: scheme,
      schemeSlabs: slabs,
      applicationDate: "2026-10-15",
      branchId: "1",
      selectedGroup: group,
      foId: "9",
      remarks: "",
      invalidTermsMessage: "Fix validation errors",
    });
    const parsedFrozen = JSON.parse(attempt.frozen) as { request_id: string };

    // 1) Network timeout followed by 200 replay with byte-identical payload
    const postBodies: string[] = [];
    let call = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/los/applications") {
        call++;
        postBodies.push(String(init?.body));
        if (call === 1) throw new TypeError("network timeout");
        return jsonResponse({
          success: true,
          data: {
            status: 200,
            batch: {
              batch_id: 77,
              request_id: parsedFrozen.request_id,
              replayed: true,
              applications: [{ application_id: 201 }, { application_id: 202 }],
            },
          },
        });
      }
      if (url === "/api/los/applications/201") {
        return jsonResponse({ success: true, data: { application_id: 201, cust_id_primary: 10, batch_id: 77 } });
      }
      if (url === "/api/los/applications/202") {
        return jsonResponse({ success: true, data: { application_id: 202, cust_id_primary: 11, batch_id: 77 } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const failedFirst = await runWorkspaceMemberBatchPersist(attempt, () => assert.fail("no receipt expected"));
    assert.equal(failedFirst.ok, false);
    assert.equal(failedFirst.clearAttempt, false);
    assert.equal(failedFirst.conflict, false);
    assert.equal(failedFirst.hasReceipt, false);

    const replayed = await runWorkspaceMemberBatchPersist(attempt, () => undefined);
    assert.equal(replayed.ok, true);
    assert.equal(postBodies.length, 2);
    assert.equal(postBodies[0], postBodies[1]);

    // 2) Receipt captured, read-back fails -> retry must NOT re-POST
    let receipt: LoanMemberBatchResult | null = null;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url === "/api/los/applications") {
        return jsonResponse(
          {
            success: true,
            data: {
              status: 201,
              batch: {
                batch_id: 78,
                request_id: parsedFrozen.request_id,
                replayed: false,
                applications: [{ application_id: 301 }, { application_id: 302 }],
              },
            },
          },
          201,
        );
      }
      return jsonResponse({ success: false, message: "Read failed", code: "SERVER" }, 500);
    }) as typeof fetch;

    const readFailed = await runWorkspaceMemberBatchPersist(attempt, (res) => {
      receipt = res;
    });
    assert.equal(readFailed.ok, false);
    assert.equal(readFailed.hasReceipt, true);
    assert.ok(receipt);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url === "/api/los/applications") assert.fail("must not re-POST once receipt exists");
      if (url === "/api/los/applications/301") {
        return jsonResponse({ success: true, data: { application_id: 301, cust_id_primary: 10, batch_id: 78 } });
      }
      if (url === "/api/los/applications/302") {
        return jsonResponse({ success: true, data: { application_id: 302, cust_id_primary: 11, batch_id: 78 } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const reconciled = await runWorkspaceMemberBatchPersist({ ...attempt, result: receipt }, () => undefined);
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.mapping.get(10), 301);
    assert.equal(reconciled.mapping.get(11), 302);

    // 3) 422 atomic validation error clears attempt and maps member-indexed errors
    globalThis.fetch = (async () =>
      jsonResponse(
        {
          success: false,
          message: "Validation failed",
          code: "VALIDATION",
          errors: {
            formErrors: [],
            fieldErrors: { "members.1.ifsc_code": ["Invalid IFSC"] },
          },
        },
        422,
      )) as typeof fetch;
    const validationErr = await runWorkspaceMemberBatchPersist(attempt, () => assert.fail("no receipt"));
    assert.equal(validationErr.ok, false);
    assert.equal(validationErr.clearAttempt, true);
    assert.deepEqual(validationErr.batchErrors, { 11: ["Invalid IFSC"] });

    // 4) 409 conflict locks duplicate retry
    globalThis.fetch = (async () =>
      jsonResponse({ success: false, message: "Request ID conflict", code: "CONFLICT" }, 409)) as typeof fetch;
    const conflictErr = await runWorkspaceMemberBatchPersist(attempt, () => assert.fail("no receipt"));
    assert.equal(conflictErr.ok, false);
    assert.equal(conflictErr.clearAttempt, false);
    assert.equal(conflictErr.conflict, true);
  });

  it("renders connected group setup, member table alerts, masked review, and batch children across all 4 locales", () => {
    for (const locale of ["en", "bn", "hi", "or"] as const) {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) as Record<string, unknown>;
      const wrap = (node: ReactNode) =>
        renderToStaticMarkup(
          <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
            {node}
          </NextIntlClientProvider>,
        );

      const setupHtml = wrap(
        <LoanGroupSetup
          mode="create"
          memberTermsMode={true}
          isHead={true}
          branchName="Main"
          branchId="1"
          centerName="Center East"
          applicationDate="2026-10-15"
          onChangeApplicationDate={() => undefined}
          onChangeBranchId={() => undefined}
          selectedGroup={group}
          onSelectGroup={() => undefined}
          onClearGroup={() => undefined}
          schemes={[scheme]}
          schemesLoading={false}
          selectedScheme={scheme}
          schemeId="5"
          onChangeSchemeId={() => undefined}
          purposeId=""
          purposes={[]}
          purposesLoading={false}
          onChangePurposeId={() => undefined}
          foId="9"
          onChangeFoId={() => undefined}
          tenure=""
          onChangeTenure={() => undefined}
          defaultSlab={slabs[0]}
          remarks=""
          onChangeRemarks={() => undefined}
          headerComplete={true}
          errors={{}}
          formatMoney={(v) => `₹${v}`}
        />,
      );
      assert.doesNotMatch(setupHtml, /id="loan-group-purpose"/);
      assert.doesNotMatch(setupHtml, /<input[^>]*name="tenure"/);

      const tableHtml = wrap(
        <LoanGroupMembersTable
          members={members}
          memberTermsMode={true}
          paymentModes={[
            { code: 1, label: "Cash" },
            { code: 3, label: "Bank Transfer" },
            { code: 4, label: "S/B Account" },
          ]}
          submissionErrors={{ 11: ["Invalid SB account"] }}
          headerComplete={true}
          applicationDate="2026-10-15"
          scheme={scheme}
          schemeSlabs={slabs}
          groupTenure={0}
          purposeId={null}
          quoteScope="1:3"
          disbursement={emptyDisbursementDraft()}
          paymentModeLabel=""
          onAddMember={() => undefined}
          onEditMember={() => undefined}
          onViewMember={() => undefined}
          onRemoveMember={() => undefined}
        />,
      );
      assert.match(tableHtml, /Invalid SB account/);
      assert.match(tableHtml, /30 Weekly/);
      assert.match(tableHtml, /40 Weekly/);

      wrap(
        <LoanApplicationReview
          open={true}
          onClose={() => undefined}
          mode="create"
          appMode="group"
          applicationDate="2026-10-15"
          primaryMember={null}
          jointHolders={[]}
          selectedGroup={group}
          scheme={scheme}
          requestedAmount={30000}
          tenure={0}
          quotation={null}
          household={emptyHouseholdDraft()}
          disbursement={emptyDisbursementDraft()}
          paymentModeLabel=""
          memberTermsMode={true}
          paymentModes={[
            { code: 1, label: "Cash" },
            { code: 3, label: "Bank Transfer" },
            { code: 4, label: "S/B Account" },
          ]}
          groupMembers={members}
          chargesCount={0}
          guarantorsCount={0}
          mortgagesCount={0}
          hasProject={false}
          saving={false}
          onConfirmSubmit={async () => undefined}
        />,
      );
      assert.equal(maskAccountNumber("000012341234"), "••••••••1234");

      const childHtml = wrap(
        <LoanBatchChildren
          applicationId={201}
          memberId={10}
          batchId={77}
          scheme={scheme}
          schemeCharges={[]}
          schemeChargesLoading={false}
          relationshipOptions={[]}
          onBusyChange={() => undefined}
        />,
      );
      assert.match(childHtml, /201/);
      assert.match(childHtml, /role="status"/);
    }
  });
});
