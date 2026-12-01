import { LoanRoiSlabsView } from "@/features/master/loan-roi-slabs";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return <LoanRoiSlabsView initialTab={(await searchParams).tab} chargesEnabled={process.env.LOAN_SLAB_CHARGES_DEPLOYED === "true"} termsEnabled={process.env.LOAN_SLAB_CHARGE_TERMS_DEPLOYED === "true"} />;
}
