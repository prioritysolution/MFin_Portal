/**
 * Holiday Calendar — Laravel HolidayGet / HolidayUpdate.
 */

export const HOLIDAY_TYPE_OPT_GRP_ID = 1;
export const HOLIDAY_TYPE_NATIONAL = 1;
export const HOLIDAY_TYPE_FESTIVAL = 2;

export const HOLIDAY_YEAR_MIN = 1000;
export const HOLIDAY_YEAR_MAX = 9999;
export const HOLIDAY_TYPE_MIN = 0;
export const HOLIDAY_TYPE_MAX = 127;

export type HolidayType = number;

export type HolidayDto = {
  id: number;
  year?: number | null;
  holiday_date?: string | null;
  purpose?: string | null;
  holi_type?: number | null;
  holi_type_desc?: string | null;
};

export type Holiday = {
  id: number;
  year: number | null;
  holidayDate: string;
  purpose: string;
  holiType: number | null;
  holiTypeDesc?: string | null;
};

export type HolidayListQuery = {
  page?: number;
  /** Default 50, max 200 */
  perPage?: number;
  id?: number;
  year?: number;
  holiType?: number;
  /** Maps to Laravel `search` / `keyword` */
  search?: string;
  fromDate?: string;
  toDate?: string;
};

export type PaginationMetaDto = {
  total: number;
  page: number;
  per_page: number;
  last_page: number;
  has_more: boolean;
};

export type PaginationMeta = {
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
  hasMore: boolean;
};

export type HolidayListResult = {
  items: Holiday[];
  meta: PaginationMeta | null;
};

/** Upsert: omit id to insert; set id to update. */
export type HolidaySaveInput = {
  id?: number;
  year: number;
  holidayDate: string;
  purpose: string;
  holiType?: number;
};

export type HolidaySaveDto = {
  id?: number;
  year: number;
  holiday_date: string;
  purpose: string;
  holi_type?: number;
};

export const HOLIDAY_DEFAULT_PER_PAGE = 50;
export const HOLIDAY_MAX_PER_PAGE = 200;
