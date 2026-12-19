import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { depositAccountDtoSchema } from "../src/features/deposits/savings/schemas/deposit-account.schema";
import { mapDepositAccountDto } from "../src/features/deposits/savings/mappers/deposit-account.mapper";
import type { DepositAccountDto } from "../src/features/deposits/savings/types/deposit-account.types";
import {
  isEligibleBorrowerSavingsAccount,
  reconcileDisbursementPreview,
} from "../src/features/lms/disbursement/utils/disbursement-reconciliation";
import { fetchDisbursementPreview } from "../src/features/lms/disbursement/services/disbursement-client";
import { fetchRepaymentSchedule } from "../src/features/lms/repayment-schedule/services/repayment-schedule-client";
import { mapLoanScheduleRow } from "../src/features/lms/repayment-schedule/mappers/repayment-schedule.mapper";
import { reconcileRepaymentSchedule } from "../src/features/lms/repayment-schedule/utils/schedule-reconciliation";
import {
  emptyDisbursementDraft,
  validateDisbursementDraft,
} from "../src/features/los/applications/schemas/loan-application.schema";
import {
  buildIndividualAddPayload,
  buildIndividualEditPayload,
} from "../src/features/los/applications/utils/loan-application-payload";
import { requiresHeadOfficePath } from "../src/lib/permissions";
import { LmsLoanBookView } from "../src/features/lms/loan-book/components/LmsLoanBookView";
import { LmsDisbursementView } from "../src/features/lms/disbursement/components/LmsDisbursementView";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function baseDepositDto(overrides: Partial<DepositAccountDto> = {}): DepositAccountDto {
  return {
    account_id: 17,
    appl_no: "SB-APP-17",
    appl_date: "2026-10-01",
    deposit_type_cd: 1,
    deposit_type_desc: "Savings",
    scheme_id: 1,
    scheme_code: "SB-01",
    scheme_name: "Regular Savings",
    scheme_roi_percent: 4,
    special_catg_cd: 1,
    special_catg_desc: "Normal",
    cust_type_cd: 2,
    cust_type_desc: "Individual",
    cust_id_primary: 9046,
    primary_ref_code: "CUST-001",
    primary_name: "Asha Devi",
    primary_mobile: "9000000000",
    cust_id_joint1: null,
    cust_id_joint2: null,
    op_mode_cd: 1,
    op_mode_desc: "Single",
    nom_regd: false,
    nominee_count: 0,
    signatory_count: 1,
    account_no: null,
    full_account_no: "SB-2026-00017",
    prod_type_cd: 1,
    prod_type_desc: "Savings",
    member_count: 1,
    ref_ac_no: "SB-2026-00017",
    start_date: "2026-10-01",
    current_balance: 2000,
    closing_date: null,
    closing_reason: null,
    is_closed: false,
    fo_id: 2,
    fo_code: "FO-2",
    fo_name: "Anita",
    branch_id: 2,
    branch_code: "BR-2",
    branch_name: "Salt Lake",
    status_cd: 1,
    status_desc: "Active",
    appl_status_cd: 2,
    operational_status_cd: 1,
    is_active: true,
    sb: { sb_id: 17, available_balance: 2000, current_balance: 2000 },
    td: null,
    ...overrides,
  };
}

describe("Prompt 5 §8 savings account eligibility mapping and disbursement filtering", () => {
  it("preserves appl_status_cd and operational_status_cd through Zod schema and mapper", () => {
    const parsed = depositAccountDtoSchema.parse(baseDepositDto()) as DepositAccountDto;
    const mapped = mapDepositAccountDto(parsed);

    assert.equal(mapped.applStatusCd, 2);
    assert.equal(mapped.operationalStatusCd, 1);
    assert.equal(mapped.statusCd, 1);
    assert.equal(mapped.isActive, true);
    assert.equal(isEligibleBorrowerSavingsAccount(mapped, 9046, 2), true);
  });

  it("blocks pending approval, inactive operational status, closed, term, group-type, and other-member accounts", () => {
    const mapCase = (ov: Partial<DepositAccountDto>) =>
      mapDepositAccountDto(
        depositAccountDtoSchema.parse(baseDepositDto(ov)) as DepositAccountDto,
      );

    // Pending application (appl_status_cd = 1)
    assert.equal(
      isEligibleBorrowerSavingsAccount(mapCase({ appl_status_cd: 1 }), 9046, 2),
      false,
    );
    // Inactive / dormant operational status (operational_status_cd = 2) even if status_cd = 1
    assert.equal(
      isEligibleBorrowerSavingsAccount(mapCase({ operational_status_cd: 2 }), 9046, 2),
      false,
    );
    // Operational status != 1 via status_cd = 4 (frozen) when operational_status_cd absent
    assert.equal(
      isEligibleBorrowerSavingsAccount(
        mapCase({ operational_status_cd: null, status_cd: 4 }),
        9046,
        2,
      ),
      false,
    );
    // is_active = false
    assert.equal(
      isEligibleBorrowerSavingsAccount(mapCase({ is_active: false }), 9046, 2),
      false,
    );
    // closing_date present even if is_closed false
    assert.equal(
      isEligibleBorrowerSavingsAccount(
        mapCase({ closing_date: "2026-10-10", is_closed: false }),
        9046,
        2,
      ),
      false,
    );
    // Term deposit (deposit_type_cd = 2)
    assert.equal(
      isEligibleBorrowerSavingsAccount(mapCase({ deposit_type_cd: 2 }), 9046, 2),
      false,
    );
    // Owned by another borrower (e.g. joint holder lookup returned another primary owner)
    assert.equal(
      isEligibleBorrowerSavingsAccount(mapCase({ cust_id_primary: 8888 }), 9046, 2),
      false,
    );
    // Group savings account (cust_type_cd = 1) blocked when individual borrower required
    assert.equal(
      isEligibleBorrowerSavingsAccount(mapCase({ cust_type_cd: 1 }), 9046, 2),
      false,
    );
  });
});

describe("Prompt 5 §4/§8 round-trip bank details, masked edits, and leading zeros", () => {
  it("allows preserved masked account numbers only during edit while omitting masked values from payload", () => {
    const maskedDraft = {
      ...emptyDisbursementDraft(),
      paymentModeCd: "3",
      beneficiaryName: "Asha Devi",
      bankName: "State Bank",
      bankAccountNo: "******7890",
      confirmAccountNo: "******7890",
      ifscCode: "SBIN0001234",
    };

    // Blocked on create
    const createErrs = validateDisbursementDraft(maskedDraft, { allowMaskedAccount: false });
    assert.equal(createErrs.bankAccountNo, "accountInvalid");

    // Allowed untouched on edit, and omitted from wire payload
    const editErrs = validateDisbursementDraft(maskedDraft, { allowMaskedAccount: true });
    assert.deepEqual(editErrs, {});

    const editPayload = buildIndividualEditPayload({
      applicationId: 13,
      applAmount: 38000,
      applTenure: 12,
      repayDurationCd: 4,
      purposeId: 2,
      foId: 2,
      custIdJoint1: null,
      custIdJoint2: null,
      remarks: "Updated amount",
      disbursement: maskedDraft,
    });
    assert.equal(editPayload.bank_account_no, undefined);
    assert.equal(editPayload.ifsc_code, "SBIN0001234");

    // Preserves leading zeros when new full account number entered
    const addPayload = buildIndividualAddPayload({
      applicationDate: "2026-10-15",
      custTypeCd: 2,
      custIdPrimary: 9046,
      custIdJoint1: null,
      custIdJoint2: null,
      schemeId: 1,
      purposeId: 2,
      applAmount: 38000,
      applTenure: 12,
      repayDurationCd: 4,
      foId: 2,
      branchId: 2,
      remarks: "New loan",
      disbursement: {
        ...maskedDraft,
        bankAccountNo: "000123456789",
        confirmAccountNo: "000123456789",
      },
    });
    assert.equal(addPayload.bank_account_no, "000123456789");
  });
});

describe("Prompt 5 §3/§13/§15 routes, permissions, AbortSignal stale cancellation, and financial inconsistency guards", () => {
  it("verifies LOS/LMS routes exist and standard lending paths are not wrongly locked as head-office only", () => {
    const requiredRoutes = [
      "src/app/[locale]/(app)/los/applications/page.tsx",
      "src/app/[locale]/(app)/los/applications/new/page.tsx",
      "src/app/[locale]/(app)/los/applications/[id]/edit/page.tsx",
      "src/app/[locale]/(app)/los/tracking/page.tsx",
      "src/app/[locale]/(app)/los/field-verification/page.tsx",
      "src/app/[locale]/(app)/los/credit-assessment/page.tsx",
      "src/app/[locale]/(app)/los/approval/page.tsx",
      "src/app/[locale]/(app)/lms/disbursement/page.tsx",
      "src/app/[locale]/(app)/lms/repayment-schedule/page.tsx",
      "src/app/[locale]/(app)/lms/loan-book/page.tsx",
      "src/app/[locale]/(app)/lms/member-ledger/page.tsx",
      "src/app/[locale]/(app)/lms/collections/page.tsx",
      "src/app/[locale]/(app)/lms/adjustment/page.tsx",
      "src/app/[locale]/(app)/lms/closure/page.tsx",
      "src/app/[locale]/(app)/lms/par-npa/page.tsx",
      "src/app/[locale]/(app)/lms/defaulters/page.tsx",
    ];
    for (const rel of requiredRoutes) {
      assert.equal(existsSync(rel), true, `Missing route file: ${rel}`);
    }

    assert.equal(requiresHeadOfficePath("/los/approval"), false);
    assert.equal(requiresHeadOfficePath("/lms/disbursement"), false);
    assert.equal(requiresHeadOfficePath("/lms/loan-book"), false);
    assert.equal(requiresHeadOfficePath("/master/roles"), true);
  });

  it("aborts superseded disbursement preview and schedule requests in flight cleanly", async () => {
    let seenSignal: AbortSignal | undefined;
    const controller = new AbortController();

    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined;
      controller.abort();
      if (seenSignal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;

    await assert.rejects(
      () => fetchRepaymentSchedule({ loanAccountId: 9, asOn: "2026-11-15" }, controller.signal),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError",
    );
    assert.equal(seenSignal?.aborted, true);

    await assert.rejects(
      () => fetchDisbursementPreview({ loan_account_id: 9 }, controller.signal),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError",
    );
  });

  it("rejects mismatched preview charge totals and unlinked schedule rows", () => {
    const badCharges = reconcileDisbursementPreview({
      loan_account_id: 9,
      loan_amount: 10000,
      disbursed_amount: 0,
      undisbursed_amount: 10000,
      pending_disbursements: 0,
      gross_amount: 10000,
      charge_deduction: 500,
      other_deduction: 0,
      net_amount: 9500,
      will_be_final: true,
      charges: [
        {
          loan_charge_id: 1,
          charge_id: 2,
          charge_name: "Processing Fee",
          deduct_during_cd: 4,
          source: "scheme",
          charge_amount: 300,
          tax_amount: 54,
          waived_amount: 0,
          net_amount: 354,
        },
      ],
    });
    assert.equal(badCharges.ok, false);
    assert.ok(badCharges.errors.some((e) => e.includes("Sum of charge rows")));

    const foreignSchedule = reconcileRepaymentSchedule(
      [
        mapLoanScheduleRow({
          schedule_id: 1,
          loan_account_id: 99,
          installment_no: 1,
          due_date: "28/11/2026",
          principal_due: 1000,
          interest_due: 100,
          total_due: 1100,
          principal_waived: 0,
          interest_waived: 0,
          advance_paid: 0,
          principal_paid: 0,
          interest_paid: 0,
          paid_amount: 0,
          balance_due: 1100,
          outs_principal: 9000,
          status: "Due",
        }),
      ],
      { expectedLoanAccountId: 9, expectedTenure: 1 },
    );
    assert.equal(foreignSchedule.ok, false);
    assert.ok(foreignSchedule.warnings.some((w) => w.includes("different loan account")));
  });
});

describe("Prompt 5 §20 multi-locale translation parity and distinct localized UI text", () => {
  it("verifies full key parity and distinct non-English rendered labels across bn, hi, or", () => {
    const enJson = JSON.parse(readFileSync("messages/en.json", "utf8")) as Record<string, unknown>;
    const collect = (obj: unknown, prefix = ""): string[] => {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return [prefix];
      return Object.entries(obj).flatMap(([k, v]) => collect(v, prefix ? `${prefix}.${k}` : k));
    };

    const enLoanModuleKeys = new Set(collect(enJson.loanModule, "loanModule"));
    const enLosKeys = new Set(collect(enJson.los, "los"));

    for (const loc of ["bn", "hi", "or"] as const) {
      const locJson = JSON.parse(readFileSync(`messages/${loc}.json`, "utf8")) as Record<string, unknown>;
      const locLoanKeys = new Set(collect(locJson.loanModule, "loanModule"));
      const locLosKeys = new Set(collect(locJson.los, "los"));

      const missingLoan = [...enLoanModuleKeys].filter((k) => !locLoanKeys.has(k));
      const missingLos = [...enLosKeys].filter((k) => !locLosKeys.has(k));
      assert.deepEqual(missingLoan, [], `${loc} missing loanModule keys`);
      assert.deepEqual(missingLos, [], `${loc} missing los keys`);

      const wrap = (node: ReactNode) =>
        renderToStaticMarkup(
          <NextIntlClientProvider locale={loc} timeZone="UTC" messages={locJson}>
            {node}
          </NextIntlClientProvider>,
        );

      const loanBookHtml = wrap(<LmsLoanBookView isHead={true} />);
      const disbHtml = wrap(<LmsDisbursementView isHead={true} />);
      assert.ok(loanBookHtml.length > 0 && disbHtml.length > 0);
      // Assert non-ASCII localized labels render instead of raw translation keys or English fallbacks
      assert.match(loanBookHtml, /[^\u0000-\u007F]/);
      assert.match(disbHtml, /[^\u0000-\u007F]/);
    }
  });
});
