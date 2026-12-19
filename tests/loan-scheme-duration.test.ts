import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLoanSchemeRow } from "../src/features/master/loan-schemes/mappers/loan-schemes.mapper";
import { schemeRepaymentDuration } from "../src/features/los/applications/utils/scheme-duration";

test("uses the returned scheme duration and fails closed on missing or inconsistent terms", () => {
  const scheme = parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 2, default_repay_duration_cd: 2 });
  assert.equal(schemeRepaymentDuration(scheme, 2), 2);
  assert.equal(schemeRepaymentDuration(scheme, 3), null);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 2 }), 2), null);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 2, default_repay_duration_cd: 1 }), 2), null);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 4, default_repay_duration_cd: 4 }), 4), 4);
});
