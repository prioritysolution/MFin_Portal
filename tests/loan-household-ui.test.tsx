import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { LoanHouseholdFields } from "../src/features/los/applications/components/LoanHouseholdFields";
import { emptyHouseholdFields } from "../src/features/los/applications/utils/loan-household";

test("household UI exposes only the documented totals and explicitly warns before removal", () => {
 const messages = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));
 const render = (enabled: boolean, hasSaved = false) => renderToStaticMarkup(<NextIntlClientProvider locale="en" timeZone="Asia/Kolkata" messages={messages}><LoanHouseholdFields fields={emptyHouseholdFields()} enabled={enabled} hasSaved={hasSaved} onEnabledChange={() => {}} onChange={() => {}} /></NextIntlClientProvider>);
 const html = render(true);
 for (const label of ["Family members", "Earning members", "Monthly income", "Agricultural income", "Business income", "Other income", "Monthly expenses", "Existing loan EMI", "Proposed monthly EMI"]) assert.ok(html.includes(label), label);
 assert.doesNotMatch(html, /Food Expense|Dependents|Spouse Income/i);
 assert.match(render(false, true), /remove the saved household assessment/);
});
