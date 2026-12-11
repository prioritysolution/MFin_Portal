import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  clearDedupe,
  dedupeRequest,
  primeDedupeCache,
} from "@/lib/client/request-dedupe";
import {
  bffGet,
  bffMutate,
  buildBffSearchParams,
  isBffAbortError,
  isBffClientError,
  parsePaginationMeta,
} from "@/lib/client/bff-client";
import { MASTER_CACHE_PREFIX, MASTER_CACHE_TTL } from "@/lib/client/cache-policy";
import {
  clearStoredAuthUser,
  storeAuthUser,
} from "@/features/auth/utils/auth-user-storage";
import { defaultIsExactLookupQuery } from "@/components/shared/search/types";
import {
  findExactSavingsAccountResult,
  matchesSavingsAccountDirectly,
} from "@/features/lookups/adapters/account-lookup.adapter";
import {
  resolveDepositCustomerExact,
  resolveOpeningCustomerExact,
} from "@/features/lookups/adapters/customer-lookup.adapter";
import type { AuthUser } from "@/features/auth/types/auth";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    userId: 10,
    orgId: 1,
    branchId: 2,
    userName: "asha",
    shortName: "Asha",
    staffId: 10,
    fullName: "Asha Roy",
    employeeCode: "EMP10",
    employeeRefCode: null,
    designationId: 1,
    designationName: "Officer",
    mobile: "9000000000",
    email: "asha@example.org",
    joinDate: null,
    isFieldStaff: true,
    userCode: "U10",
    userMob: "9000000000",
    userPhone: null,
    userEmail: "asha@example.org",
    isActive: true,
    loginStatus: "active",
    orgDisplayName: "MFIN",
    legalName: "MFIN",
    orgSchema: "mfin",
    branchCode: "BR02",
    branchName: "Branch 2",
    isHead: false,
    roleId: 3,
    roleName: "Officer",
    isAdmin: false,
    roles: [{ roleId: 3, roleName: "Officer", isAdmin: false }],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const originalWindow = globalThis.window;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  const storage = createMemoryStorage();
  const win = {
    localStorage: storage,
    location: { origin: "https://portal.test" },
  } as unknown as Window & typeof globalThis;
  globalThis.window = win;
  storeAuthUser(makeAuthUser());
  clearDedupe();
});

afterEach(() => {
  clearDedupe();
  globalThis.window = originalWindow;
  globalThis.fetch = originalFetch;
});

describe("dedupeRequest & cache-policy", () => {
  it("shares identical concurrent GET requests and returns isolated clones", async () => {
    let calls = 0;
    const d = deferred<{ list: number[] }>();
    const p1 = dedupeRequest(
      "master:branch:page=1",
      () => {
        calls += 1;
        return d.promise;
      },
      { ttlMs: MASTER_CACHE_TTL.branch, scope: "master", clone: true },
    );
    const p2 = dedupeRequest(
      "master:branch:page=1",
      () => {
        calls += 1;
        return d.promise;
      },
      { ttlMs: MASTER_CACHE_TTL.branch, scope: "master", clone: true },
    );

    await Promise.resolve();
    assert.equal(calls, 1);
    d.resolve({ list: [1, 2] });
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.deepEqual(r1, { list: [1, 2] });
    assert.deepEqual(r2, { list: [1, 2] });

    // Caller mutation must not corrupt cached entry.
    r1.list.push(99);
    const r3 = await dedupeRequest(
      "master:branch:page=1",
      async () => {
        calls += 1;
        return { list: [3] };
      },
      { ttlMs: MASTER_CACHE_TTL.branch, scope: "master", clone: true },
    );
    assert.equal(calls, 1);
    assert.deepEqual(r3, { list: [1, 2] });
  });

  it("cancels only the aborted subscriber without aborting remaining active subscribers", async () => {
    let upstreamAborted = false;
    const d = deferred<string>();
    const c1 = new AbortController();
    const c2 = new AbortController();

    const p1 = dedupeRequest(
      "members:list:kw=abc",
      (signal) => {
        signal.addEventListener("abort", () => {
          upstreamAborted = true;
        });
        return d.promise;
      },
      { signal: c1.signal, ttlMs: 0, scope: "auth" },
    );

    const p2 = dedupeRequest(
      "members:list:kw=abc",
      () => {
        throw new Error("Should reuse in-flight operation");
      },
      { signal: c2.signal, ttlMs: 0, scope: "auth" },
    );

    c1.abort();
    await assert.rejects(p1, (err: unknown) => isBffAbortError(err));
    assert.equal(upstreamAborted, false);

    d.resolve("ok-value");
    assert.equal(await p2, "ok-value");
  });

  it("aborts the upstream request when every active subscriber cancels and supports clean retry", async () => {
    let calls = 0;
    let upstreamAborted = false;
    const c1 = new AbortController();
    const c2 = new AbortController();

    const p1 = dedupeRequest(
      "members:list:kw=xyz",
      (signal) => {
        calls += 1;
        return new Promise<string>((_res, reject) => {
          signal.addEventListener("abort", () => {
            upstreamAborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      },
      { signal: c1.signal, ttlMs: 10_000, scope: "auth" },
    );

    const p2 = dedupeRequest(
      "members:list:kw=xyz",
      () => Promise.resolve("unexpected"),
      { signal: c2.signal, ttlMs: 10_000, scope: "auth" },
    );

    c1.abort();
    await assert.rejects(p1, (err: unknown) => isBffAbortError(err));
    assert.equal(upstreamAborted, false);

    c2.abort();
    await assert.rejects(p2, (err: unknown) => isBffAbortError(err));
    assert.equal(upstreamAborted, true);

    const retried = await dedupeRequest(
      "members:list:kw=xyz",
      async () => {
        calls += 1;
        return "fresh-after-abort";
      },
      { ttlMs: 10_000, scope: "auth" },
    );
    assert.equal(calls, 2);
    assert.equal(retried, "fresh-after-abort");
  });

  it("never caches failed requests and allows retry", async () => {
    let calls = 0;
    await assert.rejects(
      dedupeRequest(
        "master:center:page=1",
        async () => {
          calls += 1;
          throw new Error("Server error");
        },
        { ttlMs: 60_000, scope: "master" },
      ),
      /Server error/,
    );

    const recovered = await dedupeRequest(
      "master:center:page=1",
      async () => {
        calls += 1;
        return { items: ["C1"] };
      },
      { ttlMs: 60_000, scope: "master" },
    );
    assert.equal(calls, 2);
    assert.deepEqual(recovered, { items: ["C1"] });
  });

  it("re-fetches after TTL expires", async () => {
    const realNow = Date.now;
    let now = 1_000_000;
    Date.now = () => now;
    let calls = 0;
    try {
      const a = await dedupeRequest(
        "master:staff:ttl",
        async () => ++calls,
        { ttlMs: 5_000, scope: "master" },
      );
      assert.equal(a, 1);

      now += 4_999;
      const b = await dedupeRequest(
        "master:staff:ttl",
        async () => ++calls,
        { ttlMs: 5_000, scope: "master" },
      );
      assert.equal(b, 1);

      now += 2;
      const c = await dedupeRequest(
        "master:staff:ttl",
        async () => ++calls,
        { ttlMs: 5_000, scope: "master" },
      );
      assert.equal(c, 2);
    } finally {
      Date.now = realNow;
    }
  });

  it("isolates cache across tenant/user/branch/role changes and clears on logout", async () => {
    let calls = 0;
    const first = await dedupeRequest(
      "master:branch:scope-check",
      async () => ++calls,
      { ttlMs: 60_000, scope: "master" },
    );
    assert.equal(first, 1);

    // Switching branch invalidates prior scope cache automatically
    storeAuthUser(makeAuthUser({ branchId: 9 }));
    const secondBranch = await dedupeRequest(
      "master:branch:scope-check",
      async () => ++calls,
      { ttlMs: 60_000, scope: "master" },
    );
    assert.equal(secondBranch, 2);

    // Switching org / role / user isolates cleanly
    storeAuthUser(
      makeAuthUser({
        orgId: 2,
        userId: 77,
        branchId: 9,
        roles: [{ roleId: 1, roleName: "Admin", isAdmin: true }],
      }),
    );
    const secondTenant = await dedupeRequest(
      "master:branch:scope-check",
      async () => ++calls,
      { ttlMs: 60_000, scope: "master" },
    );
    assert.equal(secondTenant, 3);

    // Logging out drops cached entries
    clearStoredAuthUser();
    storeAuthUser(
      makeAuthUser({
        orgId: 2,
        userId: 77,
        branchId: 9,
        roles: [{ roleId: 1, roleName: "Admin", isAdmin: true }],
      }),
    );
    const afterLogout = await dedupeRequest(
      "master:branch:scope-check",
      async () => ++calls,
      { ttlMs: 60_000, scope: "master" },
    );
    assert.equal(afterLogout, 4);
  });

  it("prevents stale in-flight response from polluting cache after invalidation", async () => {
    const stale = deferred<string>();
    const inflight = dedupeRequest("master:fin-year:active", () => stale.promise, {
      ttlMs: 60_000,
      scope: "master",
    });

    // Simulate mutation invalidation while old GET is still in flight.
    clearDedupe(MASTER_CACHE_PREFIX.finYear);
    stale.resolve("stale-year");
    assert.equal(await inflight, "stale-year");

    // Next read must fetch fresh data rather than serving "stale-year".
    const fresh = await dedupeRequest(
      "master:fin-year:active",
      async () => "fresh-year",
      { ttlMs: 60_000, scope: "master" },
    );
    assert.equal(fresh, "fresh-year");
  });

  it("supports primeDedupeCache and prefix wildcard invalidation", async () => {
    primeDedupeCache("master:appl-options:opt_grp_id=52", [{ optCode: 1 }], "master");
    let calls = 0;
    const hit = await dedupeRequest(
      "master:appl-options:opt_grp_id=52",
      async () => {
        calls += 1;
        return [];
      },
      { ttlMs: MASTER_CACHE_TTL.applOptions, scope: "master" },
    );
    assert.equal(calls, 0);
    assert.deepEqual(hit, [{ optCode: 1 }]);

    clearDedupe(MASTER_CACHE_PREFIX.applOptions);
    await dedupeRequest(
      "master:appl-options:opt_grp_id=52",
      async () => {
        calls += 1;
        return [{ optCode: 2 }];
      },
      { ttlMs: MASTER_CACHE_TTL.applOptions, scope: "master" },
    );
    assert.equal(calls, 1);
  });
});

describe("bffGet, bffMutate & pagination helpers", () => {
  it("normalizes query parameters and pagination metadata", () => {
    const params = buildBffSearchParams({
      page: 2,
      per_page: 20,
      keyword: "asha",
      empty: "",
      ignored: undefined,
      active: true,
    });
    assert.equal(params.toString(), "page=2&per_page=20&keyword=asha&active=true");

    const snake = parsePaginationMeta(
      { total: 45, page: 2, per_page: 20, last_page: 3, has_more: true },
      { total: 20, page: 2, perPage: 20 },
    );
    assert.deepEqual(snake, {
      total: 45,
      page: 2,
      perPage: 20,
      lastPage: 3,
      hasMore: true,
    });

    const camel = parsePaginationMeta(
      { total: 10, currentPage: 1, perPage: 25 },
      { total: 10, page: 1, perPage: 25 },
    );
    assert.equal(camel.lastPage, 1);
    assert.equal(camel.hasMore, false);
  });

  it("deduplicates bffGet and invalidates cache keys via bffMutate", async () => {
    const calls: string[] = [];
    let version = 1;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (init?.method === "POST") {
        version += 1;
        return jsonResponse({ success: true, data: { saved: true } });
      }
      return jsonResponse({ success: true, data: { version } });
    }) as typeof fetch;

    const r1 = await bffGet<{ version: number }>("/api/master/branch?page=1", {
      dedupeKey: "master:branch:page=1",
      ttlMs: MASTER_CACHE_TTL.branch,
      scope: "master",
    });
    const r2 = await bffGet<{ version: number }>("/api/master/branch?page=1", {
      dedupeKey: "master:branch:page=1",
      ttlMs: MASTER_CACHE_TTL.branch,
      scope: "master",
    });
    assert.equal(r1.version, 1);
    assert.equal(r2.version, 1);
    assert.equal(calls.length, 1);

    await bffMutate(
      "/api/master/branch",
      { action: "create", name: "HQ" },
      { invalidateKeys: [MASTER_CACHE_PREFIX.branch] },
    );

    const r3 = await bffGet<{ version: number }>("/api/master/branch?page=1", {
      dedupeKey: "master:branch:page=1",
      ttlMs: MASTER_CACHE_TTL.branch,
      scope: "master",
    });
    assert.equal(r3.version, 2);
    assert.equal(calls.length, 3);
  });

  it("normalizes error envelopes to BffClientError", async () => {
    globalThis.fetch = (async () =>
      jsonResponse({ success: false, message: "Validation failed", errors: { name: ["Required"] } }, 422)) as typeof fetch;

    await assert.rejects(
      bffGet("/api/master/branch"),
      (err: unknown) =>
        isBffClientError(err) &&
        err.status === 422 &&
        err.code === "VALIDATION" &&
        err.message === "Validation failed",
    );
  });
});

describe("Alphanumeric, leading-zero & bounded exact lookups", () => {
  it("recognizes alphanumeric and leading-zero codes without treating plain letters as exact IDs", () => {
    assert.equal(defaultIsExactLookupQuery("0042"), true);
    assert.equal(defaultIsExactLookupQuery("MEM-001"), true);
    assert.equal(defaultIsExactLookupQuery("M/24/009"), true);
    assert.equal(defaultIsExactLookupQuery("#123"), true);
    assert.equal(defaultIsExactLookupQuery("5"), true);
    assert.equal(defaultIsExactLookupQuery("A"), false);
    assert.equal(defaultIsExactLookupQuery("asha"), false);
  });

  it("preserves leading-zero deposit customer lookups without numeric customer_id coercion", async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      return jsonResponse({
        success: true,
        data: [
          {
            id: 99,
            name: "Zero Prefixed Member",
            refCode: "0042",
            mobile: null,
            branchName: "Main",
          },
        ],
      });
    }) as typeof fetch;

    const controller = new AbortController();
    const outcome = await resolveDepositCustomerExact(
      "0042",
      "member",
      1,
      new Set(),
      undefined,
      controller.signal,
    );
    assert.equal(outcome.status, "matched");
    if (outcome.status === "matched") {
      assert.equal(outcome.item.id, 99);
      assert.equal(outcome.item.code, "0042");
    }
    assert.equal(requestedUrls.length, 1);
    assert.equal(requestedUrls[0]!.includes("customer_id="), false);
  });

  it("distinguishes incomplete bounded search from notFound in resolveOpeningCustomerExact", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(
        typeof input === "string" ? input : input.toString(),
        "https://portal.test",
      );
      const page = Number(url.searchParams.get("page") ?? "1");
      return jsonResponse({
        success: true,
        data: {
          data: [
            {
              cust_type_cd: 1,
              customer_id: page,
              customer_name: `Other ${page}`,
              ref_code: `OTHER-${page}`,
            },
          ],
          meta: { total: 120, page, per_page: 20, last_page: 6 },
        },
      });
    }) as typeof fetch;

    const controller = new AbortController();
    const incompleteOutcome = await resolveOpeningCustomerExact(
      "MEM-0099",
      1,
      1,
      controller.signal,
    );
    assert.equal(incompleteOutcome.status, "incomplete");

    // Now test exhausted 1-page result -> confirmed notFound
    globalThis.fetch = (async () =>
      jsonResponse({
        success: true,
        data: {
          data: [],
          meta: { total: 0, page: 1, per_page: 20, last_page: 1 },
        },
      })) as typeof fetch;
    const missingOutcome = await resolveOpeningCustomerExact(
      "MEM-NONE",
      1,
      1,
      controller.signal,
    );
    assert.equal(missingOutcome.status, "notFound");
  });

  it("distinguishes incomplete bounded search from notFound in findExactSavingsAccountResult", async () => {
    assert.equal(
      matchesSavingsAccountDirectly(
        {
          accountId: 1,
          fullAccountNo: "00102003",
          applNo: "APP-001",
        } as never,
        "00102003",
      ),
      true,
    );

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(
        typeof input === "string" ? input : input.toString(),
        "https://portal.test",
      );
      const page = Number(url.searchParams.get("page") ?? "1");
      return jsonResponse({
        success: true,
        data: {
          items: [
            {
              custId: page,
              custName: `Cust ${page}`,
              accounts: [
                {
                  accountId: page,
                  fullAccountNo: `999-${page}`,
                  applNo: `A-${page}`,
                },
              ],
            },
          ],
          meta: { total: 200, page, perPage: 20, lastPage: 10 },
        },
      });
    }) as typeof fetch;

    const controller = new AbortController();
    const bounded = await findExactSavingsAccountResult("SB-0042", controller.signal);
    assert.equal(bounded.matches.length, 0);
    assert.equal(bounded.incomplete, true);
  });
});
