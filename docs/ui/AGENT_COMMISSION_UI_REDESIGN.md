# Agent commission UI redesign

## Scope and routes

`AgentCommissionView` provides the listing and URL-backed filters and pagination. The dedicated edit screen is `AgentCommissionEditPage`, exposed at `/master/agenttargetandincentive/[id]/edit` and `/master/agent-commission-setup/[id]/edit`. The legacy path continues to use the documented commission menu grant. Direct record loading uses the existing list endpoint with `setup_id`; saves use the existing edit endpoint through the authenticated BFF.

The previous modal remains in the workspace until the dedicated page receives interactive verification. It is no longer opened by the listing. Shared `PageHeader`, `FilterPanel`, `DataTable`, `Card`, `Switch`, `DateField`, `SelectField`, `TextField`, alerts and toasts are reused.

Filtering is applied only after all setup rows are available. Already-complete data is reused; otherwise pages are fetched when filtering is requested. Search and filters are kept in the URL and passed to the edit screen so returning preserves listing state. The backend remains authoritative for permissions and active figure codes.

## Validation and display

The existing non-negative decimal limits and API payload fields remain unchanged. The display uses Indian digit grouping and adds `%` for the documented percentage code. It does not assign a currency symbol to fixed values or targets because the API does not identify their units. The threshold is a read-only ratio of the entered figures, hidden when the target is zero; it does not alter the saved configuration.

The edit page warns for unsaved changes on its Back action, internal links, browser back and page unload. Browser navigation behavior and screen-reader behavior require interactive verification. Nullable historical applicability is left unset until the operator chooses a value.

## Verification and blockers

No responsive, light/dark, or live API verification has been performed. The project instructions prohibit opening a browser autonomously; verify the listing and direct edit route with an authorized tenant, including browser back, denied permissions, save failure, both figure types and nullable historical values before considering the redesign complete.

The focused commission lint check passed. The validation tests in `tests/agent-commission-validation.test.ts` passed for fixed and percentage types, independent flags, zero, limits, malformed decimals, invalid dates and nullable historical values. They do not exercise the backend or browser.

The build was attempted but failed because the execution environment could not fetch Geist fonts from Google Fonts. Repository-wide lint failed with existing errors in unrelated modules. Initial typecheck overlapped with Next.js regenerating `.next/types`; a later isolated typecheck found the existing `CheckboxField` disabled-prop error in `DepositAccountTermDetails.tsx`.
