# Savings Collection Report backend handoff

Update the existing `GET /api/SavingsCollectionReport` used by the portal’s Savings Collection Report (`/reports/collection/savings`). The current screen displays transaction rows in Details and totals by group in Summary. The requested Summary needs one row per collection batch, so two batches for the same agent, group and date appear separately.

## Filters

| Portal filter | Required | Laravel parameter |
| --- | --- | --- |
| Date Range | Yes | `from_date`, `to_date`, inclusive transaction dates in `DD/MM/YYYY` |
| Branch | Yes | `branch_id`. Branch users use their assigned branch. Users with access to multiple branches select one authorized branch. |
| Agent Name | No | Proposed `fo_id`. Confirm that Agent means the field officer recorded on the collection transaction or batch. |
| Group Name | No | `group_id`, matched against the collection's group attribution |
| Scheme Name | No | Proposed `scheme_id`, matched against the savings account’s scheme |
| Report Type | Yes | `report_type`, with `summary` or `details` |

Use IDs for filters and names for display. Enforce the existing report permission and branch scope for reads and exports. Apply all filters before grouping, counting, pagination and export. Return validation errors for missing dates, reversed date ranges and a missing required branch. Return a permission error for an unauthorized branch. The requested screen replaces the Member filter with Agent and Scheme. Existing consumers can continue using `member_id` if the report API already supports it.

## Summary

Show **Sl | Date | Agent Name | Group Code | Group Name | Members Paid | Total Collection**. The portal generates Sl. Return `batch_id` even though it is outside the requested display columns. Two otherwise identical rows must still be distinguishable by batch ID or an existing batch reference.

| Column | Proposed response field and meaning |
| --- | --- |
| Date | `date`, the batch transaction date in `DD/MM/YYYY` |
| Agent Name | `fo_name`, with nullable `fo_id` for identification |
| Group Code, Group Name | `group_code`, `group_name`, with `group_id` for identification |
| Members Paid | `members_paid`, the count of distinct members with qualifying posted deposits in this batch after the filters are applied |
| Total Collection | `total_collection`, the sum of qualifying posted deposit amounts in the batch after the filters are applied, returned as a decimal string |

- Aggregate by the persisted batch identity. Use `trans_savings_transaction.Batch_Id` for new batches and the existing `trans_savings_transaction_bulk` link for older batches. Count each savings transaction once if both links exist.
- Return the group recorded for the transaction’s collection batch so a later member transfer does not move a historical collection to another group. Use the historical collection agent attribution where available. Confirm how to represent older rows with missing attribution and batches whose transaction lines carry more than one agent.
- Do not use the current group size, the batch’s submitted member count, pending deposits or rejected deposits for Members Paid. If a scheme filter matches only part of a batch, return the matching member count and amount for that batch.
- Suggested scope for confirmation with the business owner. Summary includes batches with qualifying deposits. Details also include qualifying standalone deposits with `batch_id: null`. If Summary should include standalone deposits too, return them as separately identifiable transactions with no batch ID. Never merge them with batch rows under an invented batch ID.

## Details

Group the rows under **Agent Name | Group Code | Group Name**. Each transaction row shows **Sl | Date | Member Code | Member Name | Account No | Deposit | Savings Balance | Total Collection | Collection Mode**. Return flat rows with a stable sort that keeps each agent/group together across pages. Include the identity fields below so the portal can render group headers as additional rows load.

| Column | Proposed response field and meaning |
| --- | --- |
| Group heading | `fo_id`, `fo_name`, `group_id`, `group_code`, `group_name` |
| Date | `date`, the transaction date in `DD/MM/YYYY` |
| Member Code, Member Name | `member_code`, `member_name`, with `member_id` for identification |
| Account No | `account_no`, the savings deposit account number as a string. Keep leading zeros and apply the existing access and masking rules. |
| Deposit | `deposit`, the posted savings deposit amount as a decimal string |
| Savings Balance | `savings_balance`, proposed as the ledger balance immediately after this transaction, backed by `Balance_After`. Return null where unavailable. |
| Total Collection | `total_collection`, the savings collection amount for this transaction. For a deposit-only report, this equals the posted deposit. Confirm any intended difference before the portal labels the columns. |
| Collection Mode | `trans_mode_cd`, `trans_mode_desc` from the stored savings transaction mode. Return null for unknown historical modes. |

Also return `transaction_id`, `account_id`, nullable `batch_id`, `scheme_id`, and `scheme_name`. Keep the transaction mode separate from its narration and the transaction account number separate from any bank account number. Confirm which posted credit types count as collections, including how reversals are treated. Withdrawals, interest, charges and opening entries should be excluded unless the business identifies a qualifying collection case.

## Pagination, exports and verification

- Keep the existing `success`, `data`, and `meta` envelope. In Summary, `meta.total` counts matching batch rows. In Details, it counts matching transaction rows. Use stable sort keys with a unique tie-breaker such as `batch_id` or `transaction_id`, and include `next_page` where applicable.
- Current-page and all-matching XLSX/PDF downloads, including queued full exports, must use the same filters, eligible transaction set, grouping and columns as the screen. Preserve existing clients when rolling out the batch-wise Summary, or agree on a versioned opt-in before changing its grouping semantics.
- Verify with two batches for the same date, group and agent. Include multiple posted payments by one member, one pending payment, one rejected payment, and more than one scheme. Confirm that the batches stay separate, distinct paid-member counts are correct, scheme-filtered totals match the corresponding details, and the same rows appear in exports.
- Verify an older batch linked via the bulk table, a member who moved to another group after payment, an unbatched deposit, an out-of-branch request, and a detail group spanning two pages. Share one real, sanitized response for each report mode, including `meta`, and confirm the agent mapping, balance definition and standalone policy before portal integration.

## Existing implementation references

- The [portal report service](../src/features/mis/customer-reports/report.service.ts) forwards the date, branch, group and member filters today. The new agent and scheme query parameters and batch response fields need to be agreed with Laravel before the portal sends or displays them.
- The [Savings Transaction contract](../backend-contracts/SavingsTransaction.md#batch-dropdown-and-group-history) describes the direct batch ID, legacy links, saved collection group, transaction status and collection mode.
