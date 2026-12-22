import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { LoanApplicationHeader } from "../src/features/los/applications/components/LoanApplicationHeader";

for (const locale of ["en", "bn", "hi", "or"]) {
  test(`loan header exposes selected mode and recovery in ${locale}`, () => {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
    const markup = renderToStaticMarkup(<NextIntlClientProvider locale={locale} messages={messages}>
      <LoanApplicationHeader mode="create" appMode="group" onChangeAppMode={() => {}} applicationNo={null} applStatusCd={null} applStatusLabel={null} hasUnsavedChanges={false} saving={false} onBack={() => {}} onRecoverBatch={() => {}} />
    </NextIntlClientProvider>);
    assert.match(markup, /aria-pressed="true"/);
    assert.match(markup, /aria-pressed="false"/);
    assert.ok(markup.includes(messages.los.applications.workspace.memberBatch.recoverTitle));
    assert.ok(markup.includes(messages.los.applications.workspace.modes.group.title));
  });
}
