import type { ReactNode } from "react";

/**
 * Places actions along the lower edge of a panel. On small screens the actions
 * flow below it. Leave the panel's lower-right edge clear on wider screens.
 */
export function EdgeActionPanel({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <div className="relative min-w-0 sm:mb-1">
      {children}
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2 sm:absolute sm:-bottom-1 sm:right-3 sm:z-10 sm:mt-0 sm:rounded-xl sm:bg-background sm:p-1">
        {actions}
      </div>
    </div>
  );
}
