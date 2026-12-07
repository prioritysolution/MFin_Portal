import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ApiError } from "@/lib/api/errors";

export const GROUP_KYC_FILE_PATH = /^group-kyc\/([1-9]\d*)\/[0-9a-f-]{36}\.(jpg|png|pdf)$/;

export function groupKycStoragePath(relative: string): string {
  const root = path.resolve(process.cwd(), "storage");
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep)) {
    throw new ApiError({ message: "Invalid file", status: 422, code: "VALIDATION" });
  }
  return full;
}

export async function readGroupKycFile(relative: string): Promise<Response> {
  if (!GROUP_KYC_FILE_PATH.test(relative)) {
    throw new ApiError({ message: "Invalid file", status: 404, code: "NOT_FOUND" });
  }
  const bytes = await readFile(groupKycStoragePath(relative)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    throw new ApiError({ message: "File not found", status: 404, code: "NOT_FOUND" });
  });
  const extension = path.extname(relative);
  const type = extension === ".png" ? "image/png" : extension === ".pdf" ? "application/pdf" : "image/jpeg";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
