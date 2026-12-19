import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { startQuoteRequest } from "../src/features/los/applications/utils/quote-request";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

describe("quotation request lifetime", () => {
  it("aborts changed inputs and ignores older success and error after a newer success", async () => {
    for (const oldFails of [false, true]) {
      const old = deferred<string>(); const next = deferred<string>();
      const events: string[] = []; let oldSignal: AbortSignal | undefined;
      const cancel = startQuoteRequest((signal) => { oldSignal = signal; return old.promise; }, (v) => events.push(v), () => events.push("old error"), 0);
      await tick(); cancel();
      startQuoteRequest(() => next.promise, (v) => events.push(v), () => events.push("new error"), 0);
      await tick(); next.resolve("new"); await tick();
      if (oldFails) old.reject(new Error("late")); else old.resolve("old");
      await tick();
      assert.equal(oldSignal?.aborted, true);
      assert.deepEqual(events, ["new"]);
    }
  });
  it("isolates members and discards a removed member's pending result", async () => {
    const a = deferred<string>(); const b = deferred<string>(); const events: string[] = [];
    const removeA = startQuoteRequest(() => a.promise, (v) => events.push(v), () => events.push("error A"), 0);
    startQuoteRequest(() => b.promise, (v) => events.push(v), () => events.push("error B"), 0);
    await tick(); removeA(); b.resolve("member B"); a.resolve("member A"); await tick();
    assert.deepEqual(events, ["member B"]);
  });
  it("allows retry after a failure", async () => {
    const events: string[] = [];
    startQuoteRequest(() => Promise.reject(new Error("network")), () => events.push("unexpected"), () => events.push("failed"), 0);
    await tick();
    startQuoteRequest(() => Promise.resolve("recovered"), (v) => events.push(v), () => events.push("unexpected error"), 0);
    await tick(); assert.deepEqual(events, ["failed", "recovered"]);
  });
});
