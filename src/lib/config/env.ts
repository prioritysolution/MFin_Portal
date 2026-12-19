import { z } from "zod";

/**
 * Public (browser-safe) environment variables only.
 * Never put secrets or AUTH_SESSION_SECRET in NEXT_PUBLIC_*.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_API_BASE_URL: z
    .string()
    .trim()
    .min(1, "NEXT_PUBLIC_API_BASE_URL is required")
    .url("NEXT_PUBLIC_API_BASE_URL must be a valid URL"),
  NEXT_PUBLIC_APP_ENV: z.enum(["development", "test", "production"]),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export type EnvIssue = {
  key: string;
  message: string;
};

export type EnvValidationResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; issues: EnvIssue[]; message: string };

export class EnvConfigError extends Error {
  readonly code = "ENV_CONFIG_ERROR" as const;
  readonly issues: readonly EnvIssue[];

  constructor(message: string, issues: readonly EnvIssue[] = []) {
    super(message);
    this.name = "EnvConfigError";
    this.issues = issues;
  }
}

export function isEnvConfigError(value: unknown): value is EnvConfigError {
  return (
    value instanceof EnvConfigError ||
    (typeof value === "object" &&
      value !== null &&
      (value as { code?: unknown }).code === "ENV_CONFIG_ERROR")
  );
}

/** Validate browser-safe environment variables without throwing at import time. */
export function validatePublicEnv(): EnvValidationResult<PublicEnv> {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  });

  if (!parsed.success) {
    const issues: EnvIssue[] = parsed.error.issues.map((issue) => ({
      key: issue.path.join(".") || "env",
      message: issue.message,
    }));
    const details = issues
      .map((issue) => `${issue.key}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      issues,
      message: `Invalid public environment configuration. ${details}`,
    };
  }

  return { ok: true, data: parsed.data };
}

/** Validate both public and required server-side environment variables without throwing. */
export function validateServerEnv(): EnvValidationResult<void> {
  const publicResult = validatePublicEnv();
  const issues: EnvIssue[] = publicResult.ok ? [] : [...publicResult.issues];

  const secret = process.env.AUTH_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    issues.push({
      key: "AUTH_SESSION_SECRET",
      message: "AUTH_SESSION_SECRET is required and must be at least 32 characters",
    });
  }

  if (issues.length > 0) {
    const details = issues
      .map((issue) => `${issue.key}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      issues,
      message: `Invalid environment configuration. ${details}`,
    };
  }

  return { ok: true, data: undefined };
}

export function getPublicEnv(): PublicEnv {
  const result = validatePublicEnv();
  if (!result.ok) {
    throw new EnvConfigError(result.message, result.issues);
  }
  return result.data;
}

/**
 * Lazily validated public env. Safe to import from Client, Server, and Edge modules
 * even when `.env` is missing; throws `EnvConfigError` only when an unconfigured
 * required value (such as `NEXT_PUBLIC_API_BASE_URL`) is actually accessed.
 */
export const env: PublicEnv = {
  get NEXT_PUBLIC_API_BASE_URL() {
    return getPublicEnv().NEXT_PUBLIC_API_BASE_URL;
  },
  get NEXT_PUBLIC_APP_ENV() {
    const raw = process.env.NEXT_PUBLIC_APP_ENV;
    if (raw === "development" || raw === "test" || raw === "production") {
      return raw;
    }
    return process.env.NODE_ENV === "production" ? "production" : "development";
  },
};

export function isProductionEnv(): boolean {
  return process.env.NEXT_PUBLIC_APP_ENV === "production";
}

/**
 * Server-only session sealing secret.
 * Readable in Route Handlers, Server Components, and Edge middleware.
 * Never expose via NEXT_PUBLIC_*.
 */
export function getAuthSessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new EnvConfigError(
      "AUTH_SESSION_SECRET is required and must be at least 32 characters. Do not use NEXT_PUBLIC_* for this value.",
      [
        {
          key: "AUTH_SESSION_SECRET",
          message: "AUTH_SESSION_SECRET is required and must be at least 32 characters",
        },
      ],
    );
  }
  return secret;
}
