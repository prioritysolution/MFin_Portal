import { endpoints } from "@/lib/api/endpoints";

export async function changePassword(input: { current_password: string; new_password: string; new_password_confirmation: string }) {
  const response = await fetch(endpoints.auth.changePassword, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const payload = await response.json().catch(() => ({})) as {
    success?: boolean;
    message?: string;
    errors?: { fieldErrors?: Record<string, string[]> } | null;
  };
  return { status: response.status, ok: response.ok && payload.success === true, message: payload.message, fieldErrors: payload.errors?.fieldErrors };
}
