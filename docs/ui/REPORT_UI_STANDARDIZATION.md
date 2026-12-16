# Report UI standardization

## Scope

The Group Register, Group Member, New Customer, Savings Collection, Loan Collection and Collection Summary pages use the shared report layout. Specialized MIS dashboards, accounting statements and other modules retain their existing layouts and have not been individually verified as part of this change.

## Components and behavior

`ReportUi` supplies the compact heading, informational banner, collapsible mobile filter panel and results shell. The screens continue to use `FilterPanel`, the existing date and lookup controls, `DataTable`, `Select`, `Button`, `Alert`, and the existing authenticated BFF and export workflow. Report-specific filters, columns and permissions remain in their feature modules.

The results shell groups the record count, refresh, export scope and format controls together. Rows per request can be changed to 10, 25, 50 or 100. Previous/next controls navigate the loaded rows and request the next server page when necessary. Incremental scrolling and the Load more control also fetch server pages; they do not fetch the entire report for display. Current-page exports continue to use the visible page. Full exports retain the queued workflow and documented direct-download fallback.

The report table uses a compact contrasting header and hover treatment. Group status uses the existing badge component. Historical and financial interpretation notices remain visible where relevant. Export status continues to show actual backend state; stopping checks does not cancel the backend job.

## Verification and remaining work

No page is marked visually verified by this document. Desktop, tablet, mobile, light and dark mode layouts require interactive review in the running application. Filter, reset, scrolling, exports and queued worker behavior require an authenticated tenant and a deployed backend; these scenarios have not been verified here. The project does not allow opening a browser autonomously.

The production build was attempted but could not fetch Geist and Geist Mono from Google Fonts in the execution environment. The repository-wide lint run failed with 207 errors and 101 warnings across the project. Targeted lint passed for the new `ReportUi` and table types; the broader report-file lint still reports existing effect-related errors in the report views, export controls, and shared table. Typecheck reported a `CheckboxField` disabled-prop error in the deposit account form outside this report change. The UI/UX lookup script could not run because Python was unavailable.

Other compatible report modules still require individual assessment and, where appropriate, migration to the shared layout. Specialized reports should not be moved without preserving their individual behavior.
