export type QuoteField = "schemeId" | "primaryMember" | "purposeId" | "applicationDate" | "requestedAmount" | "tenure" | "repayDuration";
export type QuoteErrors = { fields: Partial<Record<QuoteField, string>>; general: string[] };

export function currentQuoteState<T extends { key: string; attempt: number }>(state: T | null, key: string, attempt: number): T | null {
  return key && state?.key === key && state.attempt === attempt ? state : null;
}

const fields: Record<string, QuoteField> = {
  scheme_id: "schemeId", member_id: "primaryMember", purpose_id: "purposeId",
  application_date: "applicationDate", appl_amount: "requestedAmount",
  appl_tenure: "tenure", repay_duration_cd: "repayDuration",
};

export function mapQuoteErrors(value: unknown): QuoteErrors {
  const result: QuoteErrors = { fields: {}, general: [] };
  if (!value || typeof value !== "object") return result;
  const error = value as { status?: unknown; details?: unknown };
  if (error.status !== 422 || !error.details || typeof error.details !== "object") return result;
  const details = error.details as { fieldErrors?: unknown; formErrors?: unknown } & Record<string, unknown>;
  if (Array.isArray(details.formErrors)) result.general.push(...details.formErrors.filter((item): item is string => typeof item === "string"));
  const source = details.fieldErrors ?? details;
  if (typeof source !== "object" || source === null || Array.isArray(source)) return result;
  for (const [key, raw] of Object.entries(source)) {
    if (!Array.isArray(raw)) continue;
    const messages = raw.filter((item): item is string => typeof item === "string" && item.length > 0);
    if (!messages.length) continue;
    const field = fields[key];
    if (field) result.fields[field] = messages.join(" ");
    else result.general.push(...messages);
  }
  return result;
}
