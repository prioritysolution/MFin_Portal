import { loanHouseholdSchema, type LoanHouseholdInput, type LoanHouseholdRecord } from "../../schemas/loan-household.schema";

export const householdKeys = ["family_member", "earning_member", "monthly_income", "agri_income", "business_income", "other_income", "monthly_expenses", "existing_loan_emi", "proposed_loan_emi"] as const;
export type HouseholdFields = Record<(typeof householdKeys)[number], string>;
export function emptyHouseholdFields(): HouseholdFields { return Object.fromEntries(householdKeys.map((key) => [key, ""])) as HouseholdFields; }
export function householdFieldsFromRecord(record: LoanHouseholdRecord | null | undefined): HouseholdFields {
  return Object.fromEntries(householdKeys.map((key) => [key, record?.[key] == null ? "" : String(record[key])])) as HouseholdFields;
}
export function parseHouseholdFields(fields: HouseholdFields): LoanHouseholdInput {
  const result: Record<string, number> = {};
  for (const key of householdKeys) {
    const raw = (fields[key] ?? "").trim();
    if (!raw) continue;
    if (!(key === "family_member" || key === "earning_member" ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/).test(raw)) throw new Error("Invalid household value");
    result[key] = Number(raw);
  }
  return loanHouseholdSchema.parse(result);
}
export function householdEditChanges(fields: HouseholdFields, original: HouseholdFields): LoanHouseholdInput | undefined {
  const current = parseHouseholdFields(fields);
  const changes: Record<string, number | null> = {};
  for (const key of householdKeys) {
    if ((fields[key] ?? "").trim() !== (original[key] ?? "").trim()) changes[key] = current[key] ?? null;
  }
  if (!Object.keys(changes).length) return undefined;
  // The API rejects an object containing only nulls; include a current value as an anchor.
  if (!Object.values(changes).some((v) => v != null)) {
    const key = householdKeys.find((item) => current[item] != null);
    if (key) changes[key] = current[key]!;
  }
  return loanHouseholdSchema.parse(changes);
}

export function householdReadbackMatches(applicationId: number, expected: LoanHouseholdInput | null, actual: LoanHouseholdRecord | null | undefined): boolean {
  if (expected === null) return actual === null;
  if (!actual || actual.loan_application_id !== applicationId) return false;
  return householdKeys.every((key) => !(key in expected) || (key in actual && (expected[key] ?? null) === (actual[key] ?? null)));
}
