import { apiDateToIso, isoDateToApi } from "@/lib/date-format";
import {
  HOLIDAY_TYPE_NATIONAL,
  HOLIDAY_YEAR_MAX,
  type Holiday,
  type HolidaySaveDto,
  type HolidaySaveInput,
  type PaginationMeta,
  type PaginationMetaDto,
} from "@/features/master/holiday/types/holiday.types";

function normalizeHolidayDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const iso = apiDateToIso(trimmed) ?? trimmed;
  return iso.length >= 10 ? iso.slice(0, 10) : iso;
}

export function mapHolidayDto(dto: {
  id: number;
  year: number | null;
  holiday_date: string;
  purpose: string;
  holi_type: number | null;
  holi_type_desc?: string | null;
}): Holiday {
  return {
    id: dto.id,
    year: dto.year ?? null,
    holidayDate: normalizeHolidayDate(dto.holiday_date),
    purpose: dto.purpose,
    holiType: dto.holi_type ?? null,
    holiTypeDesc: dto.holi_type_desc ?? null,
  };
}

export function mapHolidaySaveToDto(input: HolidaySaveInput): HolidaySaveDto {
  const isoDate = input.holidayDate.trim();
  const dto: HolidaySaveDto = {
    year: input.year,
    holiday_date: isoDateToApi(isoDate) ?? isoDate,
    purpose: input.purpose.trim(),
  };
  if (input.id != null) {
    dto.id = input.id;
  }
  if (input.holiType != null) {
    dto.holi_type = input.holiType;
  }
  return dto;
}

export function mapPaginationMetaDto(dto: PaginationMetaDto): PaginationMeta {
  return {
    total: dto.total,
    page: dto.page,
    perPage: dto.per_page,
    lastPage: dto.last_page,
    hasMore: dto.has_more,
  };
}

export type HolidayCopyNextYearTarget =
  | { eligible: true; nextYear: number; nextIsoDate: string }
  | {
      eligible: false;
      reason: "notNiAct" | "missingDate" | "maxYear" | "leapDay";
    };

export function getHolidayNextYearTarget(
  holiday: Holiday,
): HolidayCopyNextYearTarget {
  if (holiday.holiType !== HOLIDAY_TYPE_NATIONAL) {
    return { eligible: false, reason: "notNiAct" };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(holiday.holidayDate.trim());
  if (!match) {
    return { eligible: false, reason: "missingDate" };
  }
  const year = Number(match[1]);
  const month = match[2]!;
  const day = match[3]!;
  if (!Number.isInteger(year) || year >= HOLIDAY_YEAR_MAX) {
    return { eligible: false, reason: "maxYear" };
  }
  if (month === "02" && day === "29") {
    return { eligible: false, reason: "leapDay" };
  }
  const nextYear = year + 1;
  return {
    eligible: true,
    nextYear,
    nextIsoDate: `${nextYear}-${month}-${day}`,
  };
}
