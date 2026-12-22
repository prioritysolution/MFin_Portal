# Global Settings API

The Global Settings screen uses the authenticated tenant's `mst_settings_global`. It is separate from General Settings and its `mst_settings_general` table. The browser uses `GET|POST /api/master/global-settings`; the BFF forwards requests with the authenticated Laravel session.

| Action | Laravel endpoint | Requirement |
| --- | --- | --- |
| List all rows in ascending ID order | `GET /api/GlobalSettingsList` | Global Settings read grant |
| List supported languages | `GET /api/GlobalSettingsLanguages` | Global Settings read grant |
| Update one existing value | `POST /api/GlobalSettingsUpdate` | Global Settings edit grant and head-office user |

The list includes internal and ledger mappings. Their presence does not make them editable. Supported update IDs are 1–9, 13–16 and 19; all other rows are read-only. The request and response use `{ "id": 19, "value": 5 }` and `{ "id": 19, "purpose": "...", "value": 5 }`, respectively. Laravel checks the active grant, missing IDs, value constraints and audit rules. Updates are individual transactions; saving multiple values can therefore partially succeed.

Values must be non-negative signed 32-bit integers. IDs 3 and 4 cannot exceed 127; nonzero group limits must be ordered. ID 5 must be positive, and a nonzero ID 7 must be at least ID 6. IDs 13 and 15 accept integer percentages from 0 to 100. ID 14 accepts 1, 2 or 3 for the premature interest method; ID 16 accepts 0 or 1 for savings closure-period interest.

ID 1 uses the language choices returned by the languages endpoint: 1 English, 2 Bengali, 3 Hindi and 4 Odia. MenuTree uses the saved tenant default when its language is omitted. Other interface translations and language selection remain a frontend concern.

ID 19 sets the maximum field-verification offset in calendar days from the application date. Zero means the application date. Changes apply to new quotes and visit schedules; previously saved visit dates remain unchanged.

IDs 8 and 9 do not control the separately managed security policy. Basundhara loan KYC currently ignores the age limit in ID 10, but still requires an active, verified, unexpired KYC document.

## Backend deployment

Deploy the updated `USP_GLOBAL_SETTINGS_LIST` and `USP_GLOBAL_SETTINGS_UPDATE` definitions and Laravel bindings for the tenant connection. Setting 16 requires the reviewed `2026_12_15_sb_closure_interest_setting.sql` migration. Deploy only the affected routines from any shared SQL file; it may contain unrelated routines or inserts. Confirm the required menu grants and head-office authorization on Laravel. Do not create a separate global-settings configuration table for this contract.
