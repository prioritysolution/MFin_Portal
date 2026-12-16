import { AgentCommissionEditPage } from "@/features/master/agent-commission/AgentCommissionEditPage";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AgentCommissionEditPage id={id} />;
}
