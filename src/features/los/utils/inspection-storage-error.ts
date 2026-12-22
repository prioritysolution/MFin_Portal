import { endpoints } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";

/** Laravel can wrap inspection upload storage failures as HTTP 422. */
export function getInspectionStorageError(error: unknown) {
  if (!isApiError(error) || error.status < 400 || error.upstream?.method !== "POST") return null;
  if (error.upstream.path !== endpoints.loanInspection.add && error.upstream.path !== endpoints.loanInspection.edit) return null;

  const message = error.upstream.message ?? error.message;
  const legacyDirectoryError = /^Unable to create a directory at\s+[^\r\n]*[\\/]loan[\\/]inspection(?:[\\/][^\r\n]*)?\.?$/i.test(message.trim());
  const inspectionUploadError = error.status >= 500 && /(?:inspection|evidence).{0,30}(?:storage|files|upload)|(?:save|store).{0,30}(?:inspection|evidence)/i.test(message);
  if (!legacyDirectoryError && !inspectionUploadError) return null;

  return {
    status: error.status,
    body: {
      success: false,
      message: "The server could not save the inspection files. Ask your administrator to check private upload storage.",
      code: "SERVER",
      errors: null,
      data: null,
    },
  };
}
