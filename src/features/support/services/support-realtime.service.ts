import "server-only";

import { api } from "@/lib/api/client";
import { endpoints, joinApiUrl } from "@/lib/api/endpoints";
import { ApiError, mapStatusToApiErrorCode } from "@/lib/api/errors";
import { getSessionUser } from "@/lib/auth/session";
import { getSupportApiConfig, supportClientListHeaders } from "@/lib/config/support-api";
import { mapSupportRealtime, supportAuthEndpoint } from "@/features/support/mappers/support-ticket.mapper";
import { readSupportClientToken } from "@/features/support/services/support-client-token";
import { TICKET_NUMBER_PATTERN } from "@/features/support/types/support-ticket.types";

const CUSTOMER_CHANNEL = /^private-customer\.[A-Za-z0-9._-]{1,120}$/;
const TICKET_CHANNEL = /^private-ticket\.\d{1,12}$/;
const SOCKET_ID = /^\d+\.\d+$/;

function supportCall(headers: HeadersInit) {
  return {
    baseUrl: getSupportApiConfig().url,
    headers,
  };
}

async function requireClient() {
  const user = await getSessionUser();
  if (!user) {
    throw new ApiError({
      message: "Unauthorized",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  const client = await readSupportClientToken(user.userId);
  if (!client) return null;
  return client;
}

/** Return the upstream error status; expose only public fields from successful configuration. */
export async function getSupportRealtime(number?: string | null, signal?: AbortSignal): Promise<{ status: number; body: unknown }> {
  const ticketNumber = number?.trim().toUpperCase() ?? "";
  if (ticketNumber && !TICKET_NUMBER_PATTERN.test(ticketNumber)) {
    throw new ApiError({
      message: "Ticket not found",
      status: 404,
      code: "NOT_FOUND",
    });
  }

  const user = await getSessionUser();
  const client = await requireClient();
  if (!user || !client) return { status: 401, body: { success: false, message: "Support session required", data: null } };
  const phone = client.phone.trim();
  if (!phone) return { status: 503, body: { success: false, message: "Support phone unavailable", data: null } };

  let config: ReturnType<typeof getSupportApiConfig>;
  try { config = getSupportApiConfig(); }
  catch { return { status: 503, body: { success: false, message: "Support configuration unavailable", data: null } }; }
  const url = new URL(joinApiUrl(config.url, endpoints.supportTicket.realtime));
  url.searchParams.set("phone", phone);
  if (ticketNumber) url.searchParams.set("number", ticketNumber);
  let response: Response;
  try {
    response = await fetch(url, { headers: supportClientListHeaders(config, client.token), cache: "no-store", redirect: "error", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000) });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: 502, body: { success: false, message: "Support backend unreachable", data: null } };
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) return { status: response.status, body: body ?? { success: false, message: "Support request failed", data: null } };
  const envelope = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const mapped = envelope.success === true ? mapSupportRealtime(envelope.data) : null;
  if (!mapped) return { status: 503, body: { success: false, message: "Realtime configuration unavailable", data: null } };
  return { status: response.status, body: { success: true, message: typeof envelope.message === "string" ? envelope.message : "Realtime ready", data: mapped } };
}

/**
 * Private-channel auth for Echo. The support API returns `{ auth }` here,
 * not the usual success envelope. Phone comes from the sealed client token.
 */
export async function authorizeSupportRealtime(input: unknown, signal?: AbortSignal): Promise<{ auth: string }> {
  const record =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const socketId = typeof record.socket_id === "string" ? record.socket_id.trim() : "";
  const channelName = typeof record.channel_name === "string" ? record.channel_name.trim() : "";
  if (!SOCKET_ID.test(socketId) || (!CUSTOMER_CHANNEL.test(channelName) && !TICKET_CHANNEL.test(channelName))) {
    throw new ApiError({
      message: "You do not have access to this action.",
      status: 403,
      code: "FORBIDDEN",
    });
  }

  const client = await requireClient();
  if (!client) {
    throw new ApiError({
      message: "Sign in is required.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }

  const config = getSupportApiConfig();
  const headers = supportClientListHeaders(config, client.token);
  const settings = await api.get<unknown>(endpoints.supportTicket.realtime, {
    ...supportCall(headers),
    expectEnvelope: true,
    signal,
    searchParams: { phone: client.phone || undefined },
  });
  const authUrl =
    supportAuthEndpoint(settings, config.url) ??
    joinApiUrl(config.url, endpoints.supportTicket.realtimeAuth);
  const response = await fetch(authUrl, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      socket_id: socketId,
      channel_name: channelName,
      phone: client.phone,
    }),
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    redirect: "error",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError({
      message: "You do not have access to this action.",
      status: response.status,
      code: mapStatusToApiErrorCode(response.status),
    });
  }
  const body = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
  const auth = typeof body.auth === "string" ? body.auth : "";
  if (!auth || auth.length > 2000) {
    throw new ApiError({
      message: "You do not have access to this action.",
      status: 403,
      code: "FORBIDDEN",
    });
  }
  return { auth };
}
