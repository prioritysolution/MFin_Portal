import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { LoanDepositLiens } from "../src/features/los/applications/components/LoanDepositLiens";
import type { LoanApplicationDetail } from "../src/features/los/types/los.types";

const messages = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));
const render = (applicationId: number | null, detail: LoanApplicationDetail | null) => renderToStaticMarkup(
  <NextIntlClientProvider locale="en" timeZone="Asia/Kolkata" messages={messages}><LoanDepositLiens applicationId={applicationId} detail={detail} /></NextIntlClientProvider>,
);

describe("loan deposit lien workspace", () => {
  it("requires a saved application before offering a financial action", () => {
    const html = render(null, null);
    assert.match(html, /Save the application before adding a deposit lien/);
    assert.doesNotMatch(html, /Mark deposit lien/);
  });
  it("does not claim an empty result or enable an action before the authenticated read", () => {
    const detail = { application_id: 42, cust_type_cd: 2, cust_id_primary: 7 } as LoanApplicationDetail;
    const html = render(42, detail);
    assert.match(html, /Loading liens and deposit accounts/);
    assert.doesNotMatch(html, /No deposit liens found/);
    assert.match(html, /disabled/);
  });
});

