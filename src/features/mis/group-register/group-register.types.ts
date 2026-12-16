export type GroupRegisterRow = {
  groupId: number;
  groupCode: string;
  referenceNo: string;
  groupName: string;
  branchName: string;
  formationDate: string | null;
  memberCount: number;
  address: string;
  officerName: string;
  meetingDay: string;
  meetingTime: string;
  statusCode: number | null;
  status: string | null;
};

export type GroupRegisterResult = {
  items: GroupRegisterRow[];
  meta: { total: number; page: number; perPage: number; lastPage: number; nextPage: number | null };
};
