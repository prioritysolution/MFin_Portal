import { CUST_TYPE_GROUP, OP_MODE_SIGNATORY, OP_MODE_SINGLE } from "./deposit-account.constants";
import type {
  DepositCustomer,
  DepositSignatory,
  DepositSignatoryEditInput,
  DepositSignatorySave,
} from "./types/deposit-account.types";

export const MAX_SIGNATORIES = 10;
export function signatoryLimit(opModeCd: number, holderCount?: number): number {
  if (opModeCd === OP_MODE_SINGLE) return 1;
  return holderCount === undefined ? MAX_SIGNATORIES : Math.min(MAX_SIGNATORIES, holderCount);
}

export type SignatoryDraft = {
  key: string;
  signatoryId: number | null;
  member: DepositCustomer | null;
  role: string;
  signFileNm: string;
  photoFileNm: string;
  savedSignFileNm: string;
  savedPhotoFileNm: string;
  signUrl?: string | null;
  photoUrl?: string | null;
  memberSignatureUrl?: string | null;
  memberPhotoUrl?: string | null;
  signatureFile?: File;
  photoFile?: File;
};

export type SignatoryIssue = {
  key: string;
  field: "member" | "signFileNm" | "photoFileNm" | "limit";
};

function draftKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `sig-${Date.now()}`;
}

export function emptySignatory(): SignatoryDraft {
  return {
    key: draftKey(),
    signatoryId: null,
    member: null,
    role: "",
    signFileNm: "",
    photoFileNm: "",
    savedSignFileNm: "",
    savedPhotoFileNm: "",
  };
}

export function draftFromSignatory(row: DepositSignatory): SignatoryDraft {
  return {
    key: `saved-${row.signatoryId}`,
    signatoryId: row.signatoryId,
    member: {
      id: row.custId,
      name: row.custName,
      refCode: row.custRefCode,
      mobile: row.custMobile,
      branchId: null,
      branchCode: "",
      branchName: "",
      foId: null,
      foCode: "",
      foName: "",
      anchorDate: null,
      dateOfBirth: null,
      kycPendingCount: 0,
    },
    role: row.signatoryRole,
    signFileNm: row.signFileNm,
    photoFileNm: row.photoFileNm,
    savedSignFileNm: row.signFileNm,
    savedPhotoFileNm: row.photoFileNm,
    signUrl: row.signUrl,
    photoUrl: row.photoUrl,
    memberSignatureUrl: row.memberSignatureUrl,
    memberPhotoUrl: row.memberPhotoUrl,
  };
}

export function signatoryPickerMode(
  custTypeCd: number,
  opModeCd: number,
): "holders" | "members" | "group" {
  if (custTypeCd === CUST_TYPE_GROUP) return "group";
  if (opModeCd === OP_MODE_SIGNATORY) return "members";
  return "holders";
}

export function signatoryIssues(
  drafts: SignatoryDraft[],
  holderIds: number[],
  restrictToHolders: boolean,
  maxSignatories = MAX_SIGNATORIES,
): SignatoryIssue[] {
  const issues: SignatoryIssue[] = [];
  if (drafts.length > maxSignatories) {
    issues.push({ key: drafts[0]?.key ?? "signatories", field: "limit" });
  }
  const seen = new Set<number>();
  const holders = new Set(holderIds);
  for (const draft of drafts) {
    if (!draft.member) {
      issues.push({ key: draft.key, field: "member" });
    } else if (seen.has(draft.member.id)) {
      issues.push({ key: draft.key, field: "member" });
    } else if (restrictToHolders && !holders.has(draft.member.id)) {
      issues.push({ key: draft.key, field: "member" });
    } else {
      seen.add(draft.member.id);
    }
    if (!draft.signatureFile && draft.signFileNm.trim().length > 75) {
      issues.push({ key: draft.key, field: "signFileNm" });
    }
    if (!draft.photoFile && draft.photoFileNm.trim().length > 75) {
      issues.push({ key: draft.key, field: "photoFileNm" });
    }
  }
  return issues;
}

export function signatoryErrorTarget(
  message: string,
  added: SignatoryDraft[],
): Record<string, string> | null {
  const match = /signatory\s+(\d+)\s*:/i.exec(message);
  if (!match) return null;
  const draft = added[Number(match[1]) - 1];
  if (!draft) return { signatories: message };
  return { [`${draft.key}.member`]: message };
}

function fileOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function toSignatorySave(
  drafts: SignatoryDraft[],
  deactivateIds: number[],
): DepositSignatorySave {
  const add: DepositSignatorySave["add"] = drafts
    .filter((draft) => draft.signatoryId == null && draft.member)
    .map((draft) => ({
      custId: draft.member!.id,
      signFileNm: draft.signatureFile ? null : fileOrNull(draft.signFileNm),
      photoFileNm: draft.photoFile ? null : fileOrNull(draft.photoFileNm),
      signatureFile: draft.signatureFile,
      photoFile: draft.photoFile,
    }));
  const edit: DepositSignatoryEditInput[] = drafts.flatMap((draft) => {
    if (draft.signatoryId == null) return [];
    const next: DepositSignatorySave["edit"][number] = { signatoryId: draft.signatoryId };
    let changed = false;
    if (draft.signatureFile) {
      next.signatureFile = draft.signatureFile;
      changed = true;
    } else if (draft.signFileNm.trim() !== draft.savedSignFileNm) {
      next.signFileNm = fileOrNull(draft.signFileNm);
      changed = true;
    }
    if (draft.photoFile) {
      next.photoFile = draft.photoFile;
      changed = true;
    } else if (draft.photoFileNm.trim() !== draft.savedPhotoFileNm) {
      next.photoFileNm = fileOrNull(draft.photoFileNm);
      changed = true;
    }
    return changed ? [next] : [];
  });
  return {
    add,
    edit,
    deactivate: deactivateIds.map((signatoryId) => ({
      signatoryId,
      isActive: false,
    })),
  };
}
