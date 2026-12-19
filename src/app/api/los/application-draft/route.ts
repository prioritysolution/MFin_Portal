import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { getAuthSessionSecret } from "@/lib/config/env";
import { toBffErrorResponse } from "@/lib/api/bff-response";

// The browser holds only authenticated ciphertext; the key is tied to the
// Laravel login session and is never returned to the browser.
export async function POST(request: Request) {
  try {
    const session = await requireAuthSession();
    const body = await request.json() as { action?: string; draft?: unknown; sealed?: string };
    const key = createHmac("sha256", getAuthSessionSecret()).update("loan-draft-v1\0").update(session.token).digest();
    if (body.action === "seal") {
      const plaintext = JSON.stringify(body.draft);
      if (!plaintext || Buffer.byteLength(plaintext) > 500_000) return NextResponse.json({ success: false, message: "Draft is too large" }, { status: 422 });
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return NextResponse.json({ success: true, data: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url") }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "open" && typeof body.sealed === "string" && body.sealed.length <= 700_000) {
      const bytes = Buffer.from(body.sealed, "base64url");
      if (bytes.length < 29) throw new Error("Invalid draft");
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
      return NextResponse.json({ success: true, data: JSON.parse(plaintext) }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ success: false, message: "Invalid draft request" }, { status: 422 });
  } catch (error) { return toBffErrorResponse(error); }
}
