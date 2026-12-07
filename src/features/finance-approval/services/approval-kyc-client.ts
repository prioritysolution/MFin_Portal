import { financeApprovalBffPath } from "@/lib/api/finance-approval-endpoints";
import { mapMemberKycDocument } from "@/features/onboarding/member-kyc/mappers/member-kyc.mapper";
import { mapGroupKycDocument } from "@/features/onboarding/group-kyc/mappers/group-kyc.mapper";
import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";
import type { GroupKycDocument } from "@/features/onboarding/group-kyc/types/group-kyc.types";
import { readApprovalEnvelope, readApprovalList } from "./finance-approval-client";

export type KycQueue = "members" | "groups";
export type KycQueueRow = MemberKycDocument | GroupKycDocument;

export function kycRowId(row: KycQueueRow) {
  return "memberKycId" in row ? row.memberKycId : row.groupKycId;
}

function queueUrl(kind: KycQueue) {
  return financeApprovalBffPath + "/kyc/" + kind;
}

export async function fetchKycQueue(kind: KycQueue, query: URLSearchParams, signal: AbortSignal) {
  const response = await fetch(queueUrl(kind) + "?" + query, { cache: "no-store", signal });
  const { items, meta } = await readApprovalList<Record<string, unknown>>(response);
  const mapDocument = kind === "members" ? mapMemberKycDocument : mapGroupKycDocument;
  return { items: items.map<KycQueueRow>(mapDocument), total: meta.total };
}

export async function submitKycDecision(kind: KycQueue, id: number, status: 1 | 2, remarks: string) {
  const body = {
    ...(kind === "members" ? { member_kyc_id: id } : { group_kyc_id: id }),
    verify_status: status,
    ...(remarks ? { remarks } : {}),
  };
  const response = await fetch(queueUrl(kind) + "/action", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const { message } = await readApprovalEnvelope(response);
  return message || "";
}

export function kycFileUrl(row: KycQueueRow, path: string) {
  const query = new URLSearchParams({ path });
  const kind = "memberId" in row ? "members" : "groups";
  if ("memberId" in row) query.set("member_id", String(row.memberId));
  else query.set("group_kyc_id", String(row.groupKycId));
  return queueUrl(kind) + "/file?" + query;
}
