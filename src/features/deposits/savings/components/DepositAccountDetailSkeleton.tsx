import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/Skeleton";

/** Placeholder shaped like the account summary, tabs and overview. */
export function DepositAccountDetailSkeleton({ showHeader = false }: { showHeader?: boolean }) {
  const t = useTranslations("ui");
  return <div role="status" aria-busy="true" aria-label={t("loading")} className="flex min-w-0 flex-col gap-4 sm:gap-5">
    {showHeader && <div className="flex flex-wrap items-start justify-between gap-4"><div className="space-y-3"><Skeleton className="h-3 w-32" /><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-36" /></div><div className="flex flex-wrap gap-2">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-10 w-24" rounded="xl" />)}</div></div>}
    <section className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-5 w-32 max-w-full" /><Skeleton className="h-3 w-20" /></div>)}
    </section>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface p-3"><Skeleton className="h-9 w-9 shrink-0" rounded="xl" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3.5 w-24 max-w-full" /><Skeleton className="h-3 w-32 max-w-full" /></div></div>)}
    </div>
    <section className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => <div key={index} className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-4 w-40 max-w-full" /></div>)}
    </section>
  </div>;
}
