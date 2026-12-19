# Global Settings API

The Global Settings screen uses `mst_settings_global` in the authenticated tenant. It is separate from [General Settings](GeneralSettings.md), which uses `mst_settings_general`. Requests require a bearer token and an active `/master/global-settings` menu grant.

## List

`GET /api/GlobalSettingsList` requires read permission. It returns every existing row in the authenticated tenant's `mst_settings_global`, in ascending ID order. Rows added to the table appear on the next request without an API or procedure change. This includes internal ledger and financial mappings; displaying a row does not make it editable through this API.

```json
{"success":true,"message":"Global settings retrieved successfully","data":[{"id":2,"purpose":"Maximum Backdate Days","value":0},{"id":10,"purpose":"Re-KYC After Days","value":365}]}
```

Basundhara loan KYC temporarily ignores setting 10, `Re-KYC After Days`; loan lookup, application, eligibility and sanction still require an active, verified, unexpired KYC document. The setting value is unchanged and may be used by other modules.

## Default language dropdown

`GET /api/GlobalSettingsLanguages` requires Global Settings read permission and returns fixed supported choices:

```json
{"success":true,"message":"Languages retrieved successfully","data":[{"value":1,"code":"EN","name":"English"},{"value":2,"code":"BN","name":"Bengali"},{"value":3,"code":"HI","name":"Hindi"},{"value":4,"code":"OR","name":"Odia"}]}
```

Use `value` as the dropdown value, then call `GlobalSettingsUpdate` with `{"id":1,"value":2}` to select Bengali. Other values for setting 1 return 422. The [MenuTree API](MenuTree.md) uses the saved tenant default when its language is omitted. The frontend must implement its own language selection and translations for the rest of the application; this API does not translate the entire interface.

## Update a value

`POST /api/GlobalSettingsUpdate` requires edit permission and a head-office user. Send an ID from 1–9 or 13–16 and its new integer value.

```json
{"id":2,"value":30}
```

The response is the updated `{id, purpose, value}` row. IDs and purposes cannot be changed or added through this API. Missing IDs return 404; invalid values return 422. Only an actual value change generates an audit record, within the tenant transaction.

Values must be non-negative signed 32-bit integers. Group member limits (IDs 3 and 4) must be at most 127; when both limits are nonzero, minimum must not exceed maximum. Share face value (ID 5) must be greater than zero. When the maximum shares per holder (ID 7) is nonzero, it must be at least the minimum shares per subscription (ID 6). Zero means no maximum for group size and share holdings in the existing consuming routines. See those modules for their other rules.

| Settlement ID | Setting | Valid values |
| --- | --- | --- |
| 13 | Annual overdue interest rate | Integer percentage from 0 to 100 |
| 14 | Premature interest method | `1` Savings rate, `2` lowest effective TD scheme rate, `3` applicable elapsed-tenure slab rate |
| 15 | Default premature penalty | One-time percentage from 0 to 100 of funded principal |
| 16 | Allow savings closure-period interest | `0` No; `1` Yes. When enabled, use the savings account's recorded interest rate. |

Setting 16 applies to the Basundhara S/B closure workflow and defaults to No (`0`). No allows eligible accounts to close with zero final interest. Yes uses the recorded savings account rate for the quote and permits the operator to enter an adjusted amount. See [S/B closure](SavingsDepositAccount.md#7-depositaccountclose).

For the portal, `POST /api/master/global-settings` forwards `{"id":16,"value":1}` for Yes and `{"id":16,"value":0}` for No. Older portal versions return “This setting is read-only” before the request reaches Laravel. Apply the [portal patch](../mfin-portal-global-settings-16.patch) from the portal repository root to update the request validator and Yes/No control.

To select the lowest effective TD scheme rate, send `{"id":14,"value":2}` to `POST /api/GlobalSettingsUpdate`. Use `GET /api/GlobalSettingsList` to refresh the saved values. Other settings outside the editable IDs, including ledger mappings, remain read-only in this API. These settings govern new settlement calculations. Recalculate an unposted quote after changing the policy. See [Term deposit settlement](TermDepositAccount.md#term-deposit-settlement).

**Security policy:** IDs 8 and 9 are values in this table, but login attempts and password expiry are currently controlled by `mst_security_policy` and the [Security Policy API](SecurityPolicy.md). Updating global IDs 8 or 9 does not update or enforce that separate policy. The saved language is used as the default by MenuTree; other frontend translation behavior is separate.

## Database contracts

`USP_GLOBAL_SETTINGS_LIST()` returns one result set containing `id`, `purpose`, `value`. `USP_GLOBAL_SETTINGS_UPDATE(id, value)` returns one status row; on success it includes `id`, `purpose`, `value`, `old_value` and `message`. Both operations are in `database/procedures/priomicro_basundhara_global.sql`. The existing general-settings procedures target a different table and cannot satisfy these operations. Runtime calls use the tenant connection and bound parameters. Setting 16 requires the reviewed `2026_12_15_sb_closure_interest_setting.sql` data migration.

The module SQL file also contains unrelated routines and an `INSERT`; deploy only the affected routine definitions. Existing settings take effect only where their consuming modules already use them; this API does not change those modules.
