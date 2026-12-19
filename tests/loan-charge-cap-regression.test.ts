import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapChargeSetupDto } from "../src/features/master/charges-setup/mappers/charges-setup.mapper";

describe("loan charge cap mapping", () => {
  const base = { charge_id: 1, charge_name: "Fee", charge_rate: 1, figure_cd: 2 };
  it("preserves numeric, zero and null caps and treats an absent loan cap as null", () => {
    assert.equal(mapChargeSetupDto({ ...base, max_amount: "123.45" }, "loan")?.maxAmount, 123.45);
    assert.equal(mapChargeSetupDto({ ...base, max_amount: 0 }, "loan")?.maxAmount, 0);
    assert.equal(mapChargeSetupDto({ ...base, max_amount: null }, "loan")?.maxAmount, null);
    assert.equal(mapChargeSetupDto(base, "loan")?.maxAmount, null);
  });
  it("rejects malformed loan caps without altering deposit mapping", () => {
    assert.equal(mapChargeSetupDto({ ...base, max_amount: "invalid" }, "loan"), null);
    const deposit = mapChargeSetupDto({ ...base, max_amount: "invalid" }, "deposit");
    assert.ok(deposit);
    assert.equal("maxAmount" in deposit, false);
  });
});
