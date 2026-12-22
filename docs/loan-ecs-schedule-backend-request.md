# Loan application: ECS and tentative visit date

The updated individual and group API contracts support `ecs_mode` and `tentative_visit_date` on each individual application. Group batches send them inside each `members[]` item. Deploy the matching Laravel and database changes before using the portal controls.

`ecs_mode` records a preference only. It does not create a mandate, verify an account, record consent or authorize a debit. Omitted or null values on add mean off; on edit omission preserves the saved value and false or null turns it off.

`tentative_visit_date` uses DD/MM/YYYY. On add, omission or null leaves the preference unset; on edit omission preserves it and null clears it before the first inspection. A changed date must be on or after the application date and within setting 19 when configured. An unchanged date remains valid after the setting changes. Return both fields on create, list, detail, batch replay and recovery, and include them in the batch idempotency comparison.

The first inspection inherits the saved tentative date when no schedule is explicitly sent. Subsequent inspections use the calculated default. After an inspection exists, reschedule it using inspection edit and retain the original application preference. Ensure this inheritance works even if setting 19 was reduced after the tentative date was saved.

Project address support requires the documented project address column and procedure/Laravel bindings. `MemberLocationList` must permit the loan application read grant for the selected member and active filter. Nested individual/group creation and project add/edit accept `member_loc_id` and matching `add_type_cd`, return the saved address snapshot and type, and reject inactive or unauthorized locations.
