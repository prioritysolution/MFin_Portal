"use client";

import { useEffect } from "react";

type GlobalErrorProps = {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
};

function isConfigMessage(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    error.name === "EnvConfigError" ||
    msg.includes("environment configuration") ||
    msg.includes("next_public_") ||
    msg.includes("auth_session_secret")
  );
}

function isNetworkMessage(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("econnrefused") ||
    msg.includes("fetch failed") ||
    msg.includes("unreachable")
  );
}

export default function GlobalError({ error, retry, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error("[global-error]", error);
  }, [error]);

  const configError = isConfigMessage(error);
  const networkError = !configError && isNetworkMessage(error);

  const badge = configError
    ? "Configuration required"
    : networkError
      ? "Server unreachable"
      : "Service error";
  const title = configError
    ? "Application configuration is incomplete"
    : networkError
      ? "Unable to connect to the server"
      : "Something went wrong";
  const description = configError
    ? "Required environment settings are missing or invalid. Please check your configuration or contact your administrator."
    : networkError
      ? "The backend service is currently unreachable or timed out. Please check the server connection and try again."
      : "An unexpected error occurred while loading the application. Please try again.";

  const handleRetry = () => {
    if (retry) {
      retry();
      return;
    }
    if (reset) {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "24px 16px",
          backgroundColor: "#f8fafc",
          color: "#0f172a",
          fontFamily:
            'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        }}
      >
        <div
          role="alert"
          style={{
            width: "100%",
            maxWidth: "30rem",
            backgroundColor: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "24px",
            padding: "36px 28px",
            textAlign: "center",
            boxShadow: "0 12px 36px rgba(15, 23, 42, 0.08)",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              borderRadius: "9999px",
              backgroundColor: "#fff1f2",
              border: "1px solid #fecdd3",
              color: "#be123c",
              fontSize: "11px",
              fontWeight: 600,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              padding: "4px 12px",
            }}
          >
            {badge}
          </span>

          <h1
            style={{
              margin: "16px 0 8px",
              fontSize: "22px",
              fontWeight: 700,
              letterSpacing: "-0.02em",
              color: "#0f172a",
            }}
          >
            {title}
          </h1>

          <p
            style={{
              margin: "0 auto",
              maxWidth: "24rem",
              fontSize: "14px",
              lineHeight: 1.6,
              color: "#475569",
            }}
          >
            {description}
          </p>

          <div
            style={{
              marginTop: "24px",
              display: "flex",
              justifyContent: "center",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={handleRetry}
              style={{
                cursor: "pointer",
                border: "none",
                borderRadius: "12px",
                backgroundColor: "#0891b2",
                color: "#ffffff",
                fontSize: "14px",
                fontWeight: 600,
                padding: "10px 20px",
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
