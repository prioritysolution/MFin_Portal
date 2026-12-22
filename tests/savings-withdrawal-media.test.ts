import assert from "node:assert/strict";
import { test } from "node:test";
import { savingsCustomerDtoSchema } from "../src/features/deposits/savings-transaction/schemas/savings-transaction.schema";
import { mapSavingsCustomerDto } from "../src/features/deposits/savings-transaction/mappers/savings-transaction.mapper";
import { withdrawalMediaSource } from "../src/features/deposits/savings-transaction/utils/withdrawal-media";

test("customer account mapping preserves withdrawal media and opening date", () => {
  const photo = "/api/MemberMediaGet?member_id=42&kind=photo&account_id=17";
  const signature = "/api/MemberMediaGet?member_id=42&kind=signature&account_id=17";
  const customer = savingsCustomerDtoSchema.parse({ cust_id: 42, accounts: [{ account_id: 17, deposit_type_cd: 1, photo_url: photo, signature_url: signature, start_date: "12/10/2021" }] });
  const account = mapSavingsCustomerDto(customer).accounts[0]!;
  assert.equal(account.photoUrl, photo);
  assert.equal(account.signatureUrl, signature);
  assert.equal(account.startDate, "2021-10-12");
});

test("protected withdrawal media retains account scope and rejects mismatches", () => {
  const photo = "/api/MemberMediaGet?member_id=42&kind=photo&account_id=17";
  assert.equal(withdrawalMediaSource(photo, 17, "photo"), "/api/onboarding/member-registration/media?member_id=42&kind=photo&account_id=17");
  assert.equal(withdrawalMediaSource(photo, 18, "photo"), null);
  assert.equal(withdrawalMediaSource(photo, 17, "signature"), null);
  assert.equal(withdrawalMediaSource("javascript:alert(1)", 17, "photo"), null);
});
