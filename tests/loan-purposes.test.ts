import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loanPurposeSaveInputSchema } from "@/features/master/loan-purposes/schemas/loan-purposes.schema";
import {
  mapLoanPurposeMeta,
  mapLoanPurposeSaveToDto,
  parseLoanPurposeRow,
} from "@/features/master/loan-purposes/mappers/loan-purposes.mapper";

describe("Loan Purpose Master Schema & Mappers", () => {
  it("parses API DTO row into domain LoanPurpose cleanly", () => {
    const parsed = parseLoanPurposeRow({
      purpose_id: 1,
      purpose_name: "Dairy",
      purp_cate: null,
      project_required: true,
      verification_required: true,
      is_active: true,
      created_by: 1,
      created_at: "16/12/2026 10:00:00",
    });

    assert.ok(parsed);
    assert.equal(parsed.id, 1);
    assert.equal(parsed.purposeName, "Dairy");
    assert.equal(parsed.purpCate, null);
    assert.equal(parsed.projectRequired, true);
    assert.equal(parsed.verificationRequired, true);
    assert.equal(parsed.isActive, true);
  });

  it("validates purpose_name (1..150) and purp_cate (0..127 or null)", () => {
    assert.equal(
      loanPurposeSaveInputSchema.safeParse({
        purposeName: "   ",
        purpCate: null,
        projectRequired: true,
        verificationRequired: false,
        isActive: true,
      }).success,
      false,
    );

    assert.equal(
      loanPurposeSaveInputSchema.safeParse({
        purposeName: "Dairy",
        purpCate: 128,
        projectRequired: true,
        verificationRequired: false,
        isActive: true,
      }).success,
      false,
    );

    const valid = loanPurposeSaveInputSchema.safeParse({
      purposeId: 5,
      purposeName: "  Tailoring  ",
      purpCate: 12,
      projectRequired: false,
      verificationRequired: true,
      isActive: false,
    });
    assert.equal(valid.success, true);
  });

  it("maps full-replacement edit DTO with is_active and never sends created_by", () => {
    const addDto = mapLoanPurposeSaveToDto({
      purposeName: "Dairy",
      purpCate: null,
      projectRequired: true,
      verificationRequired: true,
      isActive: true,
    });
    assert.deepEqual(addDto, {
      purpose_name: "Dairy",
      purp_cate: null,
      project_required: true,
      verification_required: true,
      is_active: true,
    });
    assert.equal("created_by" in addDto, false);

    const editDto = mapLoanPurposeSaveToDto({
      purposeId: 1,
      purposeName: "Dairy",
      purpCate: 3,
      projectRequired: true,
      verificationRequired: false,
      isActive: false,
    });
    assert.deepEqual(editDto, {
      purpose_id: 1,
      purpose_name: "Dairy",
      purp_cate: 3,
      project_required: true,
      verification_required: false,
      is_active: false,
    });
    assert.equal("created_by" in editDto, false);

    const meta = mapLoanPurposeMeta(
      { total: 1, page: 1, per_page: 50, last_page: 1, has_more: false },
      1,
    );
    assert.equal(meta.hasMore, false);
    assert.equal(meta.lastPage, 1);
  });
});
