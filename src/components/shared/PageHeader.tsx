import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
  leading?: ReactNode;
  className?: string;
};

/**
 * Page-level heading used across feature modules.
 * Callers supply already-translated title/description strings.
 */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  leading,
  className = "",
}: PageHeaderProps) {
  return (
    <header
      className={`relative flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)] sm:flex-row sm:items-start sm:justify-between ${leading ? "px-5 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-5" : "px-4 py-3 sm:items-center sm:px-5 sm:py-4"} ${className}`.trim()}
    >
      {leading ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[calc(var(--radius-card)-1px)]">
          <span className="absolute inset-x-0 top-0 h-1 bg-brand" />
        </span>
      ) : null}
      <div className="flex min-w-0 items-start gap-3">
        {leading ? <div className="shrink-0">{leading}</div> : null}
        <div className="min-w-0">
          {breadcrumbs ? (
            <div className="mb-2 text-xs text-muted">{breadcrumbs}</div>
          ) : null}
          <h1 className={`break-words font-semibold tracking-tight text-slate-900 ${leading ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"}`}>
            {title}
          </h1>
          {description ? (
            <p className={`break-words text-sm text-muted ${leading ? "mt-1.5 leading-5" : "mt-1"}`}>{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
