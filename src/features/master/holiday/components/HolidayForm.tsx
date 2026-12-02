"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PageToast } from "@/components/ui/PageToast";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField, DateField } from "@/components/ui/Form";
import { holidaySaveInputSchema } from "@/features/master/holiday/schemas/holiday.schema";
import {
  HOLIDAY_YEAR_MAX,
  HOLIDAY_YEAR_MIN,
  type Holiday,
  type HolidaySaveInput,
} from "@/features/master/holiday/types/holiday.types";

type SelectOption = { value: string; label: string };

type HolidayFormProps = {
  open: boolean;
  mode: "create" | "edit";
  holiday: Holiday | null;
  defaultYear: string;
  yearOptions: SelectOption[];
  typeOptions: SelectOption[];
  allTypeLabels?: Record<number, string>;
  saving: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (input: HolidaySaveInput) => Promise<void> | void;
};

type FormState = {
  year: string;
  holidayDate: string;
  purpose: string;
  holiType: string;
};

function parseValidYear(raw: string): number | null {
  if (!/^\d{4}$/.test(raw.trim())) return null;
  const parsed = Number(raw);
  return parsed >= HOLIDAY_YEAR_MIN && parsed <= HOLIDAY_YEAR_MAX ? parsed : null;
}

function toFormState(
  holiday: Holiday | null,
  defaultYear: string,
  defaultHoliType: string,
): FormState {
  if (!holiday) {
    return {
      year: defaultYear,
      holidayDate: "",
      purpose: "",
      holiType: defaultHoliType,
    };
  }
  const dateYear = /^\d{4}-/.test(holiday.holidayDate)
    ? holiday.holidayDate.slice(0, 4)
    : "";
  const resolvedYear =
    holiday.year != null ? String(holiday.year) : dateYear || defaultYear;
  return {
    year: resolvedYear,
    holidayDate: holiday.holidayDate,
    purpose: holiday.purpose,
    holiType:
      holiday.holiType != null
        ? String(holiday.holiType)
        : defaultHoliType,
  };
}

export function HolidayForm({
  open,
  mode,
  holiday,
  defaultYear,
  yearOptions,
  typeOptions,
  allTypeLabels,
  saving,
  errorMessage,
  onClose,
  onSubmit,
}: HolidayFormProps) {
  const t = useTranslations("master.holiday");
  const formKey = mode === "edit" ? `edit-${holiday?.id ?? 0}` : "create";
  const resolvedDefaultYear = defaultYear || yearOptions[0]?.value || "";
  const defaultHoliType = typeOptions[0]?.value ?? "";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "create" ? t("createTitle") : t("editTitle")}
      size="md"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            form="holiday-form"
            icon={Save}
            disabled={saving}
          >
            {saving ? t("saving") : t("save")}
          </Button>
        </>
      }
    >
      <HolidayFormBody
        key={formKey}
        mode={mode}
        holiday={holiday}
        yearOptions={yearOptions}
        typeOptions={typeOptions}
        allTypeLabels={allTypeLabels}
        defaultYear={resolvedDefaultYear}
        defaultHoliType={defaultHoliType}
        errorMessage={errorMessage}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}

function HolidayFormBody({
  mode,
  holiday,
  yearOptions,
  typeOptions,
  allTypeLabels,
  defaultYear,
  defaultHoliType,
  errorMessage,
  onSubmit,
}: {
  mode: "create" | "edit";
  holiday: Holiday | null;
  yearOptions: SelectOption[];
  typeOptions: SelectOption[];
  allTypeLabels?: Record<number, string>;
  defaultYear: string;
  defaultHoliType: string;
  errorMessage?: string | null;
  onSubmit: (input: HolidaySaveInput) => Promise<void> | void;
}) {
  const t = useTranslations("master.holiday");
  const tUi = useTranslations("ui");
  const [form, setForm] = useState<FormState>(() =>
    toFormState(holiday, defaultYear, defaultHoliType),
  );
  const [typeTouched, setTypeTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (mode === "create" && !typeTouched && !form.holiType && defaultHoliType) {
      setForm((prev) =>
        prev.holiType ? prev : { ...prev, holiType: defaultHoliType },
      );
    }
  }, [defaultHoliType, form.holiType, mode, typeTouched]);

  const resolvedYearOptions = useMemo(() => {
    if (!form.year || yearOptions.some((option) => option.value === form.year)) {
      return yearOptions;
    }
    return [{ value: form.year, label: form.year }, ...yearOptions].sort(
      (a, b) => Number(b.value) - Number(a.value),
    );
  }, [form.year, yearOptions]);

  const resolvedTypeOptions = useMemo(() => {
    if (!holiday || holiday.holiType == null) return typeOptions;
    const currentValue = String(holiday.holiType);
    if (typeOptions.some((option) => option.value === currentValue)) {
      return typeOptions;
    }
    const label =
      holiday.holiTypeDesc ||
      allTypeLabels?.[holiday.holiType] ||
      currentValue;
    return [{ value: currentValue, label }, ...typeOptions];
  }, [allTypeLabels, holiday, typeOptions]);

  const selectedYear = parseValidYear(form.year);
  const minDate = selectedYear != null ? `${selectedYear}-01-01` : undefined;
  const maxDate = selectedYear != null ? `${selectedYear}-12-31` : undefined;

  const dateHint =
    selectedYear != null
      ? t.has("fields.holidayDateYearHint")
        ? t("fields.holidayDateYearHint", { year: String(selectedYear) })
        : `Only dates in ${selectedYear} can be selected.`
      : t.has("fields.holidayDateNoYearHint")
        ? t("fields.holidayDateNoYearHint")
        : "Select a year first.";

  function handleYearChange(nextYear: string) {
    const valid = parseValidYear(nextYear);
    setForm((prev) => ({
      ...prev,
      year: nextYear,
      holidayDate:
        valid != null && prev.holidayDate.startsWith(`${valid}-`)
          ? prev.holidayDate
          : "",
    }));
    setFieldErrors((prev) =>
      prev.year || prev.holidayDate
        ? { ...prev, year: "", holidayDate: "" }
        : prev,
    );
  }

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});

    const year = parseValidYear(form.year) ?? 0;
    const trimmedType = form.holiType.trim();
    const holiType = trimmedType === "" ? undefined : Number(trimmedType);

    const payload: HolidaySaveInput = {
      ...(mode === "edit" && holiday ? { id: holiday.id } : {}),
      year,
      holidayDate: form.holidayDate.trim(),
      purpose: form.purpose.trim(),
      holiType:
        holiType != null && Number.isFinite(holiType) ? holiType : undefined,
    };

    const parsed = holidaySaveInputSchema.safeParse(payload);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        year: flat.year?.[0] ?? "",
        holidayDate: flat.holidayDate?.[0] ?? "",
        purpose: flat.purpose?.[0] ?? "",
        holiType: flat.holiType?.[0] ?? "",
      });
      return;
    }

    await onSubmit(parsed.data);
  }

  return (
    <form
      autoComplete="off"
      id="holiday-form"
      className="space-y-4"
      onSubmit={(e) => void handleSubmit(e)}
    >
      <PageToast message={errorMessage ?? null} tone="error" />

      <SelectField
        label={t("fields.year")}
        value={form.year}
        required
        searchable
        placeholder={t("fields.yearPlaceholder")}
        searchPlaceholder={tUi("selectSearch")}
        emptyMessage={tUi("selectEmpty")}
        error={fieldErrors.year || undefined}
        onChange={handleYearChange}
        options={resolvedYearOptions}
      />

      <DateField
        label={t("fields.holidayDate")}
        value={form.holidayDate}
        required
        disabled={selectedYear == null}
        min={minDate}
        max={maxDate}
        hint={dateHint}
        error={fieldErrors.holidayDate || undefined}
        onChange={(value) => updateField("holidayDate", value)}
      />

      <TextField
        label={t("fields.purpose")}
        value={form.purpose}
        required
        maxLength={100}
        error={fieldErrors.purpose || undefined}
        onChange={(value) => updateField("purpose", value)}
      />

      <SelectField
        label={t("fields.holiType")}
        value={form.holiType}
        searchable={resolvedTypeOptions.length > 5}
        placeholder={t("fields.holiTypePlaceholder")}
        searchPlaceholder={tUi("selectSearch")}
        emptyMessage={tUi("selectEmpty")}
        error={fieldErrors.holiType || undefined}
        onChange={(holiType) => {
          setTypeTouched(true);
          updateField("holiType", holiType);
        }}
        options={resolvedTypeOptions}
      />
    </form>
  );
}
