/** Pure parsing of operator-supplied capability configuration. Never pass browser input here. */
export const API_CAPABILITIES = ["exact_member_lookup", "exact_group_lookup", "exact_account_lookup", "kyc_counts", "customer_pagination_metadata", "gl_workspace_mode", "ledger_category_id_filter", "master_summary_mode", "savings_transaction_writes", "td_settlement_writes"] as const;
export type ApiCapability = (typeof API_CAPABILITIES)[number];

export function isConfiguredCapabilityEnabled(config: string | undefined, backendUrl: string, orgId: number, capability: ApiCapability): boolean {
  if (!config || !Number.isSafeInteger(orgId) || orgId <= 0) return false;
  try {
    const entries: unknown = JSON.parse(config);
    if (!Array.isArray(entries)) return false;
    return entries.some((entry: unknown) => {
      if (!entry || typeof entry !== "object") return false;
      const rule = entry as Record<string, unknown>;
      return rule.backendUrl === backendUrl && rule.orgId === orgId && Array.isArray(rule.capabilities) && rule.capabilities.includes(capability);
    });
  } catch {
    return false;
  }
}
