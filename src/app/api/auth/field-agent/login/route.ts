import { handleBffLogin } from "@/features/auth/services/auth-bff";
import { endpoints } from "@/lib/api/endpoints";

export async function POST(request: Request) {
  return handleBffLogin(request, endpoints.auth.fieldAgentLogin);
}
