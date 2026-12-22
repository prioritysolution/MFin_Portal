import { z } from "zod";
import { apiDateToIso } from "@/lib/date-format";

export const ecsPreferenceSchema = z.preprocess((value) => {
  if (value === 1 || value === "1") return true;
  if (value === 0 || value === "0") return false;
  return value;
}, z.boolean().nullable().optional());

export const tentativeVisitDateSchema = z.string().refine((value) => z.iso.date().safeParse(apiDateToIso(value)).success, "Enter a valid calendar date").nullable().optional();
