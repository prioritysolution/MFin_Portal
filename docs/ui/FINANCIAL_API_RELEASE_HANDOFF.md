# Financial API handoff

## Basundhara decision, 14 December 2026

The supplied backend release decision is **HOLD pending hosted verification** for savings and term-deposit settlement. The portal checks financial capabilities using the authenticated Laravel endpoint for the current organization on each request. Deploy the updated backend and portal together and verify the hosted release.

The backend reports that the earlier voucher rollback failures were fixed in its Laravel checkout and passed authenticated checks against disposable MariaDB with synthetic users. In the fixed contract, an automatic voucher failure returns HTTP `422` and rolls back the posting. Failed individual approvals leave the transaction pending and preserve any existing withdrawal hold. A failed group submission or batch decision rolls back all items. Successful posted transactions have a voucher ID and number. Pending transactions have no voucher. Historical voucher backfill still returns row-level `voucher_note` values where repair fails.

Confirm that the hosted Laravel deployment contains the verified fix. In an authenticated session, check that `/api/auth/me` returns `data.user.orgId` as the number `1` and that savings history and balance render with writes disabled. In staging with the same build, verify cash and bank deposits, the UTR and posted voucher, a single batch decision, and denial of an out-of-branch action.

The backend must deploy `USP_ORG_FINANCIAL_CAPABILITIES` in core with access to tenant routine metadata. Confirm `GET /api/auth/financial-capabilities` reports the matching numeric organization ID and literal true for each verified feature. Remove savings and settlement entries from the portal environment after deploying this integration, retaining unrelated capability entries.

## Earlier handoff

The December 2026 handoff confirms read-only database checks for settlement account and request lists and for savings transaction lists and non-recalculating balances. It does not confirm the authenticated portal/BFF flow. It states that settlement save, approve, post, renewal and revised rounding are not ready for release, and that savings writes and approvals need numeric-mode alignment.

With the settlement capability disabled, calculation and writes are unavailable; with the savings capability disabled, individual and group transaction writes, decisions and voucher backfill are unavailable. The same checks apply in the BFF services and finance approval paths. The updated Basundhara contract supports eligible term-deposit renewal submissions and approval with the matching Laravel and routine release. The hosted controller and authenticated portal flow still require verification. Opening account creation and account approval have separate backend paths.

Savings transaction reads retain the numeric group-41 mode, the optional opening-payment mode and the legacy text mode; a missing mode is not reported as cash. Settlement reads leave unrecognized historical reasons blank and do not manufacture a complete quote from incomplete stored amounts. Global Settings list reads use in-flight deduplication without a result TTL so newly added rows can appear on the next request. Only documented IDs are editable; the languages endpoint supplies the language choices.

No live financial transaction, backend deployment, browser check, test, lint, build or typecheck was run for this integration. The handoff still requires authenticated read verification, database migration/routine review and isolated end-to-end financial testing before enabling the capabilities.
