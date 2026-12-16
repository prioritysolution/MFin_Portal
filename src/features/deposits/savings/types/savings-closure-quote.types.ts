export type SavingsClosureQuote = {
  accountId: number; closingDate: string; currentBalance: string; interestAllowed: boolean; rate: string;
  lastInterestDate: string | null; interestFromDate: string | null; interestDays: number; balanceDays: string;
  calculatedInterest: string;
};
