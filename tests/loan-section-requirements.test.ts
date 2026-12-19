import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLoanSchemeRow } from "../src/features/master/loan-schemes/mappers/loan-schemes.mapper";
import { parseLoanPurposeRow } from "../src/features/master/loan-purposes/mappers/loan-purposes.mapper";
import { toggleLoanPurposeStatus } from "../src/features/master/loan-purposes/services/loan-purposes-client";

test("missing scheme requirements remain distinct from explicit false", () => {
  const unknown = parseLoanSchemeRow({ scheme_id: 1 });
  assert.equal(unknown?.guarantorRequirementKnown, false);
  assert.equal(unknown?.mortgageRequirementKnown, false);
  assert.equal(unknown?.isGuarantorReqd, null);
  assert.equal(unknown?.isMortgageReqd, null);
  const explicit = parseLoanSchemeRow({ scheme_id: 1, is_guarantor_reqd: true, is_mortgage_reqd: false });
  assert.equal(explicit?.guarantorRequirementKnown, true);
  assert.equal(explicit?.isGuarantorReqd, true);
  assert.equal(explicit?.mortgageRequirementKnown, true);
  assert.equal(explicit?.isMortgageReqd, false);
});

test("project requirement is known only when purpose supplies a recognized flag", () => {
  assert.equal(parseLoanPurposeRow({ purpose_id: 1 })?.projectRequirementKnown, false);
  assert.equal(parseLoanPurposeRow({ purpose_id: 1, project_required: null })?.projectRequired, null);
  assert.equal(parseLoanPurposeRow({ purpose_id: 1, project_required: "unknown" })?.projectRequired, null);
  assert.equal(parseLoanPurposeRow({ purpose_id: 1, project_required: 0 })?.projectRequirementKnown, true);
  assert.equal(parseLoanPurposeRow({ purpose_id: 1, project_required: 1 })?.projectRequired, true);
});

test("purpose status change cannot overwrite an unknown project requirement", async () => {
  const item = parseLoanPurposeRow({ purpose_id: 1, purpose_name: "Example", project_required: null });
  assert.ok(item);
  await assert.rejects(toggleLoanPurposeStatus(item, false), /requirement must be resolved/);
});
