import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";
import { GroupRegisterView } from "@/features/mis/group-register/GroupRegisterView";

export default async function Page() {
  const user = await getSessionUser();
  return <GroupRegisterView canPickBranch={Boolean(user && isHeadOfficeUser(user))} />;
}
