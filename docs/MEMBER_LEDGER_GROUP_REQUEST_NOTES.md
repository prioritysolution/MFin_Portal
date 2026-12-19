# Member ledger group account requests

> Update: the supplied MemberLedger contract now documents `GET /api/MemberLedgerGroupAccounts`. The portal uses this endpoint for a selected group's overview, replacing the per-member account loop. The requirements below record the original request; authenticated behavior against the deployed backend still requires verification.

## Problem

When an operator selects a group, the member ledger currently requests the group's membership, its group-owned accounts, and then the accounts of each member separately. A group with 13 members can therefore produce 13 individual account requests in addition to the other calls. These requests are for different members, not identical retries.

The documented `DepositAccountList` filters support one `member_id` or a `group_id`. The documentation does not establish that a `group_id` query returns the union of group-owned accounts and every current member's individual primary or joint accounts. The existing member-ledger API also requires one member ID. The portal must not assume either API supplies that union.

The current frontend bounds the group overview to the first 25 members and requests the first 50 accounts for each member and the group. The overview may therefore be incomplete for larger groups or accounts beyond those pages.

## Requested backend change

Provide **one authenticated, read-only, server-paginated group account query**. This can be a new endpoint or an explicitly documented, backwards-compatible option on an existing endpoint. The API should return the group overview with one request per requested page, without the frontend calling the account list once per member. The endpoint name and exact request/response fields should be chosen and documented by the backend team; none is currently implemented or assumed by the portal.

### Account scope

- Include accounts owned by the selected group, and individual accounts where a current eligible group member is a primary or joint holder. Support savings and term deposits as separate sections.
- Define current membership precisely, including active status, join/exit dates, and how accounts belonging to former members are handled.
- Return a joint account only once even when several current group members hold it. Include enough holder information to identify all relevant members and their primary/joint roles. Distinguish group-owned accounts from individual accounts; do not represent a group ID as a member ID.
- Include closed accounts according to an explicit filter; return status and closure information. Define how inactive members, inactive accounts and cross-branch accounts are handled.

### Request and response contract

- Support group and applicable branch scope, deposit section, account status, scheme, account/member search, page and page size. Document allowed values, defaults, maximum page size and validation.
- Return a stable order with a unique tie-breaker. Apply deduplication and filters **before** pagination. Return total matching accounts, current page, page size, last page and whether another page exists. Counts must represent the full result, not only the current page or a capped membership list.
- Return separate savings and term-deposit counts, with clear rules for which filters affect each count. Keep these consistent with the account list.
- Return account ID and number, deposit type, group and branch identity, scheme, product, holder name and identities/roles, status, closure and opening dates, and the authoritative current balance. Include term-deposit installment and maturity fields where applicable. Specify which fields can be null and how decimal values are represented.
- Clarify whether the totals and returned balance are read in one consistent snapshot, and how changes between page requests affect pagination. Do not require the portal to calculate balances or totals from a partial page. Do not cache live account balances in the frontend.
- Provide sample success responses for savings, term deposits, group-owned and joint accounts, an empty group, and multiple pages. Provide the exact error envelopes and status codes.

### Authorization and compatibility

- Use the existing authenticated Laravel session and appropriate member-ledger read permission. Enforce tenant and branch scope on the server for the group, membership and every returned account; reject unauthorized access. Head-office access must follow existing rules.
- Keep existing `DepositAccountList`, `MemberLedger` and transaction API behavior compatible with their current consumers. If extending `DepositAccountList`, define an explicit option for the new union instead of silently changing the meaning of existing filters.
- The new listing is read-only. It must not create transactions, change account balances or require a database schema change to the portal.
- Continue to use the existing member-ledger transaction endpoints for an individual member's accounts. Document the correct existing endpoint for group-owned account transactions; the member-ledger contract excludes group accounts.

## Backend verification requested

1. Test a group with no accounts, group-owned accounts, individual accounts, joint accounts shared by multiple members, former/inactive members and closed accounts.
2. Test more than 25 members and more than 50 accounts per relevant holder, including multiple pages, filters and equal sort values. Confirm no account is missing or duplicated and counts agree with the complete filtered result.
3. Test branch users, head-office users, unauthorized branches, other tenants and missing permissions; provide the resulting status codes and sanitized envelopes.
4. Verify savings and term-deposit balances, holder identities and transaction navigation against authoritative records. Test concurrent account changes and document snapshot/pagination behavior.
5. Supply the deployed API documentation, exact request/response examples, permission names and evidence of authenticated portal/BFF verification. The frontend can then replace the per-member loop once the contract is available.
