"use client";

import { useEffect, useState } from "react";
import { fetchGeneralSettings } from "@/features/master/general-settings/services/general-settings-client";
import { fetchGroupKyc } from "@/features/onboarding/group-kyc/services/group-kyc-client";
import { resolveKycDocKind } from "@/features/onboarding/member-kyc/lib/kyc-rules";
import { fetchMemberKyc } from "@/features/onboarding/member-kyc/services/member-kyc-client";
import { CUST_TYPE_GROUP } from "../deposit-account.constants";
import type { DepositCustomer } from "../types/deposit-account.types";

/** General Settings code controlling verified KYC for new SB and TD accounts. */
export const DEPOSIT_KYC_GATE_CODES = ["DepKycReq"] as const;

export const REQUIRED_KYC_SETTING_CODES = ["PanReq", "UidReq", "VoterReq"] as const;
export type RequiredKycSettingCode = (typeof REQUIRED_KYC_SETTING_CODES)[number];
export type MissingKycCode = RequiredKycSettingCode | "MemberKyc" | "GroupKyc";

export type DepositCustomerKycCheck = {
  status: "idle" | "loading" | "allowed" | "blocked";
  requiredCodes: RequiredKycSettingCode[];
  missingCodes: MissingKycCode[];
};

const CODE_TO_KIND: Record<RequiredKycSettingCode, "pan" | "aadhaar" | "voter"> = {
  PanReq: "pan",
  UidReq: "aadhaar",
  VoterReq: "voter",
};

function isFallbackKycBlocked(customer: DepositCustomer): boolean {
  const verifiedCount = customer.kycVerifiedCount ?? 0;
  return (
    customer.kycPendingCount > 0 ||
    (customer.kycCount != null ? verifiedCount === 0 : false)
  );
}

type LoadedGateSettings = {
  requireAccountOpenKyc: boolean;
  docCodes: RequiredKycSettingCode[];
};

export function useDepositCustomerKycCheck({
  enabled,
  customer,
  custTypeCd,
}: {
  enabled: boolean;
  customer: DepositCustomer | null;
  custTypeCd: number;
}): DepositCustomerKycCheck {
  const [settings, setSettings] = useState<LoadedGateSettings | null>(null);
  const [checkResult, setCheckResult] = useState<{
    key: string;
    status: "allowed" | "blocked";
    missingCodes: MissingKycCode[];
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchGeneralSettings()
      .then((rows) => {
        if (!active) return;
        const requireAccountOpenKyc = rows.some(
          (row) =>
            row.isActive &&
            DEPOSIT_KYC_GATE_CODES.some(
              (code) => row.code.toLowerCase() === code.toLowerCase(),
            ),
        );
        const docCodes = REQUIRED_KYC_SETTING_CODES.filter((code) =>
          rows.some((row) => row.code === code && row.isActive),
        );
        setSettings({ requireAccountOpenKyc, docCodes });
      })
      .catch(() => {
        if (!active) return;
        setSettings({ requireAccountOpenKyc: false, docCodes: [] });
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  const customerKey =
    customer && settings?.requireAccountOpenKyc
      ? `${custTypeCd}:${customer.id}:${settings.docCodes.join(",")}`
      : "";

  useEffect(() => {
    if (!enabled || !customer || !settings?.requireAccountOpenKyc) return;
    const controller = new AbortController();
    const docCodes = settings.docCodes;
    const targetKey = `${custTypeCd}:${customer.id}:${docCodes.join(",")}`;

    const run = async () => {
      if (custTypeCd === CUST_TYPE_GROUP) {
        try {
          const result = await fetchGroupKyc(
            { groupId: customer.id, isActive: true, perPage: 50 },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          const verified = result.items.filter(
            (doc) => doc.isActive && doc.verifyStatus === 1 && !doc.isExpired,
          );
          const missing: MissingKycCode[] = verified.length > 0 ? [] : ["GroupKyc"];
          setCheckResult({
            key: targetKey,
            status: missing.length > 0 ? "blocked" : "allowed",
            missingCodes: missing,
          });
        } catch {
          if (controller.signal.aborted) return;
          const fallbackBlocked = isFallbackKycBlocked(customer);
          setCheckResult({
            key: targetKey,
            status: fallbackBlocked ? "blocked" : "allowed",
            missingCodes: fallbackBlocked ? ["GroupKyc"] : [],
          });
        }
        return;
      }

      try {
        const result = await fetchMemberKyc(
          { memberId: customer.id, isActive: true, perPage: 50 },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        const verifiedDocs = result.items.filter(
          (doc) => doc.isActive && doc.verifyStatus === 1 && !doc.isExpired,
        );
        let missing: MissingKycCode[];
        if (docCodes.length > 0) {
          const verifiedKinds = new Set(
            verifiedDocs.map((doc) => resolveKycDocKind(doc.docTypeCd, doc.docTypeDesc)),
          );
          missing = docCodes.filter((code) => !verifiedKinds.has(CODE_TO_KIND[code]));
        } else {
          missing = verifiedDocs.length > 0 ? [] : ["MemberKyc"];
        }
        setCheckResult({
          key: targetKey,
          status: missing.length > 0 ? "blocked" : "allowed",
          missingCodes: missing,
        });
      } catch {
        if (controller.signal.aborted) return;
        const fallbackBlocked = isFallbackKycBlocked(customer);
        setCheckResult({
          key: targetKey,
          status: fallbackBlocked ? "blocked" : "allowed",
          missingCodes: fallbackBlocked
            ? docCodes.length > 0
              ? docCodes
              : ["MemberKyc"]
            : [],
        });
      }
    };

    void run();
    return () => controller.abort();
  }, [custTypeCd, customer, enabled, settings]);

  if (!enabled) {
    return { status: "allowed", requiredCodes: [], missingCodes: [] };
  }
  if (!settings) {
    return {
      status: customer ? "loading" : "idle",
      requiredCodes: [],
      missingCodes: [],
    };
  }
  if (!settings.requireAccountOpenKyc) {
    return { status: "allowed", requiredCodes: [], missingCodes: [] };
  }
  if (!customer) {
    return { status: "idle", requiredCodes: settings.docCodes, missingCodes: [] };
  }
  if (!checkResult || checkResult.key !== customerKey) {
    return { status: "loading", requiredCodes: settings.docCodes, missingCodes: [] };
  }
  return {
    status: checkResult.status,
    requiredCodes: settings.docCodes,
    missingCodes: checkResult.missingCodes,
  };
}
