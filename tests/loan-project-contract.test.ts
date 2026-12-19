import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { individualProjectSchema } from "../src/features/los/schemas/loan-individual-children.schema";
import { emptyProjectDraft, projectDetailsValid, projectIncomePayload } from "../src/features/los/applications/components/LoanProjectsSection";
import type { LoanApplicationProject } from "../src/features/los/types/los.types";

describe("project revenue and expenditure contract", () => {
  it("requires both amounts and accepts a loss without inventing net income", () => {
    const draft = { ...emptyProjectDraft(), expectedMonthlyRevenue: "100.00", expectedMonthlyExpenditure: "150.25" };
    assert.equal(projectDetailsValid(draft), true);
    assert.deepEqual(projectIncomePayload(draft), { expected_monthly_revenue: 100, expected_monthly_expenditure: 150.25 });
    assert.equal(projectDetailsValid({ ...draft, expectedMonthlyExpenditure: "" }), false);
    assert.equal(projectDetailsValid({ ...draft, expectedMonthlyRevenue: "100.001" }), false);
    assert.equal(projectDetailsValid({ ...draft, expectedMonthlyRevenue: "10000000000" }), false);
  });

  it("clears both previously saved amounts and retains legacy net when no pair exists", () => {
    const saved = { expected_monthly_revenue: 100, expected_monthly_expenditure: 25 } as LoanApplicationProject;
    assert.deepEqual(projectIncomePayload(emptyProjectDraft(), saved), { expected_monthly_revenue: null, expected_monthly_expenditure: null });
    assert.deepEqual(projectIncomePayload({ ...emptyProjectDraft(), expectedMonthlyNetIncome: "75" }), { expected_monthly_net_income: 75 });
  });

  it("validates the documented nested request and decimal-string example", () => {
    assert.equal(individualProjectSchema.safeParse({ project_name: "Dairy", expected_monthly_revenue: "12000.00", expected_monthly_expenditure: "5000.00" }).success, true);
    assert.equal(individualProjectSchema.safeParse({ project_name: "Dairy", expected_monthly_revenue: 100 }).success, false);
    assert.equal(individualProjectSchema.safeParse({ project_name: "Dairy", expected_monthly_revenue: 100, expected_monthly_expenditure: -1 }).success, false);
  });
});
