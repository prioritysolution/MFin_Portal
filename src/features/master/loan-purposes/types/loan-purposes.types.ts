export type LoanPurposeDto = {
  purpose_id: number;
  purpose_name: string;
  purp_cate: number | null;
  project_required: boolean | null;
  verification_required: boolean;
  is_active: boolean;
  created_by?: number | null;
  created_at?: string | null;
};

export type LoanPurpose = {
  id: number;
  purposeName: string;
  purpCate: number | null;
  projectRequired: boolean | null;
  projectRequirementKnown?: boolean;
  verificationRequired: boolean;
  isActive: boolean;
  createdBy: number | null;
  createdAt: string | null;
};

export type LoanPurposeListQuery = {
  page?: number;
  perPage?: number;
  purposeId?: number;
  keyword?: string;
  /** 0 = inactive only, 1 = active only, undefined = both active and inactive. */
  isActive?: 0 | 1;
};

export type LoanPurposePaginationMeta = {
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
  hasMore: boolean;
};

export type LoanPurposeListResult = {
  items: LoanPurpose[];
  meta: LoanPurposePaginationMeta;
};

export type LoanPurposeSaveInput = {
  purposeId?: number;
  purposeName: string;
  purpCate: number | null;
  projectRequired: boolean;
  verificationRequired: boolean;
  isActive: boolean;
};
