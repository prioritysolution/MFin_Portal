# Virtual bank confidential data: backend change request

Historical change request: the supplied revised backend contract now specifies `POST /api/VirtualBankConfigReveal`, and the frontend has been updated for it. The backend application, guard migration and routines must be deployed together before relying on this protection. The remaining text records the original requirements and is not the authoritative API contract.

## Current exposure

`VirtualBankConfigEditDetails` currently returns `secret_id`, `hex_key`, and `hex_iv_key` to the browser when a user opens Edit. The configuration list also supplies account and integration fields to the browser. Masking values on the screen alone does not protect them. Agree which fields are confidential (at minimum the three secrets; confirm whether account number, CIF, tender ID, maker/checker/client IDs, UPI ID and QR are also included), and remove those values from all ordinary list, edit-details and QR responses for users who have not passed verification. Return presence flags or a deliberately masked account suffix where needed. Check every other API and log for equivalent exposure.

## Protected reveal operation

Provide an authenticated POST operation taking the configuration ID and the **current signed-in user's password** in the request body. Verify the existing password hash server-side using the application's authentication mechanism, and independently enforce the configuration's menu permission, head-office/branch scope, and record access before returning data. Never accept a user ID or access decision from the client. Return only the agreed confidential fields for that one configuration after successful verification, with `Cache-Control: private, no-store`. Do not put the password or secrets in URLs, logs, audit payloads, or error messages. Audit the user, configuration, time and outcome without sensitive values.

Track consecutive incorrect passwords server-side for the authenticated session or token, atomically across requests and application instances; do not allow closing the dialog, refreshing, or switching records to reset the count. Reset the counter on successful verification. On the first and second incorrect passwords return a distinct error and remaining attempts. On the third, atomically invalidate the current backend token/session and return a distinct `session_revoked` result; the BFF can then clear its session and redirect to login. An invalid session, permission error, network failure or server error must not be reported as an incorrect password. Apply appropriate server-side rate limiting as well.

Suggested response shapes, subject to agreement:

```json
{ "success": true, "data": { "secret_id": "...", "hex_key": "...", "hex_iv_key": "..." } }
```

```json
{ "success": false, "code": "incorrect_password", "attempts_remaining": 2 }
```

```json
{ "success": false, "code": "session_revoked", "attempts_remaining": 0 }
```

Agree the route, HTTP statuses, complete field list, counter scope and session invalidation behavior with the frontend developer. Session revocation must remain effective even if the browser never receives the final response.

## Editing and rollout

Edit must work without returning existing secrets: blank means unchanged, an explicit clear action sends `null`, and a new value replaces the old one. Coordinate the response and save contract with the frontend before deploying: the existing edit screen currently expects plaintext secret fields. If other fields become confidential, their edit behavior must likewise avoid sending hidden values back as accidental clears. Apply these changes to the Laravel API itself, not just the Next.js BFF, so a direct API request cannot bypass verification.

After the agreed backend contract is available, implement the BFF proxy and localized reveal dialog, clear revealed values when the view closes, and clear the BFF session on the revoked-session response. Verify successful reveal, two failed attempts, third-attempt revocation, refresh/concurrent attempts, authorization, edit preservation, and direct API bypasses against an isolated authenticated environment.
