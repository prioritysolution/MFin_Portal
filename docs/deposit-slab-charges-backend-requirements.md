# Deposit slab charges: backend changes required

## Current behavior and requested change

The current `DepositSchemeChargesList`, `DepositSchemeChargesAdd`, `DepositSchemeChargesEdit` and `DepositSchemeChargesStatus` contracts identify charge assignments by scheme. The client now wants deposit charges assigned to a specific deposit interest slab instead. The frontend can list the existing `DepositSchemeSlabList` data and active deposit charge catalog, but it cannot save or read slab assignments until the backend supplies a slab-specific contract. No slab assignments have been created or inferred from scheme assignments.

Current documented consumers include savings charge calculation/posting in `docs/savings-charges-api.md` and the premature-withdrawal penalty in `docs/fd-settlement-api.md`. Those documents describe existing behavior; verify the actual deployed routines and every other consumer before implementation. A UI change alone does not change their calculations.

## Storage and APIs

1. Add an audited tenant-scoped mapping between the actual slab primary key and deposit charge primary key, with active status and an enforceable uniqueness rule for the same slab and charge. Check the deployed schema before choosing table/column names. Preserve existing scheme assignments and historical transactions; do not silently treat one scheme mapping as an assignment to every slab.
2. Provide authenticated list, add, edit/replace and status operations for slab assignments. Return the actual `slab_id`, parent `scheme_id`, charge ID and display details, status, audit fields, and pagination metadata. Define whether edit is a full replacement or incremental operation, including empty lists and inactive mappings. If replacement is supported, make it atomic, concurrency-safe and scoped to one slab.
3. Validate server-side that the slab and charge belong to the tenant and are eligible, prevent duplicates, enforce permissions equivalent to the existing head-office write rules, and return meaningful 401/403/404/409/422 responses. The backend must validate the slab ID itself; a client-supplied scheme ID is not authority for the mapping.
4. The exact route names, request schema and response schema are **to be supplied by the backend developer**. Existing scheme-based routes must not be repurposed with incompatible payloads without a versioned contract. Once documented and deployed, the frontend can connect its slab screen through the BFF.

## Charge resolution and financial operations

5. Decide and document how an account obtains its applicable slab and which date is used. For confirmed term deposits, use the persisted selected slab when the contract supports it; do not silently substitute a current slab for a historical one. Define an explicit, auditable policy for accounts without a stored slab, including savings accounts and historical term deposits. Until that decision is approved, do not automatically fall back to scheme charges or automatically apply no charges.
6. Update every server-side charge lookup, quote, posting and settlement path to use the agreed slab resolution, including savings charges and the term-deposit premature-closure calculation where applicable. Revalidate the chosen mapping and calculated amount on posting; the frontend must not calculate or authorize charges. Ensure preview and posting reconcile, transactions and vouchers remain atomic, and reject stale or ambiguous configurations with a clear error.
7. Define whether charges are determined from the current mapping at the event date or fixed/snapshotted when the account is opened. Define the effect of later slab deactivation, rate changes, charge edits, renewals, overlapping effective periods, and already-created accounts. Keep past posted amounts, vouchers and audit records immutable.
8. Prepare a reviewed, tenant-specific migration plan for existing scheme-level assignments. Include an inventory of schemes, slabs, existing assignments and affected accounts, a policy for ambiguous/no-slab cases, a dry run, reconciliation, rollback, and explicit approval before any data mutation. Do not delete existing mappings or replicate them across slabs without an approved business rule.

## Verification and handoff

Provide the deployed API specification, examples and field errors for all four locales' frontend integration, and test data for two slabs in the same scheme with different charges. Verify isolation between the slabs, active/inactive mappings, duplicate prevention, permissions, pagination, concurrent updates, a quote-to-post flow, historical/no-slab cases, and premature settlement. Include evidence that existing financial records remain unchanged and that existing transactions reconcile.

The frontend currently shows a temporary selection preview and disables saving; it also blocks scheme-charge writes through the portal BFF. Existing backend records and direct backend behavior have not been changed.
