"use client";

import { RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";

type SettingsActionBarProps = {
  dirtyCount: number;
  hasErrors?: boolean;
  saving: boolean;
  errorText?: string;
  onDiscard: () => void;
  onSave: () => void;
  saveLabel: string;
  savingLabel: string;
  discardLabel: string;
  noChangesLabel: string;
  unsavedLabel: string;
};

/** Sticky bottom bar shared across Organization Settings tabs for centralized Discard / Save Changes. */
export function SettingsActionBar({
  dirtyCount,
  hasErrors = false,
  saving,
  errorText,
  onDiscard,
  onSave,
  saveLabel,
  savingLabel,
  discardLabel,
  noChangesLabel,
  unsavedLabel,
}: SettingsActionBarProps) {
  const hasChanges = dirtyCount > 0;

  return (
    <div
      role="region"
      aria-live="polite"
      className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/95 px-4 py-3 shadow-[0_6px_20px_-6px_rgba(15,23,42,0.16)] backdrop-blur-sm"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs sm:text-sm">
        <span
          aria-hidden="true"
          className={`h-2 w-2 shrink-0 rounded-full ${
            hasErrors
              ? "bg-rose-500"
              : hasChanges
                ? "bg-amber-500"
                : "bg-slate-300"
          }`}
        />
        <span
          className={
            hasChanges ? "font-medium text-slate-800" : "text-muted"
          }
        >
          {hasChanges ? unsavedLabel : noChangesLabel}
        </span>
        {errorText ? (
          <span className="text-xs font-medium text-rose-600">{errorText}</span>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={RotateCcw}
          disabled={!hasChanges || saving}
          onClick={onDiscard}
        >
          {discardLabel}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="primary"
          icon={Save}
          loading={saving}
          disabled={!hasChanges || hasErrors || saving}
          onClick={onSave}
        >
          {saving ? savingLabel : saveLabel}
        </Button>
      </div>
    </div>
  );
}
