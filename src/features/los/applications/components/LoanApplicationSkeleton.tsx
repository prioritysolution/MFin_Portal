import { Skeleton } from "@/components/ui/Skeleton";

/** Loading placeholder for the loan application workspace and its route. */
export function LoanApplicationSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="flex min-w-0 w-full flex-col gap-4 pb-8">
      <span className="sr-only">{label}</span>
      <div className="space-y-3">
        <Skeleton className="h-3 w-52 max-w-full" />
        <Skeleton className="h-10 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((item) => <Skeleton key={item} className="h-20 w-full" rounded="xl" />)}
      </div>
      <section aria-hidden="true" className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
        <Skeleton className="h-4 w-48" />
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((item) => <Skeleton key={item} className="h-10 w-full" />)}
        </div>
        <Skeleton className="h-9 w-48" />
      </section>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, item) => <Skeleton key={item} className="h-11 w-full" rounded="xl" />)}
      </div>
      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <section aria-hidden="true" className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
            <Skeleton className="h-24 w-full" rounded="xl" />
          </section>
          <section aria-hidden="true" className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, item) => <div key={item} className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-10 w-full" /></div>)}
          </section>
        </div>
        <div className="space-y-4 xl:col-span-4">
          <Skeleton className="h-11 w-full" rounded="xl" />
          <section aria-hidden="true" className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
            <Skeleton className="h-4 w-48 max-w-full" />
            <div className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, item) => <Skeleton key={item} className="h-16 w-full" />)}</div>
            {Array.from({ length: 4 }, (_, item) => <Skeleton key={item} className="h-5 w-full" />)}
          </section>
        </div>
      </div>
      <Skeleton className="h-16 w-full" rounded="xl" />
    </div>
  );
}
