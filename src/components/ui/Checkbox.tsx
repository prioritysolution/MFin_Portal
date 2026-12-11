type CheckboxProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Inline form checkbox vs stacked list row. */
  variant?: "box" | "row";
  className?: string;
  "aria-label"?: string;
};

export function Checkbox({
  label,
  checked,
  onChange,
  disabled = false,
  variant = "box",
  className = "",
  "aria-label": ariaLabel,
}: CheckboxProps) {
  if (variant === "row") {
    return (
      <label
        className={`flex cursor-pointer items-start gap-3 text-sm text-slate-700 ${
          disabled ? "cursor-not-allowed opacity-50" : ""
        } ${className}`.trim()}
      >
        <input autoComplete="off"
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-border text-brand focus:ring-brand/30"
        />
        {label ? <span>{label}</span> : null}
      </label>
    );
  }

  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-2 text-sm text-slate-800 ${
        disabled ? "cursor-not-allowed opacity-50" : ""
      } ${className}`.trim()}
    >
      <input autoComplete="off"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-border text-brand focus:ring-brand/30"
      />
      {label || null}
    </label>
  );
}
