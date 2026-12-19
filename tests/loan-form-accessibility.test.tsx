import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { TextField, SelectField } from "../src/components/ui/Form";

function render(error?: string) {
  return renderToStaticMarkup(<NextIntlClientProvider locale="en" timeZone="UTC" messages={{ ui: { selectPlaceholder: "Select", selectSearch: "Search", selectEmpty: "Empty" } }}><><TextField label="Amount A" value="10" onChange={() => {}} error={error} hint="Amount help" /><TextField label="Amount B" value="20" onChange={() => {}} error="Member B error" /><SelectField label="Scheme" value="" onChange={() => {}} options={[]} error="Choose a scheme" /></></NextIntlClientProvider>);
}

describe("loan form field associations", () => {
  it("connects separate member errors, labels and help to unique controls", () => {
    const html = render("Member A error");
    const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map((match) => match[0]);
    assert.equal(inputs.length, 2);
    const idA = inputs[0].match(/\bid="([^"]+)"/)?.[1];
    const idB = inputs[1].match(/\bid="([^"]+)"/)?.[1];
    assert.ok(idA && idB && idA !== idB);
    assert.ok(html.includes(`for="${idA}"`));
    assert.ok(inputs[0].includes(`aria-describedby="${idA}-error ${idA}-hint"`));
    assert.ok(html.includes(`id="${idA}-error"`));
    assert.ok(html.includes(`id="${idB}-error"`));
    assert.ok(inputs.every((input) => input.includes('aria-invalid="true"')));
    assert.match(html, /aria-describedby="[^"]+-error"/);
  });
  it("removes error association when the error is cleared while retaining help", () => {
    const html = render();
    const first = html.match(/<input\b[^>]*>/)?.[0] ?? "";
    assert.doesNotMatch(first, /aria-invalid="true"/);
    assert.match(first, /aria-describedby="[^"]+-hint"/);
    assert.doesNotMatch(first, /-error/);
  });
});
