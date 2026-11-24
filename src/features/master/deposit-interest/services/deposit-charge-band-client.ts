import { endpoints } from "@/lib/api/endpoints";
import type { BandListQuery, BandRow, BandWrite } from "../schemas/deposit-charge-band.schema";

export type BandClientError = { status: number; message: string; errors: unknown };
export type BandListResult = {
  items: BandRow[];
  meta: { total: number; page: number; per_page: number; last_page: number; has_more?: boolean };
};

async function read<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    throw {
      status: response.status,
      message: payload.message || "Request failed",
      errors: payload.errors,
    } satisfies BandClientError;
  }
  return payload.data as T;
}

export async function listChargeBands(query: BandListQuery): Promise<BandListResult> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value != null) params.set(key, String(value));
  }
  return read<BandListResult>(
    await fetch(`${endpoints.bff.depositSlabCharges}?${params}`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }),
  );
}

/** Read every assignment page; a band can span multiple pages. */
export async function listAllChargeBands(query: Omit<BandListQuery, "page" | "per_page">): Promise<BandRow[]> {
  const rows: BandRow[] = [];
  let page = 1;
  let expectedTotal: number | null = null;
  while (true) {
    const result = await listChargeBands({ ...query, page, per_page: 200 });
    if (expectedTotal == null) expectedTotal = result.meta.total;
    if (expectedTotal === 0) break;
    if (result.meta.total !== expectedTotal) throw new Error("Charge bands changed while loading");
    rows.push(...result.items);
    if (
      result.meta.page !== page ||
      result.meta.per_page < 1 ||
      (result.items.length === 0 && page < result.meta.last_page)
    ) {
      throw new Error("Incomplete charge band pagination");
    }
    if (page >= result.meta.last_page) {
      if (rows.length !== expectedTotal) throw new Error("Incomplete charge band list");
      break;
    }
    page++;
  }
  return rows;
}

export async function writeChargeBand(input: BandWrite): Promise<void> {
  await read<unknown>(
    await fetch(endpoints.bff.depositSlabCharges, {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}
