# Phase 04 current status

The contract exports are in `backend-contracts/`. Their 12 matching procedure signatures do not verify tenant procedure behavior or authenticated API access. `MFIN_VERIFIED_API_CAPABILITIES` remains server-only and disabled by default; enable a capability only for a verified backend URL and authenticated organization. No live financial writes were performed.

| Area | Source status | Verification remaining |
| --- | --- | --- |
| Member, group, opening customer and savings customer exact lookup | Guarded exact parameters, legacy fallback, incomplete and ambiguous results | Authenticated tenant and branch tests; UI hook tests |
| Deposit customer lookup | Guarded exact request, bounded pagination and exclusions | Live contracts, filter and exclusion scenarios |
| DepositAccountList | Guarded exact parameter forwarding; search adapter accepts exact input | Complete consumer adoption and live verification |
| Customer pagination | Existing paginated BFF response and legacy array compatibility | Live paging and selection |
| KYC counts | Guarded aggregate counts, fallback probes and retryable unavailable state | Component tests for errors, filter changes and mutation revalidation; live access |
| GL opening | Existing full dataset calculation; capped incomplete loads fail; drafts retained per branch/year in memory | Component and authenticated tests for draft reconciliation, failure and scope changes |
| Account ledger category | Server guard and capability-aware paginated path; legacy fallback | BFF and UI regression tests, live verification |
| Master summaries and GL workspace | Not implemented | Separate future work; outside this focused change |

Drafts are in-memory only. A conflicting missing ledger on refresh blocks the workspace and retains the draft. No browser or authenticated integration verification was performed. Phase 02, 03 and 04 mocked tests and static checks are reported in the accompanying response; tests do not establish operational financial correctness.
