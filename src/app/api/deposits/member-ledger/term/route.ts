import { NextResponse } from "next/server";
import { memberLedgerTxnQuery } from "@/features/deposits/member-ledger/member-ledger-query";
import { getMemberLedgerTransactions } from "@/features/deposits/member-ledger/services/member-ledger.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";

/** Laravel: GET /api/MemberLedgerTermTransactions */
export async function GET(request: Request) {
  try {
    const query = memberLedgerTxnQuery(request);
    const result = await getMemberLedgerTransactions({ ...query, section: "term" }, request.signal);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
