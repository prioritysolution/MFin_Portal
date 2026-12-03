# PrioSuite LTE — Centralized Loading System

## Loading Policy

Skeleton loading is the primary loading system across PrioSuite LTE. The animated PrioSuite brand loader (`/PrioSuite_Transparent_Logo.gif`) is reserved strictly for genuine application startup and major post-authentication workspace shell transitions.

| Context | Loading Pattern | Component / Mechanism |
| --- | --- | --- |
| Cold app startup / pre-locale boot | Borderless fullscreen branded loader | `src/app/loading.tsx` -> `BrandLoaderBase` |
| Locale / auth-to-app shell transition | Borderless fullscreen branded loader | `src/app/[locale]/loading.tsx` -> `BrandLoader` |
| Authenticated login credential check | Button spinner + disabled state only | `LoginForm` (`Loader2` + `t("signingIn")`) |
| Post-auth workspace transition (`> 350ms`) | Delayed fullscreen branded overlay | `LoginForm` (`BrandLoader variant="overlay" delayMs={350}`) |
| Route navigation inside `(app)` | Path-aware skeleton (Header/Sidebar/Footer stay mounted) | `src/app/[locale]/(app)/loading.tsx` -> `AppRouteLoading` |
| Bespoke route sub-pages | Dedicated layout-matched skeletons | e.g. `DepositAccountDetailSkeleton`, `edit/loading.tsx` |
| Client-side initial page/tab data load | Skeleton-only `LoadingState` (`form` / `list` / `dashboard`) | `src/components/shared/LoadingState.tsx` |
| Initial table fetch (`data.length === 0`) | Table skeleton preserving heading/toolbar | `DataTable` -> `DataTableSkeleton` |
| Filtering, pagination, table refresh | Existing rows retained + subtle top progress bar | `DataTable` (`.animate-table-progress`) |
| Save, update, delete, approval, voucher post | Inline button spinner + `aria-busy` | `Button` (`loading` prop) |
| Report generation & exports | Action button `loading` state / progress | Feature action `Button` |
| Sidebar menu load | Sidebar navigation skeleton | `Sidebar` -> `SidebarNavSkeleton` |
| Background polling / secondary requests | Silent (no fullscreen loader) | Component-local fetch |

### Guardrails

1. **No artificial delays:** Ready content renders immediately; never hold content for a GIF cycle.
2. **350ms delay on controllable transitions:** Client-triggered post-auth transitions show `BrandLoader` only if still pending past `350ms`.
3. **No overlapping loaders:** `AppRouteLoading` and `LoadingState` never mount `BrandLoader` over skeletons, and `DataTable` retains existing rows on refetch.
4. **Reduced motion & theme support:** `BrandLoaderBase` uses `/PrioSuite_Transparent_Logo.gif` (`80–96px` mobile, `96–120px` desktop) with no card background, border, shadow, glow, or backdrop blur, swaps to a static PNG logo (`/PrioSuite_Favicon_Pack/favicon-192x192.png`) under `prefers-reduced-motion`, and honors `light` / `dark` design tokens.

---

## Key Files

- `src/components/shared/BrandLoaderBase.tsx` — Pure SSR-safe borderless branded loader markup with reduced-motion static fallback and responsive sizing.
- `src/components/shared/BrandLoader.tsx` — `next-intl`-aware client wrapper supporting optional `delayMs` threshold with timer cleanup.
- `src/components/shared/AppRouteLoading.tsx` — Path-aware skeleton switcher inside `(app)` covering dashboard, tabbed pages, forms, create/edit routes (`/new`, `/open`, `/edit`, `/create`), and detail pages (`/deposits/savings/[accountId]`, `/deposits/fd-settlement/[accountId]`, `/onboarding/member-360-enquiry`).
- `src/components/shared/LoadingState.tsx` — Skeleton-only shared state supporting `variant="form" | "list" | "dashboard"` and localized accessibility labels.
- `src/features/auth/components/LoginForm.tsx` — Keeps verification loading inside the submit button, tracks post-auth redirect with `useTransition()`, prevents duplicate submissions, aborts on unmount, and shows delayed `BrandLoader` only while the authenticated shell is pending beyond `350ms`.
- `src/app/loading.tsx` & `src/app/[locale]/loading.tsx` — Root and locale fullscreen startup boundaries.
- `src/app/[locale]/(app)/loading.tsx` — Authenticated workspace Suspense boundary using `AppRouteLoading`.
- `src/app/globals.css` — `.brand-loader-bar`, `.animate-table-progress`, and `prefers-reduced-motion` rules.

---

## Reusable Usage

### Branded Startup / Shell Transition

```tsx
import { BrandLoader } from "@/components/shared/BrandLoader";

// Immediate fullscreen boundary (Suspense loading.tsx only)
<BrandLoader variant="fullscreen" />

// Controllable client transition (only appears if pending > 350ms)
{isPending ? <BrandLoader variant="overlay" delayMs={350} message={t("signingIn")} /> : null}
```

### Page-Level `LoadingState`

```tsx
import { LoadingState } from "@/components/shared/LoadingState";

// Form / configuration view (default)
<LoadingState title={t("loading")} />

// List / directory view with section tabs
<LoadingState variant="list" tabs={2} />

// Dashboard summary view
<LoadingState variant="dashboard" />
```

### Tables & Mutation Buttons

```tsx
// Initial load renders DataTableSkeleton; filter/page/refresh keeps rows + top bar
<DataTable data={items} columns={columns} loading={loading} ... />

// Mutations, approvals, exports, and postings
<Button type="submit" loading={saving}>
  {t("save")}
</Button>
```
