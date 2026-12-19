# Finance Approval API

The global finance-approval switch is `mst_settings_general.Code = FinApprv` (group 6). When it is active, new savings / term-deposit accounts and non-cash or term-deposit transactions are created as pending approval, while cash deposits on active S/B accounts follow maker-checker rules (auto-approved when `Auto_Apprv = 1` or within threshold). Existing per-module maker-checker rules continue to apply when the switch is inactive.

The approval queue is a read-only aggregation of existing records. It does not duplicate transaction state. Final actions call the original module procedures:

| `item_type` | Pending state | Approval procedure |
|---|---|---|
| `deposit_account` | Operational account status `7` (Approval Pending) | `USP_DEPOSIT_ACCOUNT_STATUS` |
| `share_subscription` | Share transaction status `1` (Entered) | `USP_SHARE_SUBSCRIPTION_APPROVE` |
| `savings_transaction` | Savings transaction status `1` (Entered, group 48) | `USP_SAVINGS_TRANSACTION_APPROVE` |
| `td_settlement` | Settlement status `2` (Pending) | `USP_TD_SETTLEMENT_APPROVE` |
| `savings_closure` | S/B closure request status `2` (Pending) | `USP_SAVINGS_CLOSURE_WORKFLOW` decision |

Queue procedure: `USP_FINANCE_APPROVAL_LIST`.

When a pending account has an opening payment, the queue shows one `deposit_account` row with the payment amount, mode, UTR when applicable, and `opening_transaction` reference. Approving the account also posts the payment and voucher in the same tenant transaction. If the payment or voucher fails to post, the account and payment stay pending.

## Approval page endpoints

Use the Laravel endpoints below from the portal's API layer. The existing `FinanceApprovalList` and `FinanceApprovalAction` endpoints remain available to existing clients.

| Approval page | Queue (GET) | Decision (POST) |
|---|---|---|
| KYC – members | `/api/ApprovalMemberKycList` | `/api/ApprovalMemberKycAction` |
| KYC – groups | `/api/ApprovalGroupKycList` | `/api/ApprovalGroupKycAction` |
| Membership | `/api/ApprovalMembershipList` | `/api/ApprovalMembershipAction` |
| Deposit | `/api/ApprovalDepositList` | `/api/ApprovalDepositAction` |
| Loan | `/api/ApprovalLoanList` | `/api/ApprovalLoanAction` |
| Voucher | `/api/ApprovalVoucherList` | `/api/ApprovalVoucherAction` |
| Banking | `/api/ApprovalBankingList` | `/api/ApprovalBankingAction` |
| Investment | `/api/ApprovalInvestmentList` | `/api/ApprovalInvestmentAction` |
| Borrowings | `/api/ApprovalBorrowingsList` | `/api/ApprovalBorrowingsAction` |

`GET /api/ApprovalDepositList?exclude_batched=1` excludes savings transactions linked to a group collection batch, including legacy batch links, before pagination. Deposit accounts and term-deposit settlements remain in the list.

- Send the bearer token with each request. Each page uses its own child grant under Approval (menu ID `22`, submenu IDs `1` through `8` in the order shown in the application). Non-admin roles need Read to list and both Read and Approve to act. Assign grants through Role Menu Assignment. Branch users only see and act on records in their authenticated branch. Existing checker and maker restrictions still apply.
- **KYC.** The member and group tabs always list active, pending documents. They use the same fields and filters as [MemberKycList](MemberKyc.md) and [GroupKycList](GroupKyc.md), respectively. Use `GET /api/ApprovalMemberKycFileGet?member_id=…&path=…` for the authenticated member-file response. For a decision, send `member_kyc_id` (or `member_kyc_ids`), or `group_kyc_id`, as appropriate, plus `verify_status` (`1` verify, `2` reject, `0` reopen). Include `remarks` when rejecting or reopening.
- **Membership.** Lists entered share subscriptions. It accepts the FinanceApprovalList filters and returns the same paginated shape. Send `{"item_type":"share_subscription","record_id":41,"approve":true}` to approve a row. `record_id` is the subscription ID.
- **Deposit.** Lists pending accounts, savings transactions and term-deposit settlements in one paginated result. Optionally filter by one of `deposit_account`, `savings_transaction`, or `td_settlement`. Post `item_type`, `record_id`, `approve`, and `remarks` as documented below. Use `can_approve` to indicate whether the row is ready.
- **Loan.** Lists applications waiting for an approval decision. Use `GET /api/ApprovalLoanPreview` with the sanction-preview parameters to display the terms and schedule. Submit `loan_application_id`, `approval_status_cd` (`1` approve, `2` reject, `3` return for resubmission), and the applicable terms and remarks. See the [loan approval contract](../loan_api_docs/03_LoanVerificationApproval.md) for the filter and decision fields.
- **Voucher, Banking, Investment, and Borrowings.** See the [voucher-backed workflow](#voucher-backed-workflow) for submission, detail, and decision payloads.

### Deposit group batch decisions

Use `GET /api/ApprovalDepositBatchDetails?batch_id=6` to review the rows and `POST /api/ApprovalDepositBatchAction` to decide the remaining pending transactions together. Their portal-style Laravel aliases are `GET /api/finance-approval/deposit/batch/details` and `POST /api/finance-approval/deposit/batch/action`. Send `{"batch_id":6,"approve":true}`, or send `approve: false` with `remarks` to reject. The action requires Deposit Approval Read and Approve, and uses the existing branch scope and savings checker rules.

For the Deposit Approval modal, forward the portal's `GET /api/deposits/savings-transactions/group-collection?batch_id=…` to `GET /api/ApprovalDepositBatchDetails?batch_id=…`. Forward the modal's batch decision to `POST /api/ApprovalDepositBatchAction` with the JSON body above. When `approval_scope` is `batch`, omit individual decision controls and send one batch action from the footer. Do not loop over `ApprovalDepositAction` for each transaction. See the full [batch decision contract](SavingsTransaction.md#batch-decision).

## Portal wiring

After sign-in, use `GET /api/MenuTree` for navigation. Approval children have routes under `/approval` in submenu order: `kyc`, `membership`, `deposit`, `loan`, `voucher`, `banking`, `investment`, `borrowings`. The backend supplies these paths for blank routes; the portal owns the pages and BFF mappings. Map each page to the Laravel endpoints above. Keep the authenticated bearer token on BFF requests.

Laravel also accepts the portal-style API paths below. A proxy can forward these paths directly or use the equivalent Laravel endpoints from the Approval table.

| Page | Queue path (GET) |
|---|---|
| KYC – members | `/api/finance-approval/kyc/members` |
| KYC – groups | `/api/finance-approval/kyc/groups` |
| Membership | `/api/finance-approval/membership` |
| Deposit | `/api/finance-approval/deposit` |
| Loan | `/api/finance-approval/loan` |
| Voucher | `/api/finance-approval/voucher` |
| Banking | `/api/finance-approval/banking` |
| Investment | `/api/finance-approval/investment` |
| Borrowings | `/api/finance-approval/borrowings` |

- Add `/action` to the corresponding queue path for POST decisions. Member KYC files use GET `/kyc/members/file` under the same API prefix. Use GET `/loan/preview` for sanction preview. Voucher, Banking, Investment, and Borrowings support GET `/details` and POST `/submit` under their respective queue paths.
- Forward the query string unchanged, include `Authorization: Bearer …` and `Accept: application/json`, and preserve the Laravel HTTP status and JSON error response. A list returns `data` as an array with pagination in top-level `meta`.
- Point the proxy upstream at the configured Laravel application base, including its deployment subpath (Basundhara uses `/priosuitelte`). For example, the portal request `/api/finance-approval/kyc/members?page=1&per_page=50` maps to `<Laravel base>/api/finance-approval/kyc/members?page=1&per_page=50`. Keep the base URL’s deployment path when joining these segments and include `/api` once. The Laravel base differs from the Next.js browser origin.

On Basundhara, Branch Manager has Read and Approve for KYC, Membership, Deposit, and Loan. Accountant has those grants for Voucher, Banking, Investment, and Borrowings. Both roles remain branch-scoped unless the authenticated user has head-office access. The grant covers approval work only. Submission requires Create on its entry menu. Existing deposit checker configuration still governs deposit approvals.

### Next.js queue proxy

Use this server-side adapter in the portal's nine queue GET handlers. Pass the Laravel base from server configuration and the bearer token from the same authenticated session used by a working portal API. The base can include the Laravel deployment directory or end in `/api`.

```js
const approvalQueues = new Map([
  ["kyc/members", "ApprovalMemberKycList"],
  ["kyc/groups", "ApprovalGroupKycList"],
  ["membership", "ApprovalMembershipList"],
  ["deposit", "ApprovalDepositList"],
  ["loan", "ApprovalLoanList"],
  ["voucher", "ApprovalVoucherList"],
  ["banking", "ApprovalBankingList"],
  ["investment", "ApprovalInvestmentList"],
  ["borrowings", "ApprovalBorrowingsList"],
]);

function approvalProxyError(status, code, message) {
  return Response.json({ success: false, message, code, errors: null, data: null }, { status });
}

export async function forwardApprovalQueue(request, laravelBase, accessToken) {
  const incoming = new URL(request.url);
  const prefix = "/api/finance-approval/";
  const endpoint = incoming.pathname.startsWith(prefix)
    ? approvalQueues.get(incoming.pathname.slice(prefix.length).replace(/\/$/, ""))
    : undefined;
  if (!endpoint) return approvalProxyError(404, "UNKNOWN_APPROVAL_QUEUE", "Approval queue not found");
  if (!accessToken) return approvalProxyError(401, "UNAUTHENTICATED", "Sign in to view approvals");

  let url;
  try {
    url = new URL(laravelBase);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("Invalid Laravel base URL");
    }
  } catch {
    return approvalProxyError(502, "APPROVAL_UPSTREAM_CONFIG", "The Laravel base URL is invalid");
  }
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/api$/, "") + "/api/" + endpoint;
  url.search = incoming.search;
  url.hash = "";

  let upstream;
  try {
    upstream = await fetch(url, {
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    console.error("Approval upstream connection failed", { endpoint, name: error.name });
    return approvalProxyError(502, "APPROVAL_UPSTREAM_CONNECTION", "Could not reach the Laravel approval API");
  }

  let body;
  try {
    body = await upstream.json();
  } catch {
    console.error("Approval upstream returned a non-JSON response", { endpoint, status: upstream.status });
    return approvalProxyError(502, "APPROVAL_UPSTREAM_RESPONSE", `Laravel returned HTTP ${upstream.status} without JSON`);
  }
  if (upstream.ok && (body?.success !== true || !Array.isArray(body.data) || !body.meta)) {
    return approvalProxyError(502, "APPROVAL_UPSTREAM_PAYLOAD", "Laravel returned an invalid approval list");
  }
  return Response.json(body, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
}
```

An empty Membership queue is a successful response with `data: []` and `meta.total: 0`. Read rows from `body.data` and pagination from `body.meta`. If the portal standardizes paginated results as `data.items`, perform that conversion once after a successful Laravel response. Preserve upstream JSON `401`, `403`, and `422` responses so session and access failures reach the UI.

## Voucher-backed workflow

| Page | Entry endpoint (POST) | Details (GET with `record_id`) | Stored records |
|---|---|---|---|
| Voucher | `/api/FinanceVoucherSubmit` | `/api/ApprovalVoucherDetails` | Receipt, payment, or journal voucher |
| Banking | `/api/FinanceBankingSubmit` | `/api/ApprovalBankingDetails` | Contra voucher for cash-to-bank, bank-to-cash, or bank-to-bank |
| Investment | `/api/FinanceInvestmentSubmit` | `/api/ApprovalInvestmentDetails` | Investment placement recorded as a payment voucher |
| Borrowings | `/api/FinanceBorrowingsSubmit` | `/api/ApprovalBorrowingsDetails` | Receipt voucher and linked borrowing master |

The four list endpoints accept `branch_id` (head office), `keyword`, `page`, and `per_page` (default 50, maximum 200). Rows use the standard finance queue shape below. Use `record_id` to open the detail view. Detail responses include the voucher date, reference, status, maker, checker, debit and credit totals, and a `lines` array. On approval, reload the current list. An empty queue returns HTTP `200` with `data: []`.

Example Investment submission for Basundhara, where ledger `23` is Bank Investment Placements and ledger `2` is Cash At Bank.

```json
{
  "branch_id": 1,
  "voucher_date": "07/12/2026",
  "document_reference": "BANK-PLACEMENT-17",
  "particulars": "Placement with the bank",
  "lines": [
    { "gl_account_id": 23, "debit": "10000.00" },
    { "gl_account_id": 2, "credit": "10000.00" }
  ]
}
```

- Use a document reference of up to 50 letters, digits, dots, underscores, slashes or hyphens, beginning with a letter or digit. Pending and approved submissions with the same reference and category, branch, and financial year return `409`. Use a date in the active financial year and amounts with up to two decimal places.
- Voucher entry also takes `voucher_type_cd` (`1` receipt, `2` payment, `3` journal) and `voucher_mode_cd` (`1` cash, `2` bank, `3` transfer). Each voucher line needs exactly one positive side and both sides of the voucher must balance.
- Banking and treasury entries require two lines. Use `subledger_id` when a bank ledger has active subledgers assigned to the selected branch. A transfer between two accounts mapped to the same bank ledger needs distinct branch subledgers. Banking records the accounting entry for the movement of funds.
- Investment debits an active ledger under the `SYS-INVESTMENTS` head and credits a bank ledger. Borrowings debits a bank ledger and credits an active ledger under `SYS-BORROWINGS`. On Basundhara the external borrowing principal ledger is `24`. Borrowings also requires `lender_name` and accepts an optional `maturity_date`.
- The entry API returns `201` with status `1` (Entered). Submit `{"record_id":41,"approve":true}` to the page’s decision endpoint. A different authorized checker approves it to status `2`; send `approve: false` and `remarks` for status `3` (Rejected). Approval of a borrowing receipt activates its linked borrowing record. The Investment and Borrowings workflows cover new placements and receipts.
- The voucher records the decision on a borrowing receipt. A rejected receipt leaves its linked borrowing inactive and the rejected voucher drops out of the queue.
- Handle `403` for permissions or an attempt to decide your own submission, `404` for an inaccessible record, `409` for duplicate submission or a previously decided record, and `422` for invalid details. Use the server message to explain the error.

## Global behavior

- `FinApprv = 1`: every new regular savings or term deposit account starts pending. Online/transfer/term deposits and queued opening payments are recorded for transaction approval, whereas cash deposits (`CA`) on active S/B accounts follow maker-checker rules (posting immediately when auto-approval is active).
- Savings and term deposit application approval updates the group-48 header from Entered (`1`) to Approved (`2`) and the group-14 account detail from Approval Pending (`7`) to Active (`1`). With `FinApprv = 0`, new savings and term deposit accounts are approved automatically. Existing transaction maker-checker thresholds still apply.
- Share subscriptions remain in the existing entered -> approved workflow.
- Basundhara maturity, premature settlement and renewal requests use the `td_settlement` item type. A successful closure approval posts and closes the account; a renewal approval posts the old and new term transactions and retains the account. The matching Laravel and routine release must be deployed together.
- Withdrawals are not forced into approval by `FinApprv`; an active maker-checker withdrawal rule can still create a pending withdrawal.
- Activation of a pending deposit account requires an active checker/admin role or head office. Dual authorization blocks the maker from approving their own account when configured.

## 1. FinanceApprovalList

```http
GET /api/FinanceApprovalList
Authorization: Bearer {token}
```

| Query | Type | Description |
|---|---|---|
| `item_type` | string | `deposit_account`, `share_subscription`, `savings_transaction`, `td_settlement` |
| `branch_id` | int | Head office only |
| `keyword` | string | Reference, title, customer/holder, or branch |
| `page` | int | Default `1` |
| `per_page` | int | Default `50`, max `200` |

Non-head-office users are limited to their authenticated branch.

### Success `200`

```json
{
  "success": true,
  "message": "Finance approvals retrieved successfully",
  "data": [
    {
      "item_type": "savings_transaction",
      "record_id": 4102,
      "reference_no": "ST-0004102",
      "title": "Deposit Transaction",
      "party_name": "Sample Member",
      "amount": 2500,
      "branch_id": 2,
      "branch_name": "Tarakeswar Branch",
      "status_cd": 1,
      "status_desc": "Pending Approval",
      "requested_by": 11,
      "requested_by_name": "Dipankar",
      "requested_at": "26/11/2026 10:30:00",
      "can_approve": true
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```

## 2. FinanceApprovalAction

```http
POST /api/FinanceApprovalAction
Authorization: Bearer {token}
Content-Type: application/json
```

```json
{
  "item_type": "savings_transaction",
  "record_id": 4102,
  "approve": true,
  "remarks": null
}
```

To reject a share, transaction, or settlement, send `approve: false` with a non-empty `remarks`. Deposit-account creation supports approval only because the account status contract has no rejected-account state.

The endpoint runs the module approval, voucher/balance/schedule side effects where required, and audit logging in one tenant transaction. Share, transaction, and TD-settlement checker rules remain authoritative. The returned `data` is the refreshed module row.

For `savings_transaction`, an eligible checker or admin can approve or reject their own transaction, including when `DualAuth_Req = 1`. Deposit-account and share approvals retain their respective rules.

For `td_settlement` on Basundhara, one successful approval returns the refreshed row at `status_cd: 5` with receipt and voucher fields. Do not send a follow-up Post. Post is available for a previously approved, unposted request at status `3`. Rejection returns status `4` without posting. A posting failure rolls back approval and leaves the request pending. An active admin may approve and post their own settlement even with `DualAuth_Req = 1`. Self-rejection still follows maker-checker rules. See the [settlement release handoff](TermDepositAccount.md#term-deposit-settlement) before enabling the portal capability.

For a term deposit funded from savings, show `transfer.source` and `transfer.destination`, each with `account_id`, `account_no`, `transaction_id` and `transaction_no`. Send the displayed row’s `item_type` and `record_id` to the existing action. A pending account uses `deposit_account` and the account ID. An already active account uses `savings_transaction` and the TD payment ID. One approval posts both legs and one journal voucher. A rejected standalone transfer releases the savings hold.

The queue supports searching by either account number or transaction reference and by bank transfer UTR, including pending ordinary savings deposits. `transfer` is null on other rows. Savings transactions and opening payments expose the stored option group 41 code as `payment_mode_cd` and the recorded reference as `utr_no`. Historical null modes stay null. The bank UTR is copied to the receipt voucher at posting. Opening vouchers use transaction source `4` (Deposit New Account) from option group 54. `Queue_No` records the opening payment transaction reference. `Voucher_Date` uses the payment transaction date, while `Approved_At` records the actual approval time. `can_approve` reports account readiness. The action checks the user's permission and eligibility.

In the updated Laravel release, an individual savings approval that cannot post a voucher returns HTTP `422` and leaves the transaction pending. Any existing withdrawal hold stays in place. A batch decision rolls back all items if one voucher cannot post. Send the batch ID once to the batch action and use its returned item statuses. See the [portal release handoff](SavingsTransaction.md#portal-release-handoff) before enabling savings writes.

## Errors

| HTTP | When |
|---|---|
| `401` | Missing / invalid bearer token |
| `403` | Menu access, branch scope, checker role, admin/head, or dual-authorisation failure |
| `422` | Validation failure, invalid state, unsupported deposit-account rejection, or procedure business rule failure |
| `500` | Unexpected processing failure |

**Code ordering:** FinanceApprovalList orders by reference number in natural ascending order, then request time and record ID.
