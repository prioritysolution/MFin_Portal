import { endpoints } from "@/lib/api/endpoints";
import { bffGet, bffMutate } from "@/lib/client";
import type {
  LocationAddInput,
  LocationEditInput,
  LocationGeoInput,
  LocationStatusInput,
  MemberLocation,
  MemberLocationListQuery,
  MemberLocationListResult,
} from "@/features/onboarding/member-location/types/member-location.types";

export type MemberLocationClientError = { status: number; message: string };

export function isMemberLocationClientError(value: unknown): value is MemberLocationClientError {
  return typeof value === "object" && value !== null && "status" in value && "message" in value;
}

export async function fetchMemberLocations(
  query: MemberLocationListQuery,
  signal?: AbortSignal,
): Promise<MemberLocationListResult> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({
    page: query.page,
    per_page: query.perPage,
    member_loc_id: query.memberLocId,
    member_id: query.memberId,
    branch_id: query.branchId,
    center_id: query.centerId,
    add_type_cd: query.addTypeCd,
    state_cd: query.stateCd,
    geo_verified: query.geoVerified == null ? undefined : query.geoVerified ? 1 : 0,
    has_coordinates: query.hasCoordinates == null ? undefined : query.hasCoordinates ? 1 : 0,
    is_active: query.isActive == null ? undefined : query.isActive ? 1 : 0,
    keyword: query.keyword,
  })) {
    if (value != null && value !== "") params.set(key, String(value));
  }
  return bffGet<MemberLocationListResult>(`${endpoints.bff.memberLocation}?${params}`, {
    signal, dedupeKey: `member-location:list:${params}`, scope: "auth", ttlMs: 0,
  });
}

async function post<T>(action: string, body: unknown): Promise<T> {
  return bffMutate<T>(endpoints.bff.memberLocation, { action, ...(body as object) }, {
    invalidateKeys: ["member-location:list:*", "members:list:*"],
  });
}

export async function addMemberLocations(input: LocationAddInput) {
  return post<{ message: string; items: MemberLocation[] }>("add", input);
}

export async function editMemberLocation(input: LocationEditInput) {
  return post<{ message: string; item: MemberLocation }>("edit", input);
}

export async function geoVerifyMemberLocation(input: LocationGeoInput) {
  return post<{ message: string; item: MemberLocation }>("geo", input);
}

export async function changeMemberLocationStatus(input: LocationStatusInput) {
  return post<{ message: string; item: MemberLocation }>("status", input);
}
