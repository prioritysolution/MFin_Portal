# Loan application entry mode: deployment note

The updated API contract now grants Loan Applications Read access to `SavingsEntryOptions`, shares settings 21 and 22 with loan entry, and enforces the allowed mode for new Basundhara applications. Deploy the corresponding Laravel changes before relying on the portal controls.

The portal needs the existing Global Settings 21 (allowed entry mode) and 22 (default entry tab) to control individual and group loan applications as well as savings entry.

`GET /api/SavingsEntryOptions` permits users with `/los/applications` Read access. It returns `allowed_entry_mode`, `allowed_entry_tabs`, `default_entry_tab`, and `show_entry_tabs` with the existing meanings: 1 individual, 2 group, 3 both. This does not grant savings transaction access.

When both modes are enabled, the configured default is used. When only one mode is enabled, it is the default and `show_entry_tabs` is false. Setting 22 is retained when switching to a single mode. The creation APIs enforce the allowed mode, while matching requests for previously saved group batches can still be replayed.

The portal must preserve existing application drafts and allow users to resolve any draft whose mode is no longer enabled, rather than silently changing or discarding it. Existing applications should remain viewable and editable according to their normal permissions.
