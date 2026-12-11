import { endpoints } from "@/lib/api/endpoints";
import { clearDedupe, dedupeRequest } from "@/lib/client";

export type Row = Record<string, unknown>;

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init });
  const json = await response.json();
  if (!response.ok || !json.success) throw new Error(typeof json.message === "string" ? json.message : "Request failed");
  return json.data;
}

export async function listVirtualBank(
  kind: "banks" | "configs" | "mappings",
  signal?: AbortSignal,
): Promise<Row[]> {
  return dedupeRequest(
    `master:virtual-bank:${kind}`,
    async (upstreamSignal) => {
      const rows: Row[] = [];
      let page = 1;
      while (true) {
        if (upstreamSignal.aborted) break;
        const result = (await request(
          `${endpoints.bff.virtualBank}?kind=${kind}&page=${page}`,
          { signal: upstreamSignal },
        )) as { items: Row[]; hasMore: boolean };
        rows.push(...result.items);
        if (!result.hasMore) break;
        if (result.items.length === 0) throw new Error("Incomplete list");
        page++;
      }
      return rows;
    },
    {
      signal,
      ttlMs: kind === "banks" ? 300_000 : 0,
      scope: "master",
      clone: true,
    },
  );
}

export async function fetchConfigEditDetails(id: number): Promise<Row> {
  const data: unknown = await request(`${endpoints.bff.virtualBank}/edit-details?id=${encodeURIComponent(id)}`);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Unexpected configuration response");
  const row = data as Row;
  const textFields = ["config_name", "branch_code", "ifsc_code", "account_no", "cif_no", "tender_id", "maker_id", "checker_id", "client_id", "upi_id"];
  const otherFields = ["purpose_cd", "max_amount", "is_active", "has_qr_image", "has_hex_key", "has_hex_iv_key", "has_secret_id"];
  if (Number(row.id) !== id || !Number.isSafeInteger(Number(row.bank_id)) || Number(row.bank_id) < 1 || textFields.some((key) => !Object.hasOwn(row, key) || (row[key] !== null && typeof row[key] !== "string")) || otherFields.some((key) => !Object.hasOwn(row, key))) {
    throw new Error("Unexpected configuration response");
  }
  return row;
}

export type RevealedSecrets = { secret_id: string | null; hex_key: string | null; hex_iv_key: string | null };
export async function revealConfiguration(id: number, password: string, signal: AbortSignal) {
  const response = await fetch(`${endpoints.bff.virtualBank}/reveal`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, password }), signal });
  const json: unknown = await response.json();
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Unexpected response");
  const result = json as Record<string, unknown>;
  if (!response.ok) return { status: response.status, code: typeof result.code === "string" ? result.code : "", remaining: typeof result.attempts_remaining === "number" ? result.attempts_remaining : null };
  const data = result.data;
  if (result.success !== true || !data || typeof data !== "object" || Array.isArray(data) || ["secret_id", "hex_key", "hex_iv_key"].some((key) => !Object.hasOwn(data, key) || ((data as Row)[key] !== null && typeof (data as Row)[key] !== "string"))) throw new Error("Unexpected response");
  return { status: response.status, data: data as RevealedSecrets };
}

export async function saveMapping(data: { id?: number; virtual_id: number; org_branch_id: number; is_active: boolean }) {
  const result = await request(endpoints.bff.virtualBank, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  clearDedupe("master:virtual-bank:mappings*");
  return result;
}

export async function saveConfiguration(data: Record<string, unknown>, image: File | null) {
  const form = new FormData();
  form.set("payload", JSON.stringify(data));
  if (image) form.set("qr_image", image);
  const result = await request(`${endpoints.bff.virtualBank}?kind=config`, { method: "POST", body: form });
  clearDedupe("master:virtual-bank:configs*");
  return result;
}
