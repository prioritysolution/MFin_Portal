import { bffGet, bffMutate } from "@/lib/client";
import type { AgentCommission, AgentCommissionEdit, AgentCommissionList } from "./agent-commission.schema";
const path = "/api/master/agent-commission";
export function fetchAgentCommissions(page: number, perPage: number, signal: AbortSignal) {
  const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
  return bffGet<AgentCommissionList>(`${path}?${params}`, { signal, dedupeKey: `master:agent-commission:${params}`, scope: "master", ttlMs: 0 });
}
export async function fetchAgentCommission(id: number, signal: AbortSignal): Promise<AgentCommission | null> {
  const params = new URLSearchParams({ setup_id: String(id), page: "1", per_page: "1" });
  const data = await bffGet<AgentCommissionList>(`${path}?${params}`, { signal, dedupeKey: `master:agent-commission:${params}`, scope: "master", ttlMs: 0 });
  return data.items.find((item) => item.setup_id === id) ?? null;
}
export function updateAgentCommission(input: AgentCommissionEdit) {
  return bffMutate<AgentCommission>(path, input, { invalidateKeys: ["master:agent-commission:*"] });
}
