import "server-only";

import { EnvConfigError } from "@/lib/config/env";

/** Add the server-to-server key only to requests explicitly targeting Laravel. */
export function laravelProxyHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init);
  const secret = process.env.FRONTEND_PROXY_SECRET;
  if (!secret) {
    headers.delete("X-Frontend-Proxy-Key");
    return headers;
  }
  if (secret.trim() !== secret || new TextEncoder().encode(secret).length < 32 || /[^\x20-\x7e]/.test(secret)) {
    throw new EnvConfigError("FRONTEND_PROXY_SECRET must be at least 32 bytes of printable ASCII.");
  }
  headers.set("X-Frontend-Proxy-Key", secret);
  return headers;
}
