/**
 * Avtokredit üçün təxmini aylıq ödəniş (annuitet düsturu).
 * Bu yalnız istiqamət verir: real faiz, komissiya və sığorta banka görə dəyişir.
 */
export interface CreditEstimateInput {
  priceAzn: number;
  downPaymentAzn: number;
  annualRatePct: number;
  months: number;
}

export interface CreditEstimate {
  principalAzn: number;
  monthlyAzn: number;
  totalInterestAzn: number;
}

export function estimateCredit({ priceAzn, downPaymentAzn, annualRatePct, months }: CreditEstimateInput): CreditEstimate {
  const principal = Math.max(0, priceAzn - Math.max(0, downPaymentAzn));
  const n = Math.max(1, Math.round(months));
  if (principal === 0) return { principalAzn: 0, monthlyAzn: 0, totalInterestAzn: 0 };
  const r = Math.max(0, annualRatePct) / 100 / 12;
  const monthly = r === 0 ? principal / n : (principal * r) / (1 - Math.pow(1 + r, -n));
  return {
    principalAzn: Math.round(principal),
    monthlyAzn: Math.round(monthly),
    totalInterestAzn: Math.round(monthly * n - principal)
  };
}
