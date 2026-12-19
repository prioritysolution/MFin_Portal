import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLoanSchemeRow } from "../src/features/master/loan-schemes/mappers/loan-schemes.mapper";
import { schemeRepaymentDuration } from "../src/features/los/applications/utils/scheme-duration";

test("uses the returned scheme duration and rejects unsupported or inconsistent terms", () => {
  const scheme = parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 2, default_repay_duration_cd: 2 });
  assert.equal(schemeRepaymentDuration(scheme, 2), 2);
  assert.equal(schemeRepaymentDuration(scheme, 3), null);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 3, default_repay_duration_cd: 3 }), 3), 3);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 3, default_repay_duration_cd: 128 }), 3), null);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, default_repay_duration_cd: 4 }), 4), null);
  assert.equal(schemeRepaymentDuration(parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: 5 }), 5), null);
});

test("derives the duration for each supported schedule when the scheme default is missing", () => {
  for (const [schedule, duration] of [[1, 1], [2, 2], [3, 4], [4, 4]] as const) {
    const scheme = parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: schedule });
    assert.equal(schemeRepaymentDuration(scheme, schedule), duration);
  }
  const monthly = parseLoanSchemeRow({ scheme_id: 1, repay_schedule_cd: "3", default_repay_duration_cd: null });
  assert.equal(schemeRepaymentDuration(monthly), 4);
  assert.equal(schemeRepaymentDuration(monthly, 4), null);
});
