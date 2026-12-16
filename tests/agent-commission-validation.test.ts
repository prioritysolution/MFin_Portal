import { test } from "node:test";
import assert from "node:assert/strict";
import { agentCommissionEditSchema, agentCommissionRowSchema } from "../src/features/master/agent-commission/agent-commission.schema";

const valid = { setup_id: 1, commission_rate: "0.00", fig_type_cd: 1, business_target: "9999999999.99", min_figure_achive: "0.00", is_applicable: false, effective_from: "2026-04-01", is_active: true };

test("commission edit accepts both figure types and independent flags", () => {
  assert.equal(agentCommissionEditSchema.safeParse(valid).success, true);
  assert.equal(agentCommissionEditSchema.safeParse({ ...valid, commission_rate: "9999.99", fig_type_cd: 2, is_applicable: true, is_active: false }).success, true);
});

test("commission edit rejects invalid decimal input without throwing", () => {
  for (const value of ["-1", "1.001", "10000.00", "abc", "1,000", "9".repeat(100)]) {
    assert.equal(agentCommissionEditSchema.safeParse({ ...valid, commission_rate: value }).success, false, value);
  }
  assert.equal(agentCommissionEditSchema.safeParse({ ...valid, business_target: "10000000000.00" }).success, false);
  assert.equal(agentCommissionEditSchema.safeParse({ ...valid, effective_from: "2026-02-30" }).success, false);
});

test("historical nullable fields remain nullable when a row is read", () => {
  const row = agentCommissionRowSchema.parse({ setup_id: 1, comm_purpose: "Collection", commission_rate: "25.00", fig_type_cd: null, business_target: null, min_figure_achive: null, is_applicable: null, effective_from: null, is_active: 1 });
  assert.equal(row.fig_type_cd, null);
  assert.equal(row.is_applicable, null);
  assert.equal(row.business_target, null);
});
