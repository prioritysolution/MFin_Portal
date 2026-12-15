export type ReportKind = "group-members" | "new-customers" | "savings-collection";
export type ReportRow = {
  group_id: number | null; group_code: string | null; group_name: string | null;
  member_id: number | null; member_code: string | null; ref_no: string | null; member_name: string | null;
  father_guardian_name: string | null; date_of_birth: string | null; gender: string | null; contact_no: string | null;
  joining_date: string | null; address: string | null; pan_no: string | null; aadhaar_no: string | null;
  voter_id_no: string | null; occupation: string | null; admission_fees: string | null; bank_name: string | null;
  ifsc: string | null; account_no: string | null; nominee_registered: string | null; status_cd: number | null; status: string | null;
  account_id: number | null; transaction_id: number | null; date: string | null; particulars: string | null;
  deposit: string | null; withdrawal: string | null; savings_balance: string | null;
};
export type ReportResult = { items: ReportRow[]; meta: { total: number; page: number; perPage: number; lastPage: number } };
