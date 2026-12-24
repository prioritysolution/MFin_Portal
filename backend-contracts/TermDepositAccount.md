# Term Deposit Account API (TD)

New term deposit accounts follow the consolidated `DepKycReq` customer and joint-holder KYC rules described in [SavingsDepositAccount.md](SavingsDepositAccount.md).

**Ordering:** The settlement list orders by settlement, receipt, account, scheme and branch codes. Codes use natural ascending order before pagination; a record ID breaks ties.

Opens and maintains **term deposit (TD) accounts**: Daily Deposit, Recurring Deposit (RD), Fixed Deposit (FD), Reinvestment Deposit and Monthly Income Scheme (MIS). It covers create, edit, list, view, activate / deactivate, close, the RD / daily **installment schedule**, and **MIS interest payouts**.

The opening flow on the frontend is:

**Product type** (`mst_appl_options`, `Opt_Grp_Id = 6`) → **Scheme** (`mst_deposit_scheme` where `Prod_Type_Cd` = the selected product type) → **Customer** → **TD details** (period, amount, maturity instruction).

### Frontend change: term-deposit member picker

For a new individual term deposit, forward the selected scheme to `GET /api/MemberList?term_scheme_id=5&page=1&per_page=50`. Active members without an unclosed account in that scheme come first; members who already hold one, either as primary or joint holder, appear afterwards and can still be selected. Ordering occurs before pagination and totals, with the existing natural member-code order within each group. Closed accounts and accounts in other schemes do not move a member to the second group. A nonexistent, inactive or non-term scheme returns an empty list. Other account-opening checks still apply on save.

The portal `/api/deposits/accounts/customers` must forward `term_scheme_id`, and reset its pages when the scheme or search changes. This filter is currently available for Basundhara; other tenants return 503. Do not combine it with `savings_scheme_id` or `unassigned=1` (422). Omitting it preserves the normal member list.

Account endpoints are shared with savings accounts (send `deposit_type_cd = 2`). The savings side is documented in [SavingsDepositAccount.md](SavingsDepositAccount.md); holder, customer, branch, status and close rules are the same and are only summarised here.

| Item | Value |
|------|-------|
| Base URL | `http://116.193.129.229:8080/api` |
| Auth | `Authorization: Bearer {token}` |
| Headers | `Accept: application/json`, `Content-Type: application/json` (POST) |
| Database | `priomicro_basundhara` (tenant) |
| Date format | `d/m/Y` (send and receive) |
| Audit menu | `DepositAccount` |

## Tables

| Table | What is stored | Written by |
|-------|----------------|------------|
| `mst_deposit_account` | Account master: application, scheme, holders, branch / FO, status, closing, full account no | Add / Edit / Status / Close |
| `mst_deposit_account_td` | TD details: start date, period, rate, installments, amount, maturity date / amount, interest, maturity instruction, balance | Add / Edit (`td` block) |
| `trans_rd_schedule` | One row per installment of a **Daily / Recurring** deposit, with paid amount / date and days overdue | Automatic (after TD save and every posted deposit) |
| `trans_mis_payout` | One row per interest payout of a **Monthly Income Scheme**, with paid date and voucher | Built automatically; paid with `TermDepositPayoutPay` |
| `trans_savings_transaction` | Deposits (principal / installments) and the maturity withdrawal | Required opening deposit here; others via [SavingsTransaction](SavingsTransaction.md) |
| `trans_vouchers` / `trans_voucher_details` | Receipt voucher of each deposit, Payment voucher of each MIS payout | Automatic |
| `mst_deposit_account_nominee` / `mst_deposit_account_signatory` | Nominees / signatories | [DepositNominee](DepositNominee.md) / [DepositSignatory](DepositSignatory.md) |

### Records created when a new term deposit is opened

| Record | Cash | Bank transfer | S/B account |
| --- | --- | --- | --- |
| `mst_deposit_account` and `mst_deposit_account_td` | Account and term details | Account and term details | Account and term details |
| `mst_deposit_account_nominee` | Supplied nominees | Supplied nominees | Supplied nominees |
| `mst_deposit_account_signatory` | Supplied signatories | Supplied signatories | Supplied signatories |
| `trans_rd_schedule` | Daily / recurring schemes only | Daily / recurring schemes only | Daily / recurring schemes only |
| `trans_mis_payout` | Applicable periodic interest payout schemes only | Applicable periodic interest payout schemes only | Applicable periodic interest payout schemes only |
| `trans_savings_transaction` | One opening deposit | One opening deposit with UTR | Savings withdrawal and term deposit opening deposit, linked together |
| Voucher and voucher details | Receipt: cash to term deposit | Receipt: bank to term deposit, retaining the UTR | One transfer journal: savings to term deposit |

Nominees are optional; provide the required signatory according to the account's operating mode. A pending opening payment has no posted voucher until approval. If posting fails, the opening or decision is rolled back; a previously pending transaction and its existing savings hold remain pending. The schedule and payout rows depend on the product, so they are not expected for every opening.

## Endpoints

| # | Endpoint | Method | Use |
|---|----------|--------|-----|
| 1 | `/DepositProductSchemeList?deposit_type_cd=2` | `GET` | TD product types (group 6) with their schemes |
| 2 | `/DepositAccountList?deposit_type_cd=2` | `GET` | TD account list (paginated, filters) |
| 3 | `/DepositAccountView` | `GET` | TD account details incl. schedule / payouts |
| 4 | `/DepositAccountAdd` | `POST` | Open a TD account (+ TD details + first deposit) |
| 5 | `/DepositAccountEdit` | `POST` | Edit account / TD details |
| 6 | `/DepositAccountStatus` | `POST` | Activate / Deactivate / other status |
| 7 | `/DepositAccountClose` | `POST` | Close the account (zero balance) |
| 8 | `/TermDepositScheduleList` | `GET` | Installment schedule of a Daily / Recurring deposit |
| 9 | `/TermDepositScheduleSync` | `POST` | Rebuild the schedule / payouts of an account |
| 10 | `/TermDepositPayoutList` | `GET` | Periodic interest payouts (one account or all, paginated) |
| 11 | `/TermDepositPayoutPay` | `POST` | Pay one scheduled interest payout (+ Payment voucher) |
| 12 | `/TermDepositCalculate` | `POST` | Quote a selected slab without opening an account |
| 13 | `/TermDepositFundingAccounts` | `GET` | List the selected customer's savings accounts for opening payment |

The savings transaction entry API does not accept TD deposits or withdrawals. Opening payments are collected during account creation; use the term-deposit settlement APIs for supported settlement operations (see [settlement charge behavior](DepositSlabChargesCutover.md)).

Every response uses the standard envelope `{ "success": true, "message": "…", "data": … }`. Paginated lists also return `meta`: `{ "total", "page", "per_page", "last_page", "has_more" }`. Errors look like `{ "success": false, "message": "…" }`; validation errors (`422`) add `errors: { "td.inst_amount": ["…"] }`.

---

## Dropdown codes (`mst_appl_options`)

Load with `GET /api/ApplOptionsList?opt_grp_id={group}`. Only **active** options are accepted.

| Request field | `Opt_Grp_Id` | Codes |
|---------------|--------------|-------|
| `deposit_type_cd` | 3 | `2` Term Deposit |
| `prod_type_cd` | **6** | `1` Daily Deposit, `2` Recurring Deposit, `3` Fixed Deposit, `4` Reinvestment Deposit, `5` Monthly Income Scheme |
| `cust_type_cd` | 34 | `1` Group, `2` Individual |
| `op_mode_cd` | 9 | `1` Single, `2` Jointly, `3` Either Or Survivor, `4` Any 2 Or 3, `5` Authorised Signatory |
| `special_catg_cd` | 11 | `1` Normal, `2` Senior Citizen, `3` Widow, `4` Physically Challenged, `5` Army Personnel, `6` Others |
| `status_cd` | 14 | `1` Active, `2` Inoperative, `3` Dormant, `4` Freezed, `5` Stop Withdrawal, `6` Stop Interest, `7` Approval Pending |
| `td.matu_ins_cd` | 13 | `1` Auto Renew Principal & Payback Interest, `2` Auto Renew Principal & Interest, `3` Pay Principal & Interest To Cash, `4` Pay Principal & Interest To SB |
| `td.payment_mode_cd` on Add | 41 | `1` Cash, `3` Bank Transfer, `4` S/B Account |
| Payout `payment_mode_cd` | 41 | `1` Cash, `2` Bank Cheque, `3` Bank Transfer |
| Scheme interest type (read only) | 12 | `1` Daily Product Basic, `2` Monthly Product Basic, `3` Simple, `4` Monthly Compound, `5` Quarterly Compound, `6` Half-Yearly Compound, `7` Yearly Compound |
| Scheme interest payout (read only) | 10 | `1` Monthly, `2` Quarterly, `3` Half Yearly, `4` Yearly (MIS payout frequency) |
| Voucher type (read only) | 46 | `1` Receipt, `2` Payment |
| Voucher mode (read only) | 47 | `1` Cash, `2` Bank |

Fixed status codes (not option groups):

| Object | `status_cd` |
|--------|-------------|
| Installment (`rd_schedule`) | `1` Paid, `2` Partly Paid, `3` Overdue, `4` Due Today, `5` Upcoming |
| MIS payout | `1` Paid, `2` Due, `3` Upcoming |

---

## Product types at a glance

| `prod_type_cd` | Product | Deposits | Schedule | Maturity amount |
|----------------|---------|----------|----------|-----------------|
| `1` | Daily Deposit | `inst_no` × `inst_amount` (default = term days) | `trans_rd_schedule`, due dates spread evenly over the term | Each deposit earns interest for its remaining time |
| `2` | Recurring Deposit | `inst_no` × `inst_amount` (default = months; `period_dd` must be 0) | `trans_rd_schedule`, one per month | Same |
| `3` | Fixed Deposit | 1 × `inst_amount` | Periodic payouts when configured | Principal + any remaining interest |
| `4` | Reinvestment Deposit | 1 × `inst_amount` | none | Compound (quarterly when the scheme type is not compound) |
| `5` | Monthly Income Scheme | 1 × `inst_amount` | `trans_mis_payout`, one per period before maturity | Principal + any remaining interest |

---

## Business rules

### Product type and scheme
- The product type is `mst_deposit_scheme.Prod_Type_Cd`, coded in option group **6** for term deposits.
- Show the product types first, then **only** the schemes of the chosen product type (endpoint 1).
- `prod_type_cd` is optional on Add / Edit. When sent, it must be an active group-6 option equal to the scheme's product type, else `422` *Selected scheme does not belong to product type …*.
- `scheme_id` must be an active term deposit scheme. `deposit_type_cd` comes from the scheme.
- Term deposits have no customer-type restriction and allow **many accounts** per customer and scheme.

### Application, customer, holders, branch
Leave `appl_no` blank to generate the application number from `savings_application`. The existing savings rules also apply to application dates, customers, joint holders, special categories, branches, and field officers. [Savings account business rules](SavingsDepositAccount.md#business-rules)

### TD details (`td` block → `mst_deposit_account_td`)
- `td` is **required on Add** with a period (at least one of `period_yy` / `period_mm` / `period_dd` > 0) and `inst_amount`.
- `start_date` defaults to `appl_date`; it cannot be before it or in the future.
- `maturity_date` = `start_date` + `period_yy` years + `period_mm` months + `period_dd` days.
- On Add, send the selected `td.slab_id` and `td.quote_token` together. Older Add requests can omit both and use an automatically matched slab or the scheme rate. The backend determines the rate in both cases. See [TermDepositCalculate](#termdepositcalculate).
- `inst_no` is allowed only for Daily (max = term days) and Recurring (max = months). Single-deposit products always have `inst_no = 1`.
- Daily and Recurring products cannot select maturity instruction `1` or `2` (auto renewal). Select `3` or `4` for payout. Existing recorded instructions are retained until changed.
- Interest compounding comes from the scheme interest type (group 12): `4` monthly, `5` quarterly, `6` half-yearly, `7` yearly; others are simple interest.
- `maturity_amt` and `intt_payable_amt` (total interest for the term) are calculated and returned. In the maintained opening calculation, total interest and cumulative periodic interest are rounded to the nearest rupee, with 50 paise rounded up; periodic amounts are differences between rounded cumulative amounts. Principal retains its entered paise. Existing confirmed terms are retained.
- `matu_ins_cd` (group 13) is optional. `sbcredit_ac_id` is required for `4` (pay to SB), allowed for `1`, and cleared otherwise. It must be an open savings account of the same customer.
- The numeric `account_no` (1–32767) in the API is the next sequence within the scheme and branch, or a sequence supplied by the client. The database stores it as `mst_deposit_account_td.Sequence_No`. The formatted number is stored in `mst_deposit_account_td.Account_No` and returned as `full_account_no` for display and search. Existing formatted numbers are retained on edit and approval.

New accounts use the active Code Series configured for the selected scheme's option group 6 product. The configured prefix, counter, padding, and suffix determine the number. If the series is missing, inactive, or generates an invalid number, the opening is rolled back.

| Product code | Term deposit product | Code Series key |
| --- | --- | --- |
| `1` | Daily Deposit | `daily_deposit` |
| `2` | Recurring Deposit | `recurring_deposit` |
| `3` | Fixed Deposit | `fixed_deposit` |
| `4` | Reinvestment Deposit | `rip_deposit` |
| `5` | Monthly Income Deposit | `mis_deposit` |
- `ref_ac_no` is unique across SB and TD.
- New term deposit terms are fixed when the account is created. The account number is locked once transactions or a balance exist.

### First deposit at opening
- The API requires collection when opening a new term deposit and records **`inst_amount`** as the first **Deposit**: the full principal for FD / Reinvestment / MIS, or the first installment for Daily / RD. Omit `td.collect_deposit` or send `true`; an explicit `false` returns `422`.
- `trans_date` = today, `effect_date` = TD start date, narration *Opening deposit*, mode from `td.payment_mode_cd` (`1` Cash → `CA` default, `3` Bank Transfer → `OL`, `4` S/B Account → `TR`), remarks from `td.remarks`.
- It runs only while the account has no transactions. All [SavingsTransaction](SavingsTransaction.md) rules apply (active financial year, branch day open, maker-checker). If the deposit is rejected, **nothing is saved** and the API returns `422` *Opening deposit: …*.
- Cash and Bank Transfer create a **Receipt** voucher (Dr Cash or Bank, Cr the scheme principal ledger). Bank Transfer requires `td.utr_no`, which is kept on the payment while pending and copied to `trans_vouchers.UTR_No` at posting. `data.opening_transaction` includes `payment_mode_cd`, `utr_no`, and the voucher fields.
- Account creation and the opening transaction are in the same tenant transaction. A payment failure during creation rolls back the account. Initial Balance Setup for historical accounts remains a separate workflow.

### Pay the opening deposit from savings

When the operator selects **S/B Account**, load the savings dropdown using the selected customer and branch. Call this endpoint with Term Deposit Create permission.

```http
GET /api/TermDepositFundingAccounts?cust_type_cd=2&cust_id_primary=9043&branch_id=1&inst_amount=5000.00
```

The standard `data` array returns `account_id`, `full_account_no`, `branch_id`, `scheme_name`, `available_balance` as a decimal string, and `can_fund`. Display the account number and available balance. Enable selection when `can_fund` is true. Omit `inst_amount` to list accounts before the amount is entered. In that case `can_fund` is null. Reload when the customer, branch, or amount changes. An empty array means no eligible savings accounts were found.

Submit `td.payment_mode_cd: 4` and `td.sbdebit_ac_id` set to the selected `account_id` on `POST /api/DepositAccountAdd`. `td.sbcredit_ac_id` still identifies the destination for a maturity payout when applicable. The server checks that the source is an approved, active, open savings account of the same primary customer and branch, and enforces available balance and scheme withdrawal limits. Missing, invalid, or insufficient funding returns HTTP 422 with `errors["td.sbdebit_ac_id"]`.

The two legs post together with one transfer journal, debiting the savings liability ledger and crediting the term deposit scheme's active principal ledger. If account or transaction approval is required, the savings amount is held against available balance and both transactions stay pending. If the application is pending, approve the term deposit account in Deposit Approval to activate it and post both legs in one action. If the account is already active, decide the standalone transfer using `data.opening_transaction.trans_id`. Rejection releases the hold, marks both legs rejected, and leaves the TD account unpaid. The opening response also includes `sbdebit_ac_id`, `sb_withdrawal_trans_id`, and `sb_withdrawal_trans_no`. Status and voucher fields describe the transfer.

New transfer vouchers identify the holder, source savings account, destination term deposit account, and opening transaction in `Vou_Particulars`. The debit and credit line narrations identify their respective savings withdrawal and term deposit transaction.

### Term deposit transaction rules
- Later TD installments cannot be entered through `SavingsTransactionAdd`; this change does not provide a replacement installment-entry endpoint.
- Deposits are allowed up to the maturity date, in **multiples of `inst_amount`**, with a total (including pending) of at most `inst_amount × inst_no`. Paying several installments at once is allowed.
- Withdrawals are allowed only **on / after the maturity date**.
- Status rules: `4` Freezed allows nothing; `2`, `3`, `5` and `7` allow deposits only.

### Installment schedule (`trans_rd_schedule`, Daily / Recurring only)
- Built automatically when the TD details are saved, with one row per installment:
  - Recurring: due on `start_date` + (n − 1) months.
  - Daily: due dates spread evenly over the term (`start_date` + ⌊(n − 1) × term days / `inst_no`⌋ days).
- Historical schedules can be rebuilt when their editable terms change. Confirmed accounts use their stored terms.
- After every **posted** deposit (and every approved one), the posted deposits are re-allocated in date order. Each deposit fills the earliest open installments:
  - A fully covered installment gets `paid_date` = the deposit's effect date and `days_overdue` = days after the due date.
  - A partly covered installment is `2` Partly Paid (`paid_date` stays `null`).
  - Open installments show live `days_overdue` (today − due date).
- `late_fee` is reserved (always 0 for now).

### Periodic interest payouts (`trans_mis_payout`)
- New Fixed Deposit and MIS accounts with a periodic payout use rows stored from the opening calculation. Accrual through the maturity date is included in the maturity settlement.
- Legacy MIS accounts retain the schedule ending at maturity. Historical accounts finalized through Initial Balance Setup use the recorded frequency and exclude periods already paid through the date supplied in the draft. [Initial Balance Setup](OpeningDeposit.md)
- A payout can be paid when it is **payable** (`is_payable: true`):
  - It is unpaid and its due date has been reached.
  - It is the earliest unpaid payout of the account (pay in order).
  - The account is open and not `4` Freezed / `6` Stop Interest.
  - The deposit has been received (TD `current_balance` ≥ principal).
- Paid date: default today; not before the due date and not in the future; inside the active financial year; backdating follows the savings rules (`AllowPrev`, max backdate days); and the **branch day must be open** when Day End is enabled.

### Vouchers (`trans_vouchers` / `trans_voucher_details`)

| Event | `Vou_Type_Cd` (46) | `Vou_Mode_Cd` (47) | Debit | Credit |
|-------|--------------------|--------------------|-------|--------|
| Deposit / first deposit | `1` Receipt | `1` Cash / `2` Bank | Cash (setting 101) / Bank (setting 102) | Scheme `Prn_Ledger` (else setting 109) |
| Maturity withdrawal | `2` Payment | `1` / `2` | Scheme `Prn_Ledger` | Cash / Bank |
| MIS payout | `2` Payment | `1` Cash / `2` Bank | Scheme `Intt_Ledg` (else setting **110**, system ledger `SYS-TD-INTEREST` *Interest on Term Deposits*) | Cash / Bank |

- Vouchers are created Approved (`Vou_Status_Cd = 2`) and numbered from the configured `voucher_receipt`, `voucher_payment`, or `voucher_journal` series according to voucher type. Tenants without a `voucher_receipt` row use the legacy `receipt` series.
- An opening payment posts together with its voucher. A voucher failure rolls back the immediate opening or leaves a pending payment awaiting approval. An MIS payout requires a successful voucher; a posting failure leaves the payout unpaid.

### Status and closing
- With `FinApprv` enabled, new applications are Entered (group 48, `1`) and their detail is Approval Pending (group 14, `7`). Checker approval sets Approved (`2`) and Active (`1`). With `FinApprv` disabled, creation sets Approved and Active immediately. Deactivation sets only the detail to `2` (Inoperative).
- Use [Term deposit settlement](#term-deposit-settlement) to pay out and close a funded account. The generic Close action requires a zero balance.

---

## 1. DepositProductSchemeList

```
GET /api/DepositProductSchemeList?deposit_type_cd=2
```

The term-deposit settlement menu's read grant also permits this lookup for the product and scheme selector. It does not grant permission to change deposit schemes.

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `deposit_type_cd` | int | Yes for TD | `2` Term Deposit (option group 6) |
| `prod_type_cd` | int | No | Only this product type |
| `is_active` | int | No | `1` active schemes (default), `0` inactive, `-1` all |

### Success `200`

```json
{
  "success": true,
  "message": "Deposit products retrieved successfully",
  "data": [
    { "deposit_type_cd": 2, "deposit_type_desc": "Term Deposit", "opt_grp_id": 6, "prod_type_cd": 1, "prod_type_desc": "Daily Deposit", "schemes": [] },
    {
      "deposit_type_cd": 2,
      "deposit_type_desc": "Term Deposit",
      "opt_grp_id": 6,
      "prod_type_cd": 2,
      "prod_type_desc": "Recurring Deposit",
      "schemes": [
        {
          "scheme_id": 1, "scheme_code": "DS-0003", "scheme_name": "TEST", "roi_percent": 12,
          "intt_type_cd": 1, "intt_type_desc": "Daily Product Basic",
          "intt_payout_cd": 1, "intt_payout_desc": "Monthly",
          "min_balance": null, "withd_allow": true, "max_withd_amt": null, "inop_days": null,
          "field_coll": true, "is_active": true
        }
      ]
    },
    { "deposit_type_cd": 2, "deposit_type_desc": "Term Deposit", "opt_grp_id": 6, "prod_type_cd": 3, "prod_type_desc": "Fixed Deposit", "schemes": [] },
    { "deposit_type_cd": 2, "deposit_type_desc": "Term Deposit", "opt_grp_id": 6, "prod_type_cd": 4, "prod_type_desc": "Reinvestment Deposit", "schemes": [] },
    { "deposit_type_cd": 2, "deposit_type_desc": "Term Deposit", "opt_grp_id": 6, "prod_type_cd": 5, "prod_type_desc": "Monthly Income Scheme", "schemes": [] }
  ]
}
```

---

## 2. DepositAccountList

```
GET /api/DepositAccountList?deposit_type_cd=2
```

The filters are the same as the [savings list](SavingsDepositAccount.md#2-depositaccountlist). Always send `deposit_type_cd=2`, and use `prod_type_cd` (group 6) for the product tabs. `keyword` also matches the TD account number (exact).

### Success `200`: term deposit account object

Same fields as the savings account object, with `sb: null` and a `td` object:

```json
{
  "account_id": 24,
  "appl_no": "DA-2026-00005",
  "appl_date": "09/10/2026",
  "deposit_type_cd": 2,
  "deposit_type_desc": "Term Deposit",
  "scheme_id": 1,
  "scheme_code": "DS-0003",
  "scheme_name": "TEST",
  "prod_type_cd": 2,
  "prod_type_desc": "Recurring Deposit",
  "cust_type_cd": 2,
  "cust_id_primary": 9042,
  "holder_name": "Chitra Sen",
  "op_mode_cd": 1,
  "account_no": 1,
  "full_account_no": "BR0002/DS-0003/00001",
  "start_date": "09/10/2026",
  "current_balance": 1500,
  "sb": null,
  "td": {
    "td_id": 4,
    "start_date": "09/10/2026",
    "account_no": 1,
    "ref_ac_no": null,
    "period_yy": 0,
    "period_mm": 6,
    "period_dd": 0,
    "roi": 12,
    "inst_no": 6,
    "inst_amount": 500,
    "maturity_date": "09/04/2027",
    "maturity_amt": 3105.86,
    "intt_payable_amt": 105.86,
    "matu_ins_cd": 3,
    "matu_ins_desc": "Pay Principal & Interest To Cash",
    "sbcredit_ac_id": null,
    "sbcredit_appl_no": null,
    "sbcredit_account_no": null,
    "tds_deduct": false,
    "current_balance": 1500,
    "created_at": "30/10/2026 16:10:02"
  },
  "is_closed": false,
  "branch_id": 2,
  "branch_code": "BR0002",
  "branch_name": "Salt Lake Branch",
  "status_cd": 1,
  "status_desc": "Active",
  "is_active": true,
  "...": "other account fields as in the savings object"
}
```

| Field | Notes |
|-------|-------|
| `td.current_balance` | Deposits received so far |
| `td.inst_amount × td.inst_no` | Total principal to be deposited |
| `td.maturity_amt` | Amount payable on `maturity_date` (MIS: principal only) |
| `td.intt_payable_amt` | Total interest for the term (MIS: the sum of all payouts) |

---

## 3. DepositAccountView

```
GET /api/DepositAccountView?account_id=24&txn_limit=10
```

Returns the term deposit account object plus `nominees`, `signatories`, `transactions` and `transaction_count` (as for savings; `members` is always empty), and three TD-only keys:

| Key | Type | Content |
|-----|------|---------|
| `rd_schedule` | array | Installments (Daily / Recurring); `[]` for other products. Item shape: [ScheduleList item](#success-200-schedule) |
| `schedule_summary` | object \| null | Totals of `rd_schedule` (`null` when there is no schedule) |
| `mis_payouts` | array | Payouts (MIS); `[]` for other products. Item shape: [PayoutList item](#success-200-payouts) |

```json
{
  "success": true,
  "message": "Deposit account retrieved successfully",
  "data": {
    "account_id": 24,
    "full_account_no": "BR0002/DS-0003/00001",
    "...": "term deposit account object",
    "members": [],
    "nominees": [],
    "signatories": [],
    "transactions": [ "… SavingsTransactionList items …" ],
    "transaction_count": 2,
    "rd_schedule": [ "… 6 installments …" ],
    "schedule_summary": { "total_installments": 6, "paid_installments": 3, "...": "see TermDepositScheduleList" },
    "mis_payouts": []
  }
}
```

---

## 4. DepositAccountAdd

```
POST /api/DepositAccountAdd
```

Account fields (same as savings):

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `appl_date` | date | Yes | Not in the future |
| `scheme_id` | int | Yes | Active TD scheme of the chosen product type |
| `cust_type_cd` | int | Yes | `1` Group, `2` Individual |
| `cust_id_primary` | int | Yes | Group id or member id |
| `op_mode_cd` | int | Yes | Group 9 |
| `prod_type_cd` | int | No (recommended) | Group 6; checked against the scheme |
| `deposit_type_cd` | int | No | `2`; defaults to the scheme's type |
| `appl_no`, `special_catg_cd`, `cust_id_joint1`, `cust_id_joint2`, `holder_name`, `nom_regd`, `fo_id`, `branch_id` | | No | As for savings |
| `status_cd` | int | No | `1` Active (default) or `7` Approval Pending |
| `td` | object | **Yes** | TD details, below |
| `signatories` | array | Required for single mode | Exactly one item with `cust_id`; file-name fields are optional. |

`td` block:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `period_yy` / `period_mm` / `period_dd` | int | At least one > 0 | 0–50 / 0–120 / 0–120. Recurring: `period_dd` must be 0 |
| `inst_amount` | decimal | Yes | > 0. Principal (FD / Reinvestment / MIS) or installment amount (Daily / RD) |
| `start_date` | date | No | Default `appl_date` |
| `inst_no` | int | No | Daily / RD only; default = term days / months |
| `slab_id` | int | With quote token | Selected scheme slab from the calculation |
| `quote_token` | string | With slab ID | Version returned by the calculation |
| `roi` | decimal | No | Legacy field. The backend determines the rate on Add. |
| `account_no` | int | No | 1 – 32767; default next number |
| `ref_ac_no` | string | No | Max 15, unique |
| `matu_ins_cd` | int | No | Group 13 |
| `sbcredit_ac_id` | int | For `matu_ins_cd = 4` | Open savings account of the same customer |
| `tds_deduct` | bool | No | Default `false` |
| `collect_deposit` | bool | No | Collection is mandatory; omit or send `true`. `false` returns `422`. |
| `payment_mode_cd` | int | No | Group 41, `1` Cash (default), `3` Bank Transfer, or `4` S/B Account |
| `utr_no` | string | For mode `3` | Bank transfer reference, up to 25 letters, digits, hyphens, or slashes, beginning with a letter or digit |
| `sbdebit_ac_id` | int | For opening payment mode `4` | Source savings account returned by `TermDepositFundingAccounts` |
| `remarks` | string | No | Max 250; stored on that deposit |

**Recurring deposit, first installment in cash:**

```json
{
  "appl_date": "09/10/2026",
  "prod_type_cd": 2,
  "scheme_id": 1,
  "cust_type_cd": 2,
  "cust_id_primary": 9042,
  "op_mode_cd": 1,
  "signatories": [{ "cust_id": 9042 }],
  "td": {
    "period_mm": 6,
    "inst_amount": 500,
    "matu_ins_cd": 3,
    "collect_deposit": true,
    "payment_mode_cd": 1,
    "remarks": "First installment"
  }
}
```

**Fixed deposit, principal by cheque:**

```json
{
  "appl_date": "30/10/2026",
  "prod_type_cd": 3,
  "scheme_id": 7,
  "cust_type_cd": 2,
  "cust_id_primary": 9043,
  "op_mode_cd": 1,
  "signatories": [{ "cust_id": 9043 }],
  "td": {
    "period_yy": 1, "inst_amount": 50000, "matu_ins_cd": 4, "sbcredit_ac_id": 17,
    "tds_deduct": true, "collect_deposit": true, "payment_mode_cd": 3, "utr_no": "NEFT1234567890"
  }
}
```

**Monthly income scheme:**

```json
{
  "appl_date": "09/10/2026",
  "prod_type_cd": 5,
  "scheme_id": 9,
  "cust_type_cd": 2,
  "cust_id_primary": 9041,
  "op_mode_cd": 1,
  "signatories": [{ "cust_id": 9041 }],
  "td": { "period_yy": 1, "inst_amount": 50000, "collect_deposit": true, "payment_mode_cd": 3, "utr_no": "NEFT1234567890" }
}
```

**Daily deposit (100 per day for 3 months):**

```json
{
  "appl_date": "30/10/2026",
  "prod_type_cd": 1,
  "scheme_id": 8,
  "cust_type_cd": 2,
  "cust_id_primary": 9041,
  "op_mode_cd": 1,
  "signatories": [{ "cust_id": 9041 }],
  "td": { "period_mm": 3, "inst_amount": 100 }
}
```

### Success `201`

```json
{
  "success": true,
  "message": "Deposit account created successfully. Opening deposit: Deposit of 500.00 posted successfully",
  "data": {
    "account_id": 24,
    "full_account_no": "BR0002/DS-0003/00001",
    "prod_type_desc": "Recurring Deposit",
    "current_balance": 500,
    "td": { "...": "TD object" },
    "...": "term deposit account object",
    "opening_transaction": {
      "trans_id": 25,
      "trans_no": "ST-0000004",
      "trans_amount": 500,
      "status_cd": 2,
      "status_desc": "Approved",
      "balance_after": 500,
      "voucher_id": 83,
      "voucher_no": "RCP-00006",
      "voucher_note": null,
      "message": "Deposit of 500.00 posted successfully"
    }
  }
}
```

- The installment schedule / MIS payouts are created in the same request (see View or endpoints 8 / 10).
- `opening_transaction` is present on successful TD creation. If the account is pending, one Deposit Approval action activates it and posts the opening payment. The installment is marked paid when the transaction is posted.

---

## 5. DepositAccountEdit

```
POST /api/DepositAccountEdit
```

Send `account_id` plus only the changed fields; inside `td`, only the sent fields change.

- Changing the start date or period re-derives the slab rate and the installment count unless `roi` / `inst_no` are sent.
- The schedule / payouts are rebuilt automatically when the terms change.
- `td.collect_deposit: true` posts the first deposit if the account still has no transactions.

```json
{ "account_id": 24, "td": { "period_mm": 12, "inst_amount": 1000 } }
```

```json
{ "account_id": 24, "td": { "collect_deposit": true, "payment_mode_cd": 3, "utr_no": "NEFT1234567890" } }
```

Locked fields after transactions → `422` *TD start date, account number, period, rate and amount cannot be changed once transactions exist*.

---

## 6. DepositAccountStatus / 7. DepositAccountClose

Identical to savings: [Status](SavingsDepositAccount.md#6-depositaccountstatus-activate--deactivate), [Close](SavingsDepositAccount.md#7-depositaccountclose).

- `6` Stop Interest blocks MIS payouts; `4` Freezed blocks deposits, withdrawals and payouts.
- Close only after the maturity withdrawal has brought `current_balance` to 0.

---

## 8. TermDepositScheduleList

Installment schedule of a **Daily / Recurring** deposit with its totals.

```
GET /api/TermDepositScheduleList?account_id=24
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `account_id` | int | Yes | Term deposit account (product `1` or `2`) |

```bash
curl -X GET "http://116.193.129.229:8080/api/TermDepositScheduleList?account_id=24" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json"
```

### Success `200`: schedule

```json
{
  "success": true,
  "message": "Installment schedule retrieved successfully",
  "data": {
    "account": {
      "account_id": 24,
      "full_account_no": "BR0002/DS-0003/00001",
      "appl_no": "DA-2026-00005",
      "holder_name": "Chitra Sen",
      "prod_type_cd": 2,
      "prod_type_desc": "Recurring Deposit",
      "scheme_name": "TEST",
      "start_date": "09/10/2026",
      "inst_no": 6,
      "inst_amount": 500,
      "maturity_date": "09/04/2027",
      "maturity_amt": 3105.86,
      "current_balance": 1500,
      "is_closed": false,
      "status_cd": 1,
      "status_desc": "Active"
    },
    "summary": {
      "total_installments": 6,
      "paid_installments": 3,
      "partly_paid_installments": 0,
      "overdue_installments": 0,
      "total_amount": 3000,
      "paid_amount": 1500,
      "balance_amount": 1500,
      "overdue_amount": 0,
      "next_instl_no": 4,
      "next_due_date": "09/01/2027",
      "next_due_amount": 500
    },
    "items": [
      {
        "schedule_id": 1, "account_id": 24, "instl_no": 1, "due_date": "09/10/2026", "instl_amt": 500,
        "paid_date": "09/10/2026", "paid_amount": 500, "balance_amount": 0, "days_overdue": 0, "late_fee": 0,
        "status_cd": 1, "status_desc": "Paid", "created_by": 1, "created_on": "30/10/2026 16:10:02"
      },
      {
        "schedule_id": 4, "account_id": 24, "instl_no": 4, "due_date": "09/01/2027", "instl_amt": 500,
        "paid_date": null, "paid_amount": 0, "balance_amount": 500, "days_overdue": 0, "late_fee": 0,
        "status_cd": 5, "status_desc": "Upcoming", "created_by": 1, "created_on": "30/10/2026 16:10:02"
      }
    ]
  }
}
```

| Field | Notes |
|-------|-------|
| `paid_date` | Effect date of the deposit that completed the installment; `null` until fully paid |
| `balance_amount` | `instl_amt − paid_amount` |
| `days_overdue` | Paid: days paid after the due date. Open: days since the due date (live) |
| `summary.overdue_*` | Open installments whose due date has passed |
| `summary.next_*` | First installment that is not fully paid (`null` when all are paid) |

Errors: `404` account not found; `422` *Schedules apply to term deposit accounts only*, *Installment schedule applies to daily / recurring deposits only*.

---

## 9. TermDepositScheduleSync

Rebuilds the installment schedule or MIS payouts of a term deposit and re-allocates its deposits. Use it once for accounts opened before schedules existed, or as a **Refresh** button. Normal flows sync automatically.

```
POST /api/TermDepositScheduleSync
```

```json
{ "account_id": 25 }
```

### Success `200`

```json
{
  "success": true,
  "message": "Term deposit schedule synced",
  "data": { "account_id": 25, "prod_type_cd": 5, "schedule_count": 0, "schedule_paid": 0, "payout_count": 12, "payout_paid": 0 }
}
```

---

## RD standing-instruction collection

**Basundhara database release:** The [RD schedule migration](../database/migrations/2026_12_15_rd_si_schedule_links.sql) and matching tenant routines are deployed. The matching Laravel build is required. Check `rd_si_collections` in the authenticated [financial-capabilities response](Auth.md#financial-capabilities); a missing value or `false` keeps SI setup, listing and collection unavailable. The backend verifies the selected tenant's routine and schema compatibility. Verify the hosted Laravel build and authenticated portal flow before enabling the page. These APIs do not run a scheduler; an authorized operator initiates collection.

Configure an RD with `td.auto_debit: true` through the existing `DepositAccountAdd` or `DepositAccountEdit` endpoint. This is an explicit mandate opt-in; simply linking an S/B account does not authorize collection. The chosen source is the existing `td.sbcredit_ac_id`, which is also the maturity payout destination. It must be an approved, active, open savings account for the same primary holder and branch, with withdrawals enabled. For a new RD, select maturity instruction `4` and the linked S/B account. On an existing RD, reuse its eligible linked account; confirmed terms may prevent changing the maturity instruction. Omit `td.auto_debit` on later edits to preserve it; send `false` to disable it. `DepositAccountView` returns `td.auto_debit`. Review the maturity instruction before changing its linked account.

### List schedules

```http
GET /api/TermDepositSIMandateList?is_paid=0&from_date=15%2F12%2F2026&to_date=31%2F12%2F2026
```

| Parameter | Description |
| --- | --- |
| `account_id`, `branch_id` | Optional RD account or branch; non-head users are restricted to their branch. |
| `is_paid` | `0` unpaid or partly paid; `1` paid; omit for both. Pending-approval installments remain unpaid. |
| `from_date`, `to_date` | Inclusive due-date range in `dd/mm/yyyy`. Omit to include overdue and upcoming schedules. |
| `keyword` | Account number, application number or holder. |
| `page`, `per_page` | Pagination; default 50, maximum 200. |

`data` contains `schedule_id`, `account_id`, `account_no`, `holder_name`, branch and scheme, `sb_account_id`, `sb_account_no`, `sb_is_active`, `instl_no`, `due_date`, exact decimal-string `instl_amount`, `paid_amount`, `outstanding_amount`, `paid_date`, `days_overdue`, `status_cd` and `status_desc`. `voucher_id`, `voucher_no`, `deposit_trans_id`, `withdrawal_trans_id` and `transaction_status_cd` describe the latest SI attempt; they are null before collection. Transaction status follows option group `48` (`1` Entered / pending approval, `2` Approved / posted, `3` Rejected). `meta.amounts` contains scheduled, paid and outstanding amounts across **all filtered rows before pagination**.

### Collect due installments

```http
POST /api/TermDepositSIMandateCollect
```

```json
{ "si_schedule_id": 123 }
```

For a batch, send `{"si_schedule_ids": [123, 124]}` instead. Supply 1–100 distinct IDs in due order for the same account. Both forms use the authenticated operator and the existing Deposit Account create permission. The routine verifies each schedule's branch, mandate, RD and S/B status, source holder, due date, earlier installments, amount and savings balance inside the transaction. Only a **complete, previously unpaid** installment can be collected; partially paid installments are rejected to preserve the one-voucher-per-installment rule. Future, already paid, pending and otherwise ineligible installments are rejected.

A single response `data` object includes `schedule_id`, `account_id`, `sb_account_id`, `amount` as a decimal string, `deposit_trans_id`, `withdrawal_trans_id`, `status_cd`, `voucher_id` and `voucher_no`. A batch returns `data: {"items": [...], "count": 2}`.

```json
{
  "success": true,
  "message": "Standing-instruction collection submitted",
  "data": {
    "schedule_id": 123,
    "account_id": 25,
    "sb_account_id": 12,
    "amount": "500.00",
    "deposit_trans_id": 801,
    "withdrawal_trans_id": 802,
    "status_cd": 2,
    "voucher_id": 90,
    "voucher_no": "JV-00090"
  }
}
```

 All items share one database transaction: an error rolls back the batch. When checker approval is required, the S/B amount is held and `status_cd` is `1` (Entered); voucher fields are null. Where dual authorization applies, the maker cannot approve their own SI transfer. Decide the **deposit transaction ID** through `SavingsTransactionApprove` or Deposit Approval. Rejection releases the hold; approval posts both legs, updates the schedule and stores its voucher. If posting fails, the transaction remains pending with its existing hold.

On immediate posting, or successful approval, one transfer journal debits the S/B liability GL and credits the RD principal GL. `trans_rd_schedule.Voucher_Id`, `SI_Deposit_Trans_Id` and `SI_Withdrawal_Trans_Id` reference the voucher and two posted transactions. The schedule's paid amount and paid date are recalculated from posted deposits. Existing partially paid or historical schedule rows are not backfilled or rewritten by this release.

`USP_TD_RD_SCHEDULE_LIST` retains the existing data result first but now takes nine arguments. Existing direct database callers must append eight NULL values after the account ID; Laravel clients continue using the existing `TermDepositScheduleList` endpoint. The enhanced contract is enabled for Basundhara only.

---

## 10. TermDepositPayoutList

Lists periodic interest payouts from `trans_mis_payout`. The Cash and S/B tabs use the same endpoint. Basundhara's enhanced filters and totals require the matching Laravel service and 13-argument tenant procedure to be deployed together. Existing callers of the database procedure must append four NULL arguments; Laravel clients use the HTTP contract below. Other tenants keep their existing procedure contract.

```http
GET /api/TermDepositPayoutList?tab_mode_cd=4&is_paid=0&prod_type_cd=5&to_date=14%2F12%2F2026
```

| Query | Type | Description |
| --- | --- | --- |
| `page`, `per_page` | integer | Default 50, maximum 200. |
| `payout_id`, `account_id`, `branch_id` | integer | Optional exact payout, term-deposit account or branch. Branch users are restricted to their branch. |
| `prod_type_cd` | integer | Optional group-6 product filter, such as `5` for MIS or `3` for FD periodic payouts. |
| `is_paid` | boolean | `1` paid, `0` unpaid; omit for both. Unpaid includes due and upcoming rows. |
| `from_date`, `to_date` | date | Inclusive range of scheduled `due_date`. |
| `paid_from_date`, `paid_to_date` | date | Inclusive range of `paid_date`; these filters exclude unpaid rows. |
| `tab_mode_cd` | integer | `1` Cash tab; `4` S/B tab; omit for all. |
| `keyword` (alias `search`) | string | Account number, application number or holder name. |

Dates use `dd/mm/yyyy`. For unpaid payouts, the Cash tab includes all eligible products; the S/B tab includes only term deposits with a valid linked `SBCredit_AcId` for the same holder and branch. An unpaid item may appear in both tabs because a payment method has not yet been recorded. Paid rows appear in the tab matching their posted voucher and S/B transaction. Historical paid rows with an unidentifiable mode are returned only when `tab_mode_cd` is omitted. No missing mode is assumed to be cash.

### Success `200`

```json
{
  "success": true,
  "message": "MIS payouts retrieved successfully",
  "data": [{
    "payout_id": 16,
    "account_id": 25,
    "full_account_no": "MIS-00025",
    "holder_name": "Customer name",
    "prod_type_cd": 5,
    "scheme_name": "Monthly income",
    "principal": 50000,
    "due_date": "09/11/2026",
    "due_amount": 509.59,
    "paid_date": null,
    "paid_at": null,
    "renewal_date": null,
    "term_start_date": "09/10/2026",
    "sb_account_id": 12,
    "sb_account_no": "SB-00012",
    "payment_mode_cd": null,
    "voucher_id": null,
    "voucher_no": null,
    "status_cd": 2,
    "status_desc": "Due",
    "is_payable": true
  }],
  "meta": {
    "total": 12, "page": 1, "per_page": 50, "last_page": 1, "has_more": false,
    "amounts": {"total": "6115.08", "paid": "0.00", "unpaid": "6115.08", "due": "6115.08"}
  }
}
```

The response also includes scheme and branch details, rate, maturity date, `interest_amount` as an exact decimal string, confirmed terms, and paid-by information. `principal` and term details describe the current TD detail; `renewal_date` is the most recent renewal effective on or before the payout due date. `paid_at` is the posting timestamp, while `paid_date` is the payment date. The four decimal-string amounts in `meta.amounts` cover **all matching rows before pagination**. `due` counts unpaid rows due through the database's current date. An empty result has zero amounts.

Select only unpaid rows with `is_payable: true`. S/B posting rechecks the linked account, including its active and approved status, customer, branch and ledger, in the posting transaction. A missing or invalid link is not shown on the S/B tab. Use the existing TD account edit workflow to set an eligible S/B credit account; the payout operation does not change the link.

---

## 11. TermDepositPayoutPay

```http
POST /api/TermDepositPayoutPay
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `payout_id` | integer | One of `payout_id` or `payout_ids` | One scheduled payout. |
| `payout_ids` | integer array | One of `payout_id` or `payout_ids` | 1–200 distinct payouts. Send earlier due installments before later ones for the same account. |
| `paid_date` | date | No | Defaults to today; subject to due date, branch-day, financial-year and backdating rules. |
| `payment_mode_cd` | integer | No | `1` cash (default), `4` linked S/B. Existing single-row modes `2` cheque and `3` bank transfer remain available. |

```json
{ "payout_id": 16, "payment_mode_cd": 1 }
```

```json
{ "payout_ids": [16, 17, 18], "payment_mode_cd": 4, "paid_date": "14/12/2026" }
```

A single payout returns its refreshed row in `data`. A batch returns `data: { "items": [...], "count": 3 }`. Each item has the list fields and its own voucher. All selected rows use the same payment mode and paid date. The whole request succeeds or rolls back: a failed item, invalid link or voucher failure leaves **every selected item unpaid**. A repeat payment is rejected. The caller needs the existing Deposit Account create permission and access to every selected branch record.

For Cash, the payment voucher debits the scheme interest expense GL and credits the cash GL. For S/B, a journal voucher debits the scheme interest expense GL and credits the linked savings scheme GL; a posted savings deposit and both savings balances are updated in the same transaction. Each voucher uses the configured code series. The API returns `422` if an installment is not yet due, an earlier payout remains unpaid, its account or linked S/B account is ineligible, or posting fails; no successful payout is returned without a voucher.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Missing / invalid token |
| `404` | Account, scheme, customer, branch, FO or payout not found |
| `422` | Validation and business rules: product type vs scheme; missing `td` / period / amount; installments for single-deposit products; recurring with days; rate; account / ref no; maturity instruction / SB credit account; edit locks; `sb` sent for a TD; first-deposit rules; schedule / payout rules |
| `500` | Unexpected server error |

---

## Frontend UI/UX Guide

| Item | Value |
|------|-------|
| Menu | Deposits → **Term Deposits**, Deposits → **MIS Payouts** |
| Routes | `/deposits/term`, `/deposits/term/new`, `/deposits/term/{account_id}`, `/deposits/term/{account_id}/edit`, `/deposits/mis-payouts` |
| Lookups | `DepositProductSchemeList?deposit_type_cd=2`, `MemberList?status_cd=1`, `GroupList?status_cd=1`, `StaffList?branch_id=…&status=1`, `ApplOptionsList?opt_grp_id=` 9, 11, 13, 14, 41, `DepositAccountList?deposit_type_cd=1&cust_type_cd=…&member_id=…&is_closed=0` (SB credit account) |

### List page

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Term Deposits                                                     [ + Open term deposit ] │
│ [ All ] [ Daily ] [ Recurring ] [ Fixed ] [ Reinvestment ] [ MIS ]   ← product tabs        │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ 🔍 A/c no, appl no, name, mobile   Scheme ▾  Branch ▾  Status ▾  Open/Closed ▾  Date range │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ A/c no / Appl        │ Holder      │ Scheme · Rate │ Amount        │ Maturity     │ Status │⋮│
│ BR0002/DS-0003/00001 │ Chitra Sen  │ TEST · 12%    │ ₹500 × 6      │ 09-04-2027   │ ●Active│⋮│
│ DA-2026-00005        │ CUST-…0002  │ Recurring     │ Paid ₹1,500   │ ₹3,105.86    │        │ │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- List calls send `deposit_type_cd=2`. The tabs send `prod_type_cd` (group 6) and narrow the Scheme filter to that product's `schemes`.
- **Amount** column: `₹{inst_amount} × {inst_no}` for Daily / RD, else `₹{inst_amount}`, with `td.current_balance` (*Paid*) below it.
- **Maturity** column: `td.maturity_date`, with `td.maturity_amt` below it. Highlight it when the maturity date has passed and the account is open (*Matured – pay out*).
- Row menu ⋮: **View**, **Edit**, **Deposit**, **Activate / Deactivate**, **Close**. When `is_closed`, show only View.

### Open term deposit (stepper)

1. **Product & scheme**: product cards from `DepositProductSchemeList?deposit_type_cd=2` (Daily / Recurring / Fixed / Reinvestment / MIS), then a scheme select limited to that product's `schemes` (name, rate, interest type, payout frequency for MIS). Products without schemes are disabled.
2. **Customer & holders**: same as savings.
3. **Deposit terms**:
   - Start date (default application date).
   - Period: years / months / days. For Recurring, hide days; for Daily, show days.
   - **Amount**: label it *Installment amount* for Daily / RD and *Deposit amount* for the others.
   - Installments (Daily / RD only; placeholder *Auto*).
   - Select an effective rate slab. Call the calculation API once the deposit terms and maturity options are filled. Display its rate, maturity date, principal, interest and payout amounts.
4. **Maturity**: maturity instruction (group 13). For `4` *Pay to SB* (and optionally `1`), show the **SB credit account** select (the customer's open savings accounts). TDS deduct toggle.
5. **Opening payment**: offer Cash, Bank Transfer, or S/B Account. For Bank Transfer, require the UTR number. For S/B Account, show the source savings dropdown with its available balances and require an eligible selection. Send the selected mode and optional remarks. Use `inst_amount` as the read-only payment amount and omit `td.collect_deposit` or send `true`.
6. **Application**: date, application no (*Auto*), field officer, initial status.

Submit → `DepositAccountAdd`. On `201`, show the toast *Term deposit {full_account_no} opened – matures on {maturity_date}*, plus the same opening-deposit banners as savings (pending approval / voucher note). Then open the View page.

### View page

- Header: holder, `full_account_no`, product chip, status chip, **Deposited** (`td.current_balance`) of **Total** (`inst_amount × inst_no`), **Maturity** (`maturity_date` · `maturity_amt`), Closed badge.
- Actions: **Edit**, **Activate / Deactivate**, **Close**, and supported settlement actions. Do not offer `SavingsTransactionAdd` for TD deposit or withdrawal.
- Tabs:
  - **Overview**: scheme, rate, period, installments, interest (`intt_payable_amt`), maturity instruction, SB credit account, TDS, holders, branch, FO.
  - **Installments** (Daily / RD): progress bar `paid_installments / total_installments`; cards for *Next due* (`next_due_date`, `next_due_amount`) and *Overdue* (`overdue_installments`, `overdue_amount`); table from `rd_schedule` with #, due date, amount, paid, paid on, days overdue, and a status chip (Paid green, Partly Paid amber, Overdue red, Due Today blue, Upcoming grey). A **Refresh** link calls `TermDepositScheduleSync`.
  - **Payouts** (MIS): table from `mis_payouts` with due date, amount, status, paid on and voucher no. A **Pay** button appears on the row with `is_payable = true`; other unpaid rows show the reason as a tooltip (*Not due yet* / *Pay earlier payout first*).
  - **Nominees** / **Signatories** / **Transactions**: as for savings.

### Pay MIS payout dialog

- Shows the account, due date and amount (read-only).
- Fields: Paid date (default today, min `due_date`, max today) and Payment mode (Cash or the linked S/B account).
- Submit → `TermDepositPayoutPay`. On success, show the voucher number; a voucher failure rejects the payout. Reload the payouts.

### MIS Payouts screen (branch work list)

- Use `tab_mode_cd=4` for S/B and `tab_mode_cd=1` for Cash. Add product, due-date, paid-date, status, branch and search filters as needed.
- Show due date, customer, account number, current principal, due amount, paid date and timestamp, renewal date, linked S/B account, status and voucher.
- Display totals from `meta.amounts`. Select payable rows and submit their IDs together; refresh the list after success or show the error if the batch rolls back.

### Error mapping

| Message contains | Show at |
|------------------|---------|
| `product type` / `scheme` | Product & scheme step |
| `period` / `Recurring deposit period` | Period fields |
| `Deposit amount` / `installments` | Amount / installments |
| `rate of interest` | Rate |
| `maturity instruction` / `SB credit account` | Maturity step |
| `Opening deposit:` | Collect-now step (toast for branch-day / financial-year messages) |
| `cannot be changed once transactions exist` | Toast + reload |
| `Payout is not due` / `earlier payout` / `already paid` / `deposit amount has not been received` | Pay dialog |
| `Branch day` / `financial year` / `Backdated` | Toast |

### Polish

- Money right-aligned, ₹, 2 decimals. Dates shown as `DD/MM/YYYY`, sent as `DD/MM/YYYY`.
- Branch-bound users get a fixed `branch_id` filter on lists and payouts.
- Always show status as text, not colour only.

---

## TermDepositCalculate

`POST /api/TermDepositCalculate` requires a bearer token and read access to Term Deposits. It performs no account, schedule, ledger or voucher writes. List eligible slabs with `GET /api/DepositSchemeSlabList` using `scheme_id`, `term_cd`, `duration`, `effective_on` (DD/MM/YYYY) and `is_active=1`.

| Field | Required | Accepted values |
|---|---|---|
| `scheme_id`, `slab_id` | Yes | Positive IDs from the current tenant |
| `prod_type_cd` | Yes | Group 6 codes `1` Daily, `2` Recurring, `3` Fixed, `4` Reinvestment, `5` Monthly Income |
| `start_date` | Yes | DD/MM/YYYY, on or before today |
| `tenure`, `term_cd` | Yes | Group 7 codes `1` Days (1–120), `2` Weeks (1–17), `3` Months (1–120), `4` Years (1–50). Recurring accepts months and years. |
| `inst_amount` | Yes | Positive money with up to two decimal places. Send a decimal string. |
| `inst_no` | No | Defaults to calendar term days for Daily, term months for Recurring and 1 for single-deposit products |
| `matu_ins_cd` | No | Group 13 codes `1` renew principal, pay interest. `2` renew principal and interest. `3` pay principal and interest to cash. `4` pay principal and interest to savings. |
| `tds_deduct` | No | Boolean, defaults to `false` |

The example uses illustrative scheme and slab IDs. Codes match the tenant's active application options.

```json
{
  "scheme_id": 25000,
  "prod_type_cd": 3,
  "slab_id": 123,
  "start_date": "24/11/2026",
  "tenure": 5,
  "term_cd": 3,
  "inst_amount": "100000.00",
  "inst_no": null,
  "matu_ins_cd": 4,
  "tds_deduct": false
}
```

A 7% simple Fixed Deposit slab with monthly payouts returns the following amounts.

```json
{
  "success": true,
  "message": "Term deposit calculated successfully",
  "data": {
    "policy_version": 1,
    "scheme_id": 25000,
    "prod_type_cd": 3,
    "slab_id": 123,
    "tenure": 5,
    "term_cd": 3,
    "period_yy": 0,
    "period_mm": 5,
    "period_dd": 0,
    "start_date": "24/11/2026",
    "maturity_date": "24/04/2027",
    "inst_no": 1,
    "inst_amount": "100000.00",
    "matu_ins_cd": 4,
    "tds_deduct": false,
    "amounts_before_tax": true,
    "interest_rate": "7.00",
    "interest_type_cd": 3,
    "interest_type_desc": "Simple",
    "compounding_per_year": 0,
    "interest_payout_cd": 1,
    "interest_payout_desc": "Monthly",
    "principal_amount": "100000.00",
    "total_interest": "2896.00",
    "interest_per_payout": null,
    "scheduled_interest_before_maturity": "2301.00",
    "interest_at_maturity": "595.00",
    "maturity_amount": "100595.00",
    "payout_count": 4,
    "payouts": [
      { "due_date": "24/12/2026", "amount": "575.00" },
      { "due_date": "24/01/2027", "amount": "595.00" },
      { "due_date": "24/02/2027", "amount": "594.00" },
      { "due_date": "24/03/2027", "amount": "537.00" }
    ],
    "quote_token": "<64-character version returned by the server>"
  }
}
```

`interest_per_payout` is the common amount when all earlier payouts are equal. Use `payouts` when the amount varies by period. With no earlier payout, the field is null and `payouts` is empty. `maturity_amount` is principal plus accrued interest remaining at maturity, rounded to the nearest rupee, assuming earlier payouts have been paid and installments are made on schedule. Maturity settlement reconciles against interest actually paid.

### Using the quote at account creation

- Copy `slab_id`, `quote_token`, `period_yy`, `period_mm`, `period_dd` and the other calculation inputs into `DepositAccountAdd`'s `td` object. Send `scheme_id` and `prod_type_cd` at the top level. The account application date must be on or before `td.start_date`. Supply `td.sbcredit_ac_id` for maturity instruction `4`.
- The token is an opaque version of the tenant, normalized inputs, calculation and slab terms. The server compares it with a fresh calculation before opening the account. If the token or slab fails validation, refresh the slab selection and quote before resubmitting.
- Account Add, List and View expose `td.slab_id` and `td.confirmed_terms`. Confirmed terms contain the quote fields except `quote_token` and `payouts`. They preserve exact two-decimal strings. Existing `td.roi`, `td.maturity_amt` and `td.intt_payable_amt` retain their numeric types.
- `TermDepositScheduleList` returns `data.account.confirmed_terms` for Daily and Recurring. `TermDepositScheduleSync` returns `data.confirmed_terms`. `TermDepositPayoutList` and `TermDepositPayoutPay` return `confirmed_terms` and exact `interest_amount` on each payout row. `DepositAccountView` includes those rows under the existing `mis_payouts` key. For long plans, paginate the payout list.
- Older accounts and historical opening balances return null for `confirmed_terms`. Their recorded terms and schedules follow their existing workflow.

For the example quote, send these fields with the existing account and customer fields. Use the token returned by the calculation and the customer's eligible savings account ID.

```json
{
  "appl_date": "24/11/2026",
  "scheme_id": 25000,
  "prod_type_cd": 3,
  "cust_type_cd": 2,
  "cust_id_primary": 9043,
  "op_mode_cd": 1,
  "signatories": [{ "cust_id": 9043 }],
  "td": {
    "start_date": "24/11/2026",
    "period_yy": 0,
    "period_mm": 5,
    "period_dd": 0,
    "inst_amount": "100000.00",
    "inst_no": 1,
    "matu_ins_cd": 4,
    "sbcredit_ac_id": 17,
    "tds_deduct": false,
    "slab_id": 123,
    "quote_token": "<token from the calculation response>"
  }
}
```

| Status | Field / case | Frontend action |
|---|---|---|
| 401 / 403 | Authentication or permission | Sign in or check the Term Deposits menu permission |
| 422 | `scheme_id`, `prod_type_cd` | Select an active scheme for the chosen product. Use a scheme with a supported interest and payout combination. |
| 422 | `slab_id` on quote or `td.slab_id` on Add | Refresh slabs and select one effective on the start date for the selected scheme |
| 422 | `tenure`, `term_cd` | Use a product-supported unit and a duration inside the inclusive slab range |
| 422 | `td.quote_token` | Recalculate when inputs, slab terms or the calculation changed, or when the token is missing or invalid |
| 422 | `inst_no`, `inst_amount`, `matu_ins_cd`, `tds_deduct` | Correct the corresponding input. At Add the input field is prefixed with `td.`. |
| 422 | `td.sbcredit_ac_id` | Select an open savings account of the same customer when required |
| 500 | Calculation or persistence failure | Show the returned error and let the user retry |

### Calculation policy

| Product | Accrual and payout |
|---|---|
| Daily (1) | Each scheduled installment accrues from its due date. Interest is payable at maturity. |
| Recurring (2) | Each monthly installment accrues from its calendar due date. Interest is payable at maturity. |
| Fixed (3) | A single principal earns the scheme's configured simple or compound interest. Group 10 sets the payout frequency (`1` monthly, `2` quarterly, `3` half-yearly, `4` yearly, `5` at maturity by default). Periodic payout requires a simple interest type. |
| Reinvestment (4) | A single principal compounds at the scheme frequency. A basic or simple scheme type defaults to quarterly compounding. Interest is payable at maturity. |
| Monthly Income (5) | A single principal earns simple interest at the configured group 10 payout frequency (monthly by default). |

- Group 12 codes `1`, `2` and `3` use simple interest. Codes `4`, `5`, `6`, `7` compound 12, 4, 2 or 1 times per year. For each installment with `d` days remaining and annual rate as a fraction `r`, simple accrual is `principal × r × d / 365`. Compound accrual is `principal × ((1 + r/f)^(f × d/365) − 1)` with frequency `f`.
- Actual calendar days are counted on a fixed 365-day basis, including February 29 in the numerator when applicable. Add calendar years, then months, then days to the start date. An invalid day in the destination month clamps to the month's last day. Periodic payout and Recurring installment dates each use the original start date as their anchor. The last accrual runs through maturity and can cover a partial payout period.
- Periodic payments use actual-day simple interest with no monthly discount. Each payout equals cumulative interest rounded to the nearest rupee (50 paise rounds up) less previously scheduled interest. At-maturity interest is rounded at the end across all installments. The maturity amount is rounded to the nearest rupee; principal retains its entered paise.
- Quote, account and payout schedule amounts are gross. The periodic payment API posts the stored gross due amount. TDS, when configured for the account, is calculated under the existing settlement rules. Quote amounts exclude future settlement deductions, overdue interest and premature-closure adjustments.
- Recurring dates are start date plus 0, 1, 2, … months. Daily installments default to one per term day, with fewer installments spread across the term. Posted deposits fill earliest unpaid installments. Late or missed deposits update the payment allocation and overdue dates without changing the opening quote or assessing a late fee. At maturity, settlement uses the received principal and prorates quoted interest when it is below the scheduled principal, then subtracts any interest actually paid.

### Calculation cases

All cases use 7% simple interest and show gross amounts.

| Case | Start and tenure | Maturity | Earlier payouts | Total interest | Due at maturity |
|---|---|---|---|---|---|
| Monthly Fixed, 100000.00 | 2026-11-24, 5 months | 2027-04-24 | 575 + 595 + 594 + 537 = 2301 | 2896 | 100595 |
| At-maturity Fixed, 100000.00 | 2026-11-24, 5 months | 2027-04-24 | 0 | 2896 | 102896 |
| Partial monthly Fixed, 100000.00 | 2026-11-24, 45 days | 2027-01-08 | 575 on 2026-12-24 | 863 | 100288 |
| Recurring, 3 × 1000.00 | 2026-08-31, 3 months | 2026-11-30 | 0 | 35 | 3035 |

The last case accrues for 91, 61 and 30 days on installments due August 31, September 30 and October 31.

## Deployment and sources

Apply the [opening payment UTR migration](../database/migrations/2026_12_08_deposit_opening_payment_utr.sql) before deploying the updated savings transaction, voucher, and finance approval routines. Settings group 41 defines the payment modes used across workflows. Deposit opening filters that shared list by account type.

The savings transaction Add routine still takes ten arguments. Its ninth argument accepts text so internal bank-opening calls can supply the UTR alongside the remarks. Other calls pass their existing remarks value.

For S/B-funded opening, apply the [transfer link migration](../database/migrations/2026_12_08_td_opening_savings_transfer.sql) before deploying the savings transaction, voucher, balance, and finance approval routines. The migration links the two transaction IDs. The existing transaction Add and Approve routines keep their argument lists.

Apply [the tenant migration](../database/migrations/2026_11_24_term_deposit_calculation_quote.sql) before deploying the affected routines and application together. The migration adds the nullable JSON calculation record and indexes payouts by account and due date. It requires no data backfill. The 15th argument of `USP_DEPOSIT_ACCOUNT_TD_SAVE` is a JSON context with `slab_id` and `quote_token` for Add. For quote, the account ID is null and the context includes `scheme_id`, `prod_type_cd`, `slab_id` and `term_cd`. Direct callers that have no context must pass null. The service supplies null for historical opening balances. Transaction ownership stays with the caller.

`USP_TD_ACCOUNT_CALCULATE` is the shared opening calculator. It takes scheme, product, slab, unit, start date, years, months, days, installment amount, installment count, maturity instruction and TDS flag, followed by OUT values for quote JSON, error field and error message. Slab List can only filter rates, and Settlement Quote requires an existing account and computes final posting adjustments. Each serves a distinct operation. `USP_DEPOSIT_ACCOUNT_LIST` has two additional trailing parameters for the agent installment list; existing callers must bind `NULL, NULL`, and its first two result sets remain in order. See [the field-agent collection guide](../appapidoc/LoanAndDepositCollections.md) and the [deposit charge band cutover](DepositSlabChargesCutover.md).

- Procedures:
  - `database/procedures/priomicro_basundhara_deposit_account.sql` (account list / add / edit / status / close)
  - `database/procedures/priomicro_basundhara_deposit_account_sb_td.sql` (`USP_DEPOSIT_ACCOUNT_TD_SAVE`, `USP_TD_ACCOUNT_CALCULATE`)
  - `database/procedures/priomicro_basundhara_deposit_account_savings.sql` (`USP_DEPOSIT_PRODUCT_SCHEME_LIST`, `USP_DEPOSIT_ACCOUNT_PRODUCT_CHECK`, `USP_DEPOSIT_ACCOUNT_SB_SYNC`, deposit vouchers)
  - `database/procedures/priomicro_basundhara_deposit_account_term.sql` (`USP_TD_SCHEDULE_SYNC`, `USP_TD_RD_SCHEDULE_LIST`, `USP_TD_MIS_PAYOUT_LIST`, `USP_TD_MIS_PAYOUT_PAY`)
  - `database/procedures/priomicro_basundhara_savings_transaction.sql`
- Services: `app/Services/DepositAccountService.php`, `app/Services/TermDepositService.php`, `app/Services/SavingsTransactionService.php`
- Controllers: `app/Http/Controllers/Api/DepositAccountController.php`, `app/Http/Controllers/Api/TermDepositController.php`, `app/Http/Controllers/Api/SavingsTransactionController.php`

### Creation: single-operation signatory

The shared `POST /api/DepositAccountAdd` endpoint requires `signatories: [{"cust_id": 9041}]` when `op_mode_cd` is `1`; optional `sign_file_nm` and `photo_file_nm` are file names up to 75 characters. Exactly one eligible signatory is saved in the same transaction as the account. Missing or multiple signatories return `422`. The savings minimum-opening-deposit rule does not apply to term deposits.

When changing a joint individual account to single mode, `DepositAccountEdit` retains or adds the primary holder as signatory and deactivates other active signatories in the same transaction. See the [savings edit contract](SavingsDepositAccount.md#5-depositaccountedit) for group selection and refresh details.

**Code ordering:** MIS payouts are ordered by account, scheme, voucher and branch codes, then the existing due-date order. Code comparisons use natural ascending order.

`USP_DEPOSIT_ACCOUNT_SB_SYNC` applies `utf8mb4_unicode_ci` to branch and scheme code fallbacks so account creation works when the routine was created under a different connection collation. Its arguments and result contract are unchanged.

Term deposit account detail uses `Ac_Status_Cd` from option group 14. The account list returns this value as `status_cd`. Application status is stored separately in the header using group 48. The migration copies the existing formatted number and operational status into the latest detail, and clears the header account number. Opening collection keeps its own transaction approval status.

### Transaction links

A term deposit opening funded from savings has a `TD_OPENING` row in
`trans_financial_transaction_link`. `Deposit_Trans_Id` is the TD credit and
`Withdrawal_Trans_Id` is the S/B debit; both reference
`trans_savings_transaction.Sav_Trans_Id`. The link exists before approval,
while the voucher ID is populated on the transaction rows after posting. The
`trans_td_opening_sb_transfer` compatibility view exposes the same two columns
for existing integrations. See the loan servicing guides for the loan link
types.

## Term deposit settlement

**Basundhara integration:** Organization ID is `1`, tenant is `priomicro_basundhara`, and the documented Laravel base URL is `http://116.193.129.229/priosuitelte`. Save, Approve and Post retain their existing argument counts and order. The closing and renewal routines are deployed to the configured tenant; the hosted Laravel controller and authenticated portal flow still require verification. The matching Laravel controller and routines are required to submit renewal requests and free-text closing reasons. `USP_TD_SETTLEMENT_SAVE` retains 21 ordered arguments; argument 6 (`p_reason_cd`) is now `VARCHAR(150)` and accepts legacy numeric codes as text. `USP_TD_SETTLEMENT_LIST` appends `close_reason` to its existing data result.

The Laravel code passed authenticated, disposable testing with the installed quote, voucher and code-series dependencies. Confirm the hosted Laravel build, apply the portal mapper and backend capability patches, and smoke-test the authenticated portal/BFF in staging. The updated portal reads `td_settlement_writes` from [`GET /api/auth/financial-capabilities`](Auth.md#financial-capabilities). The API detects compatible tenants without a per-organization portal setting. The savings capability is independent.

For Basundhara, the normal workflow is Draft (1) → Pending (2) → Settled (5). Laravel approves and posts in the same tenant transaction, through either the settlement action or Deposit Approval. Status 3 is still returned for previously approved, unposted requests. A checker can reject Pending or unposted Approved requests to status 4. The original maker can then recalculate and resubmit.

| Screen action | Request |
| --- | --- |
| Load product and scheme choices | `GET /api/DepositProductSchemeList?deposit_type_cd=2` |
| Search accounts by account number or holder | `GET /api/TdSettlementAccountList?section=settlement&prod_type_cd=3&scheme_id=5&cust_type_cd=2&keyword=FD-0001` |
| Search matured renewals | `GET /api/TdSettlementAccountList?section=renewal` |
| Search closed accounts | `GET /api/TdSettlementAccountList?section=closed` |
| Load the selected account and existing requests | `GET /api/TdSettlementAccountGet?account_id=25` |
| Quote using the server date | `GET /api/TdSettlementCalculate?account_id=25` |
| Quote on a supplied date, optionally with an admin penalty override | `GET /api/TdSettlementCalculate?account_id=25&settlement_date=10%2F12%2F2026&penalty_rate_override=1.25` |
| Save a draft or submit | `POST /api/TdSettlementSave` |
| Approve or reject | `POST /api/TdSettlementApprove` |
| Post a previously approved, unposted request | `POST /api/TdSettlementPost` |

The portal routes are `/api/deposits/fd-settlement/calculate` for Calculate, `/api/deposits/fd-settlement` for Save, and `/api/deposits/fd-settlement/actions` for direct decisions or recovery posting. Deposit Approval can also send `{"item_type":"td_settlement","record_id":123,"approve":true}` through its normal action. The portal Save mapper must forward the Calculate response's `quote_id` as `quote_id` in the Laravel request. The supplied portal ZIP was dropping this field when creating its multipart form.

Pass `section` from the selected tab. `settlement` includes payout instructions 3 and 4, accounts with no instruction, and older Daily or Recurring deposits that still have a recorded renewal instruction. `renewal` includes Fixed, Reinvestment and MIS products with instruction 1 or 2 and defaults to matured accounts. Send `account_status=active,matured` to include upcoming maturities in that tab. The filters run before pagination. `closed` includes physically closed accounts. Omit `section` for the legacy combined search.

For the account picker, `cust_type_cd=1` means Group and `2` means Individual. The optional product, exact scheme, customer type, keyword, and status filters apply before pagination. Existing `scheme_type`, `branch_id`, `page`, and `per_page` filters remain available. Branch users are restricted to their branch.

The settlement account response includes `prod_type_cd`, `prod_type_desc`, `scheme_code`, `maturity_instruction_cd`, `is_renewable`, the recorded period and installments, `confirmed_terms` and `opening_slab`. The slab details describe the current slab record and confirmed terms preserve the opening quote. Historical accounts without a verified opening slab return null.

Display `opening_date`, `maturity_date`, `principal_amount` (scheduled), `current_balance` (funded), `maturity_amount`, `elapsed_days`, `elapsed_months`, and `lock_end_date` from `data.account`. Use `default_settlement_date` for the initial date. `server_datetime` is the tenant database's local date and time (IST in Basundhara). API dates use `dd/mm/yyyy` and date-times use `dd/mm/yyyy HH:mm:ss`. `is_premature`, `within_lock_period`, `eligible`, `restriction`, and the response-level `can_settle_during_lock` and `can_override_penalty_rate` help control the form. The quote and write routines enforce permissions independently.

Calculate derives `settlement_type_cd` when omitted: `2` before maturity, `1` on or after maturity. `settlement_type` further distinguishes `premature`, `maturity`, and `overdue`. Display the backend `warning` and monetary breakdown when premature. An explicitly supplied type must match the chosen date. Send `settlement_type_cd=3` for a renewal on or after maturity. Future dates are rejected by the database. Recalculate when the date or override changes. Use the quote's `settlement_date`, `settlement_type_cd`, `quote_id`, and `net_payable` for submission.

Every successful premature, maturity, overdue, or renewal quote returns `settlement_date`, `quote_id`, `principal_amount`, `interest_amount`, `overdue_interest`, `penalty_amount`, `interest_recovery`, `tds_amount`, `other_deductions`, and `net_payable`. Zero amounts are numeric `0`. An account with incomplete calculation amounts returns a validation error.

`close_reason` is the stored `Close_Reason` text, up to 150 characters. Send it when saving or submitting a settlement or renewal. Existing clients may continue to send numeric `reason_cd` (`1` Customer request, `2` Financial requirement, `3` Other); at least one field is required. If both are sent, `close_reason` takes precedence. Responses include the stored `close_reason` and retain `reason_cd` for recognized numeric codes or exact legacy labels; `reason_cd` is null for other text. Posting preserves custom text on the closure record. No historical records are rewritten. Settlement-list responses omit bank beneficiary details, cheque reference, document name, stored quote ID, update actor and posting actor because this table does not store them. The calculation endpoint still returns a transient quote ID. `penalty_rate_override` is nullable: null means use the configured default. The single-column migration is `database/migrations/2026_12_11_td_penalty_override.sql`.

Settlement posting records a payout to S/B with `Trans_Mode_Cd = 4` (option group 41) and links it to the same journal voucher. Both Cash and S/B payout modes must be active at submission and posting.

`interest_amount` is the term interest due after accounting for interest already paid. `overdue_interest` is a separate amount and adds to the before-deductions subtotal. Display `principal_amount + interest_amount + overdue_interest` as that subtotal and use the server's `net_payable` for the final amount. For a renewal, the amount paid out is `charge_context.payout_amount`; `net_payable` is the total net proceeds before rollover. Overdue quotes include `charge_context.overdue_days`, `overdue_rate` (annual percent), and `overdue_base_amount`.

Interest, overdue interest, recovery, penalty, TDS and net proceeds are rounded to the nearest rupee, with 50 paise rounding up. Funded principal remains exact; any difference between the rounded proceeds and the component amounts is posted to the term-deposit interest expense ledger. For renewal instruction 1, the renewed principal is rounded to the nearest rupee. Existing unposted requests may need to be rejected and recalculated if their quote changes. Confirmed opening terms and paid payouts are not rewritten.

`TdSettlementAccountGet` provides the funded balance and scheduled maturity amount. The authoritative value including interest as of a selected date comes from the read-only `TdSettlementCalculate` call. The screen can request a quote when it opens if it needs the value before the operator presses Calculate.

- Premature interest uses global setting **14**. Mode **1** uses the rate on the lowest-rate active, approved savings account for the same primary holder and branch. It uses the Individual Passbook product for individuals and the Group Savings product for groups. Mode **2** uses the lowest effective active slab rate of the selected term deposit scheme. Mode **3** matches completed days, weeks, calendar months, or years against the effective active slabs for that scheme and takes the lowest matching rate. Rate slabs are effective on the settlement date. A missing rate or unverifiable opening slab returns a validation error.
- Setting **15** gives the default one-time penalty percentage. Calculate interest at the selected annual rate for elapsed days; the penalty is `principal_amount × penalty_rate / 100`, rounded to the nearest rupee. The base is funded principal and excludes interest, recovery, tax and other deductions. The penalty can reduce principal and is not capped by the interest rate. For principal 40,000.00, interest due 31 and a 2% penalty, the penalty is 800 and net payable is 39,231 if no other deductions apply. An admin can supply `penalty_rate_override` from 0 to 100 with up to two decimal places. Send the same override at submission.
- For a premature quote, show `charge_context.interest_method` and `interest_method_desc`, `base_rate` (annual percent), `rate_slab_id`, `savings_rate_account_id`, `penalty_rate`, `penalty_base_amount` and `penalty_basis` (`principal`). `applied_slab` provides the selected slab and its rate, duration and effective dates for methods 2 and 3; for method 1 it is null and `savings_rate_account_id` identifies the source account. `opening_slab_id` identifies the original slab used for lock restrictions and may differ from the interest slab. `effective_rate` is null because a one-time percentage of principal cannot be represented as an annual interest rate reduction. `default_penalty_rate`, `penalty_rate_override` and lock details remain in `charge_context`.
- The database may return numeric values in `charge_context` as decimal or integer strings (for example, `"interest_method":"2"` and `"base_rate":"5.50"`); parse them as numbers for display. `applied_slab` numeric fields and the top-level amounts are numeric. Labels must say the penalty is a one-time percentage, not an annual rate.
- Previously calculated premature quotes and unposted requests must be recalculated under this policy. Reject an approved or pending request that fails the quote check, then calculate and submit again; never reuse its former amount or quote ID.
- Before the opening slab’s lock end date, staff can calculate and submit at the default rate. Only an admin can post and close the account. A request with a penalty override needs an admin to submit and an admin to post. An active admin can approve and post their own settlement even when dual authorization is enabled. The request must be approved before posting. Self-rejection remains subject to the maker-checker rule.
- On maturity, the existing maturity interest and paid-interest reconciliation apply. After maturity, setting **13** adds simple annual interest on the maturity amount for actual overdue days ÷ 365. The base is prorated for partially funded installment accounts. The maturity quote's `charge_context` shows `overdue_days`, `overdue_rate`, and `overdue_base_amount`.

To manage settlement policy, use [Global Settings](GlobalSettings.md#update-a-value). When method 3 returns **No effective interest slab matches the premature settlement policy**, check the scheme with `GET /api/DepositSchemeSlabList?scheme_id=5&is_active=1`. Use the [interest chart APIs](DepositSchemeSlab.md) to enter approved slab rates for uncovered terms, or select method 2 with `POST /api/GlobalSettingsUpdate` and `{"id":14,"value":2}`.

Example submit payload (use values returned by Calculate):

```json
{
  "account_id": 25,
  "status_cd": 2,
  "settlement_type_cd": 2,
  "settlement_date": "10/12/2026",
  "close_reason": "Customer requested maturity payout",
  "pay_mode_cd": 1,
  "quote_id": "<quote_id from Calculate>",
  "net_payable": "5012.00"
}
```

Basundhara accepts Cash (1) and S/B account (4). Bank-transfer payout remains unavailable pending the recipient and transfer-reference storage contract. Omit beneficiary account details, cheque reference and document fields. An authorized backend penalty override is stored in `Penalty_Rate_Override`; the supplied portal currently hides override submission. Use `status_cd=1` for a draft. Only the original maker may edit a draft or rejected request. For a savings payout, send `sb_account_id` for an active, approved, open account of the same primary holder and branch.

Approve with `{"settlement_id":123,"approve":true}`. On Basundhara, HTTP `200` returns `status_cd: 5`, `receipt_no`, `voucher_id`, and `voucher_no`. Refresh the request and offer its receipt. Do not call Post after a successful approval. Use `{"settlement_id":123}` with Post only when the current status is `3`.

Reject with `{"settlement_id":123,"approve":false,"remarks":"Please refresh the quote."}`. Rejection returns status `4` without posting. For a posting failure during approval, the database rolls back the decision, voucher and closure, leaving the request pending. An amount change returns a validation error. Reject, recalculate, and resubmit before retrying. At posting, the procedure compares all saved monetary components with a fresh calculation. The original quote ID is checked at submission but is not stored.

### Renew at maturity

For an eligible Fixed, Reinvestment or MIS account with maturity instruction `1` or `2`, calculate with `settlement_type_cd=3` on or after maturity. Use the returned `settlement_date`, `quote_id` and `net_payable` in `TdSettlementSave`, together with `settlement_type_cd: 3`, `status_cd: 2` and `close_reason` (or the legacy `reason_cd`). Display `charge_context.renewal_amount`, `charge_context.payout_amount`, and `charge_context.renewal_terms` from the quote. With instruction `1`, the principal is renewed and remaining proceeds are paid out; with instruction `2`, net proceeds are renewed. A zero payout must omit `pay_mode_cd` and `sb_account_id`. For a positive payout send Cash (`pay_mode_cd: 1`) or S/B (`pay_mode_cd: 4` plus `sb_account_id`). The database validates the quote, amount, eligible account, payment mode and branch again when posting.

Example renewal submission when the quote has no payout:

```json
{
  "account_id": 25,
  "status_cd": 2,
  "settlement_type_cd": 3,
  "settlement_date": "14/12/2026",
  "close_reason": "Renew for the same term",
  "quote_id": "<quote_id from renewal Calculate>",
  "net_payable": "<net_payable from renewal Calculate>"
}
```

For a positive S/B payout, add `"pay_mode_cd": 4` and `"sb_account_id": <selected account id>`; for cash add `"pay_mode_cd": 1` instead. Bank transfer is not supported for renewal payouts. Always send the actual values from the latest quote.

The normal Deposit Approval action or `TdSettlementApprove` posts the renewal atomically. A successful response has status `5`, a voucher ID and number, and `renewal_id`; refresh the settlement and account. A failed voucher or transaction leaves the request pending and does not create a renewed term. Renewal requires active option group 14 code 4 to be labelled Closed; it is checked before posting. Renewal is unavailable for Daily and Recurring deposits. Resolve all pending TD transactions first.

| Stage | Table | Records and dates |
| --- | --- | --- |
| Save or submit | `trans_td_settlement` | One draft or pending request; `Settlement_Date` is the chosen effective date. No posting rows exist yet. |
| Post closure | `trans_savings_transaction` | One TD principal withdrawal (`Trans_Type_Cd=2`), linked to the voucher. `Trans_Date` is posting day and `Effect_Date` is `Settlement_Date`. An S/B payout adds a separate S/B deposit for the net proceeds. |
| Post renewal | `trans_savings_transaction` | A TD withdrawal for old principal and a TD deposit for the renewed amount, both transfer mode `4` and linked to the same voucher. An S/B payout adds a third transaction. All three use the posting day as `Trans_Date` and the selected renewal date as `Effect_Date`. |
| Post renewal | `mst_deposit_account_td` | The old detail is retained with `Ac_Status_Cd = 4` (Closed), zero balance and a cleared account-number field. A new detail under the same `Account_Id` retains the account number and prior operational status and stores the renewal date, terms and balance. |
| Post renewal | `trans_renewed_td_ac` | One renewal audit row with posting date, effective date, amount, rate, maturity date and voucher. |
| Post renewal | `trans_mis_payout` | Existing paid rows remain; applicable new periodic payout rows are created from the renewed terms. Unpaid old rows are replaced. Products without periodic payout do not receive rows. |

Closure also records `mst_deposit_account_close`, the account closing date and its voucher. The TD withdrawal records principal; interest and deductions are represented by the settlement and voucher, rather than added to the TD principal balance. Cash and S/B vouchers are posted only on successful approval. No posting rows are created by a draft, rejection or failed posting.

The tenant routines `USP_TD_SETTLEMENT_ACCOUNT_LIST` append product, scheme, and customer-type filters. `USP_TD_SETTLEMENT_CALC` appends authenticated user ID and penalty rate override. `USP_TD_SETTLEMENT_SAVE` appends the override. The internal `USP_TD_SETTLEMENT_QUOTE` takes actor, override, and the posting flag after date, followed by its existing outputs. `USP_TD_SETTLEMENT_APPROVE` and `USP_TD_SETTLEMENT_POST` retain their argument lists. Existing result sets retain their order and the quote adds fields. Deployment must coordinate those definitions with the Laravel bindings. `TD_SETTLEMENT_POLICY_TENANTS` controls the new bindings and defaults to the configured Basundhara rollout. Other tenants continue using the legacy contracts. Review unposted requests before enabling another tenant because older quotes must be refreshed.
