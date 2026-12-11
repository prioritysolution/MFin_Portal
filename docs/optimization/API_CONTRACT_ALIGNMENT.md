# API contract alignment

The [current Phase 04 status matrix](PHASE_04_BACKEND_INTEGRATION.md) is the source of truth for frontend integration and outstanding verification. The source-derived contracts are [here](../../backend-contracts/FRONTEND_OPTIMIZED_API_CONTRACTS.md); tenant capability evidence is [here](../../backend-contracts/FRONTEND_API_CAPABILITIES.json).

Exact requests use `exact_code` or `exact_account_no` with `match_mode=exact` only after a server-controlled tenant capability check. Unknown capabilities use the legacy keyword path. KYC counts and category-ID filtering are similarly guarded. Browser-supplied tenant or capability settings are not trusted. A 500 or 503 response remains an error, never proof that a record does not exist. Optimized capabilities are not enabled by default.
