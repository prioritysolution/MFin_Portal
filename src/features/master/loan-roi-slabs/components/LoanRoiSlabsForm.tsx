"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, Save } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  CheckboxField,
  DateField,
  SelectField,
  TextField,
} from "@/components/ui/Form";
import { formatDateDMY } from "@/lib/date-format";
import { loanSchemeSlabSaveInputSchema } from "../schemas/loan-roi-slabs.schema";
import { fetchLoanSchemeSlabs } from "../services/loan-roi-slabs-client";
import type {
  LoanSchemeChoice,
  LoanSchemeSlab,
  LoanSchemeSlabSaveInput,
} from "../types/loan-roi-slabs.types";

const MAX_AMOUNT = 9_999_999_999;
const MAX_DURATION = 32767;
const MAX_AMT_PER_1000 = 999_999.99;

type LoanRoiSlabsFormProps = {
  mode: "create" | "edit";
  slab: LoanSchemeSlab | null;
  schemes: LoanSchemeChoice[];
  defaultDate: string;
  saving: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (input: LoanSchemeSlabSaveInput) => Promise<void> | void;
};

type FormState = {
  schemeId: string;
  minAmount: string;
  maxAmount: string;
  roi: string;
  maxDuration: string;
  amtPer1000: string;
  effectFrom: string;
  isActive: boolean;
};

function createFormState(
  slab: LoanSchemeSlab | null,
  defaultDate: string,
): FormState {
  if (slab) {
    return {
      schemeId: String(slab.schemeId),
      minAmount: String(slab.minAmount),
      maxAmount: String(slab.maxAmount),
      roi: String(slab.roi),
      maxDuration: String(slab.maxDuration),
      amtPer1000: slab.amtPer1000 == null ? "" : String(slab.amtPer1000),
      effectFrom: slab.effectFrom,
      isActive: slab.isActive,
    };
  }
  return {
    schemeId: "",
    minAmount: "0",
    maxAmount: "",
    roi: "",
    maxDuration: "",
    amtPer1000: "",
    effectFrom: defaultDate,
    isActive: true,
  };
}

function parseIntegerInput(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

function parseDecimalInput(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return Number.NaN;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function hasMaxTwoDecimals(value: number): boolean {
  const scaled = value * 100;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

function rangesOverlap(
  minA: number,
  maxA: number,
  minB: number,
  maxB: number,
): boolean {
  return minA <= maxB && minB <= maxA;
}

export function LoanRoiSlabsForm({
  mode,
  slab,
  schemes,
  defaultDate,
  saving,
  errorMessage,
  onClose,
  onSubmit,
}: LoanRoiSlabsFormProps) {
  const t = useTranslations("master.loanRoiSlabs");

  return (
    <Modal
      open
      onClose={onClose}
      title={mode === "edit" ? t("editTitle") : t("createTitle")}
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
          <Button type="submit" form="loan-roi-slab-form" icon={Save} disabled={saving}>
            {saving ? t("saving") : t("save")}
          </Button>
        </>
      }
    >
      <LoanRoiSlabsFormBody
        mode={mode}
        slab={slab}
        schemes={schemes}
        defaultDate={defaultDate}
        errorMessage={errorMessage}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}

function LoanRoiSlabsFormBody({
  mode,
  slab,
  schemes,
  defaultDate,
  errorMessage,
  onSubmit,
}: {
  mode: "create" | "edit";
  slab: LoanSchemeSlab | null;
  schemes: LoanSchemeChoice[];
  defaultDate: string;
  errorMessage?: string | null;
  onSubmit: (input: LoanSchemeSlabSaveInput) => Promise<void> | void;
}) {
  const t = useTranslations("master.loanRoiSlabs");
  const tUi = useTranslations("ui");
  const locale = useLocale();
  const [form, setForm] = useState<FormState>(() =>
    createFormState(slab, defaultDate),
  );
  const [minAmountTouched, setMinAmountTouched] = useState(mode === "edit");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [peerState, setPeerState] = useState<{
    schemeId: string;
    items: LoanSchemeSlab[];
    complete: boolean;
  }>({ schemeId: "", items: [], complete: false });

  useEffect(() => {
    if (!form.schemeId) return;
    let cancelled = false;
    const schemeId = form.schemeId;
    async function loadPeers() {
      try {
        const collected: LoanSchemeSlab[] = [];
        let page = 1;
        let hasMore = false;
        do {
          const result = await fetchLoanSchemeSlabs({
            schemeId: Number(schemeId),
            page,
            perPage: 200,
            isActive: 1,
          });
          if (cancelled) return;
          collected.push(...result.items);
          hasMore = result.meta?.hasMore === true && result.items.length > 0;
          page += 1;
        } while (hasMore && page <= 20);
        setPeerState({
          schemeId,
          items: collected,
          complete: !hasMore,
        });
      } catch {
        if (!cancelled) {
          setPeerState({ schemeId, items: [], complete: false });
        }
      }
    }
    void loadPeers();
    return () => {
      cancelled = true;
    };
  }, [form.schemeId]);

  const otherActivePeers = useMemo(() => {
    if (peerState.schemeId !== form.schemeId) return [];
    return peerState.items
      .filter((peer) => !slab || peer.id !== slab.id)
      .slice()
      .sort((a, b) => a.minAmount - b.minAmount || a.maxAmount - b.maxAmount);
  }, [form.schemeId, peerState.items, peerState.schemeId, slab]);

  useEffect(() => {
    if (
      mode !== "create" ||
      minAmountTouched ||
      !form.schemeId ||
      peerState.schemeId !== form.schemeId ||
      !peerState.complete
    ) {
      return;
    }
    const maxExisting = peerState.items.reduce(
      (highest, peer) => Math.max(highest, peer.maxAmount),
      -1,
    );
    const suggested =
      maxExisting >= 0
        ? maxExisting < MAX_AMOUNT
          ? String(maxExisting + 1)
          : ""
        : "0";
    if (!suggested) return;
    setForm((current) =>
      current.minAmount === suggested ? current : { ...current, minAmount: suggested },
    );
  }, [
    form.schemeId,
    minAmountTouched,
    mode,
    peerState.complete,
    peerState.items,
    peerState.schemeId,
  ]);

  const selectedScheme = schemes.find(
    (scheme) => scheme.id === Number(form.schemeId),
  );
  const durationUnit =
    selectedScheme?.repayScheduleDesc ||
    slab?.repayScheduleDesc ||
    t("fields.durationUnit");

  const schemeOptions = useMemo(() => {
    const visible = schemes.filter(
      (scheme) => scheme.isActive || scheme.id === Number(form.schemeId),
    );
    const options = visible.map((scheme) => ({
      value: String(scheme.id),
      label: `${scheme.schemeName} (${scheme.schemeCode})`,
    }));
    if (
      slab &&
      !options.some((option) => option.value === String(slab.schemeId))
    ) {
      options.unshift({
        value: String(slab.schemeId),
        label: `${slab.schemeName} (${slab.schemeCode})`,
      });
    }
    return options;
  }, [form.schemeId, schemes, slab]);

  const wholeFormat = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const roiFormat = useMemo(
    () => new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [locale],
  );

  const overlappingPeers = useMemo(() => {
    if (!form.isActive || peerState.schemeId !== form.schemeId || !peerState.complete) {
      return [];
    }
    const minAmount = parseIntegerInput(form.minAmount);
    const maxAmount = parseIntegerInput(form.maxAmount);
    if (
      minAmount == null ||
      maxAmount == null ||
      !Number.isFinite(minAmount) ||
      !Number.isFinite(maxAmount) ||
      maxAmount < minAmount
    ) {
      return [];
    }
    return otherActivePeers.filter((peer) =>
      rangesOverlap(minAmount, maxAmount, peer.minAmount, peer.maxAmount),
    );
  }, [
    form.isActive,
    form.maxAmount,
    form.minAmount,
    form.schemeId,
    otherActivePeers,
    peerState.complete,
    peerState.schemeId,
  ]);

  const overlap = overlappingPeers[0] ?? null;

  const overlappingIds = useMemo(
    () => new Set(overlappingPeers.map((peer) => peer.id)),
    [overlappingPeers],
  );

  const overlapTitleText = t.has("overlapTitle")
    ? t("overlapTitle")
    : "Active Slab Conflict Detected";

  const overlapBannerText = useMemo(() => {
    if (!overlap) return "";
    if (overlappingPeers.length > 1) {
      const slabs = overlappingPeers
        .map(
          (peer) =>
            `${wholeFormat.format(peer.minAmount)} – ${wholeFormat.format(peer.maxAmount)} (${roiFormat.format(peer.roi)}%, ${formatDateDMY(peer.effectFrom)})`,
        )
        .join(", ");
      if (t.has("overlapMultipleWarning")) {
        return t("overlapMultipleWarning", {
          count: overlappingPeers.length,
          slabs,
        });
      }
      return `Overlaps ${overlappingPeers.length} active slabs: ${slabs}. Adjust the amount range, deactivate conflicting slabs first, or uncheck Active to save as inactive.`;
    }
    const range = `${wholeFormat.format(overlap.minAmount)} – ${wholeFormat.format(overlap.maxAmount)}`;
    const roi = roiFormat.format(overlap.roi);
    const date = formatDateDMY(overlap.effectFrom);
    if (
      t.has("overlapWarning") &&
      String(t.raw("overlapWarning")).includes("{range}")
    ) {
      return t("overlapWarning", { range, roi, date });
    }
    return `Overlaps existing active slab ${range} (${roi}%, effective ${date}). Adjust the amount range, deactivate that slab first, or uncheck Active to save as inactive.`;
  }, [overlap, overlappingPeers, roiFormat, t, wholeFormat]);

  const overlapFieldText = useMemo(() => {
    if (!overlap) return "";
    const range = `${wholeFormat.format(overlap.minAmount)} – ${wholeFormat.format(overlap.maxAmount)}`;
    const roi = roiFormat.format(overlap.roi);
    if (t.has("overlapFieldError")) {
      return t("overlapFieldError", { range, roi });
    }
    return `Overlaps active slab ${range} (${roi}%).`;
  }, [overlap, roiFormat, t, wholeFormat]);

  const activeSlabsLabelText = t.has("activeSlabsLabel")
    ? t("activeSlabsLabel")
    : "Existing active slabs:";

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (key === "minAmount") setMinAmountTouched(true);
    if (key === "schemeId" && mode === "create") setMinAmountTouched(false);
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (
        !current[key] &&
        !(key === "minAmount" && current.maxAmount) &&
        !(key === "maxAmount" && current.minAmount)
      ) {
        return current;
      }
      const next = { ...current, [key]: "" };
      if (key === "minAmount") next.maxAmount = "";
      if (key === "maxAmount") next.minAmount = "";
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});

    if (mode === "create" && selectedScheme && !selectedScheme.isActive) {
      setFieldErrors({
        schemeId: t.has("errors.schemeInactive")
          ? t("errors.schemeInactive")
          : "Only active loan schemes can accept new slabs.",
      });
      return;
    }

    const parsed = loanSchemeSlabSaveInputSchema.safeParse({
      ...(mode === "edit" && slab ? { id: slab.id } : {}),
      schemeId: parseIntegerInput(form.schemeId),
      minAmount: parseIntegerInput(form.minAmount),
      maxAmount: parseIntegerInput(form.maxAmount),
      roi: parseDecimalInput(form.roi),
      maxDuration: parseIntegerInput(form.maxDuration),
      amtPer1000:
        form.amtPer1000.trim() === ""
          ? null
          : parseDecimalInput(form.amtPer1000),
      effectFrom: form.effectFrom,
      isActive: form.isActive,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const message = (key: string) =>
        flat[key as keyof typeof flat]?.length ? t(`errors.${key}`) : "";
      setFieldErrors({
        schemeId: message("schemeId"),
        minAmount: message("minAmount"),
        maxAmount: message("maxAmount"),
        roi: message("roi"),
        maxDuration: message("maxDuration"),
        amtPer1000: message("amtPer1000"),
        effectFrom: message("effectFrom"),
      });
      return;
    }

    if (overlap) {
      setFieldErrors({ maxAmount: overlapFieldText });
      return;
    }

    await onSubmit(parsed.data);
  }

  return (
    <form
      autoComplete="off"
      id="loan-roi-slab-form"
      className="space-y-4"
      onSubmit={(event) => void handleSubmit(event)}
    >
      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      {overlap ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-300/80 bg-amber-50/90 p-3.5 text-xs text-amber-900 shadow-xs"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-950">{overlapTitleText}</p>
            <p className="leading-relaxed">{overlapBannerText}</p>
          </div>
        </div>
      ) : null}

      {otherActivePeers.length > 0 ? (
        <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-xs text-muted">
          <p className="font-semibold text-foreground">{activeSlabsLabelText}</p>
          <div className="flex flex-wrap gap-1.5">
            {otherActivePeers.map((peer) => {
              const isConflicting = overlappingIds.has(peer.id);
              return (
                <span
                  key={peer.id}
                  className={
                    isConflicting
                      ? "rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-medium text-amber-900"
                      : "rounded-md border border-border bg-surface px-2 py-0.5 text-foreground"
                  }
                >
                  {wholeFormat.format(peer.minAmount)} – {wholeFormat.format(peer.maxAmount)} (
                  {roiFormat.format(peer.roi)}% · {formatDateDMY(peer.effectFrom)})
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          label={t("fields.scheme")}
          value={form.schemeId}
          required
          placeholder={t("fields.schemePlaceholder")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          error={fieldErrors.schemeId || undefined}
          onChange={(schemeId) => updateField("schemeId", schemeId)}
          options={schemeOptions}
        />
        <DateField
          label={t("fields.effectFrom")}
          value={form.effectFrom}
          required
          error={fieldErrors.effectFrom || undefined}
          onChange={(effectFrom) => updateField("effectFrom", effectFrom)}
        />
        <TextField
          label={t("fields.minAmount")}
          value={form.minAmount}
          required
          inputMode="numeric"
          maxLength={10}
          error={fieldErrors.minAmount || undefined}
          validate={(value, final) => {
            if (!value.trim()) return final ? t("errors.minAmount") : undefined;
            const parsed = parseIntegerInput(value);
            if (parsed == null || !Number.isFinite(parsed) || parsed < 0 || parsed > MAX_AMOUNT) {
              return t("errors.minAmount");
            }
            return undefined;
          }}
          onChange={(value) => updateField("minAmount", value)}
        />
        <TextField
          label={t("fields.maxAmount")}
          value={form.maxAmount}
          required
          inputMode="numeric"
          maxLength={10}
          error={fieldErrors.maxAmount || (overlap ? overlapFieldText : undefined)}
          validate={(value, final) => {
            if (!value.trim()) return final ? t("errors.maxAmount") : undefined;
            const parsed = parseIntegerInput(value);
            if (parsed == null || !Number.isFinite(parsed) || parsed < 1 || parsed > MAX_AMOUNT) {
              return t("errors.maxAmount");
            }
            const min = parseIntegerInput(form.minAmount);
            if (final && min != null && Number.isFinite(min) && parsed < min) {
              return t("errors.maxAmount");
            }
            return undefined;
          }}
          onChange={(value) => updateField("maxAmount", value)}
        />
        <TextField
          label={t("fields.roi")}
          value={form.roi}
          required
          inputMode="decimal"
          maxLength={6}
          error={fieldErrors.roi || undefined}
          validate={(value, final) => {
            if (!value.trim()) return final ? t("errors.roi") : undefined;
            if (!final && /^\d+\.$/.test(value.trim())) return undefined;
            const parsed = parseDecimalInput(value);
            if (
              parsed == null ||
              !Number.isFinite(parsed) ||
              parsed < 0 ||
              parsed > 100 ||
              !hasMaxTwoDecimals(parsed)
            ) {
              return t("errors.roi");
            }
            return undefined;
          }}
          onChange={(value) => updateField("roi", value)}
        />
        <TextField
          label={t("fields.maxDuration")}
          value={form.maxDuration}
          required
          inputMode="numeric"
          maxLength={5}
          hint={t("fields.maxDurationHint", { unit: durationUnit })}
          error={fieldErrors.maxDuration || undefined}
          validate={(value, final) => {
            if (!value.trim()) return final ? t("errors.maxDuration") : undefined;
            const parsed = parseIntegerInput(value);
            if (parsed == null || !Number.isFinite(parsed) || parsed < 1 || parsed > MAX_DURATION) {
              return t("errors.maxDuration");
            }
            return undefined;
          }}
          onChange={(value) => updateField("maxDuration", value)}
        />
        <TextField
          label={t("fields.amtPer1000")}
          value={form.amtPer1000}
          inputMode="decimal"
          maxLength={9}
          hint={t("fields.amtPer1000Hint")}
          error={fieldErrors.amtPer1000 || undefined}
          validate={(value, final) => {
            if (!value.trim()) return undefined;
            if (!final && /^\d+\.$/.test(value.trim())) return undefined;
            const parsed = parseDecimalInput(value);
            if (
              parsed == null ||
              !Number.isFinite(parsed) ||
              parsed < 0 ||
              parsed > MAX_AMT_PER_1000 ||
              !hasMaxTwoDecimals(parsed)
            ) {
              return t("errors.amtPer1000");
            }
            return undefined;
          }}
          onChange={(value) => updateField("amtPer1000", value)}
        />
        <div className="flex items-end pb-2">
          <CheckboxField
            label={t("fields.isActive")}
            checked={form.isActive}
            onChange={(isActive) => updateField("isActive", isActive)}
          />
        </div>
      </div>
    </form>
  );
}
