import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { saveGuarantor } from "../src/features/los/services/los-client";
import { emptyProjectDraft, projectDetailsValid, projectExtraFields } from "../src/features/los/applications/components/LoanProjectsSection";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("consent upload travels through the existing BFF as multipart", async () => {
  let body: FormData | null = null;
  globalThis.fetch = (async (_url, init) => {
    body = init?.body as FormData;
    return new Response(JSON.stringify({ success: true, data: { loan_guarantor_id: 4 } }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const file = new File(["test"], "consent.pdf", { type: "application/pdf" });
  await saveGuarantor({ application_id: 1, guarantor_id: 2, consent_date: "2026-12-19", consent_document: file });
  const form = body as unknown as FormData;
  assert.ok(form instanceof FormData);
  assert.equal(form.get("action"), "add");
  assert.equal(form.get("application_id"), "1");
  assert.equal(form.get("consent_date"), "19/12/2026");
  assert.equal((form.get("consent_document") as File).name, "consent.pdf");
});

test("project optional location and existing-project fields remain independent", () => {
  const draft = { ...emptyProjectDraft(), latitude: "-22.5", longitude: "88.3", projectStartDate: "2026-12-19", existingProject: "0" as const };
  assert.equal(projectDetailsValid(draft), true);
  assert.deepEqual(projectExtraFields(draft), { latitude: -22.5, longitude: 88.3, project_start_date: "2026-12-19", existing_project: false });
  assert.equal(projectDetailsValid({ ...draft, latitude: "-91" }), false);
  assert.equal(projectDetailsValid({ ...draft, longitude: "181" }), false);
});
