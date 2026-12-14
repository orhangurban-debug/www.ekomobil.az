"use client";

import { useId, useState } from "react";
import { estimateCredit } from "@/lib/credit-estimate";
import { formatThousands } from "@/lib/format-mileage";

const TERMS = [12, 24, 36, 48, 60] as const;
/** Başlanğıc faiz yalnız nümunədir; istifadəçi bankın təklifinə görə dəyişə bilər. */
const DEFAULT_RATE = 18;

function azn(value: number): string {
  return `${formatThousands(value)}\u00A0₼`;
}

export function ListingCreditCalculator({ priceAzn }: { priceAzn: number }) {
  const uid = useId();
  const [downPct, setDownPct] = useState(30);
  const [months, setMonths] = useState<number>(36);
  const [rate, setRate] = useState(DEFAULT_RATE);

  const downPayment = Math.round((priceAzn * downPct) / 100);
  const result = estimateCredit({ priceAzn, downPaymentAzn: downPayment, annualRatePct: rate, months });

  return (
    <section aria-labelledby={`${uid}-title`} className="card p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`${uid}-title`} className="font-semibold text-[#0B0F14]">Kredit hesablayıcı</h2>
        <span className="eyebrow">Təxmini</span>
      </div>

      <div className="mt-4 rounded-2xl bg-[#0B0F14] p-4 text-[#F4F2EE]">
        <div className="text-xs text-[#B9C0CA]">Aylıq ödəniş</div>
        <div className="font-data mt-1 text-3xl font-bold tracking-tight" aria-live="polite">
          {azn(result.monthlyAzn)}
        </div>
        <div className="mt-1 text-xs text-[#B9C0CA]">
          Kredit məbləği {azn(result.principalAzn)} · faiz cəmi {azn(result.totalInterestAzn)}
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <div className="flex items-center justify-between text-sm">
            <label htmlFor={`${uid}-down`} className="text-[#4A525E]">İlkin ödəniş</label>
            <span className="font-data text-[#0B0F14]">{downPct}% · {azn(downPayment)}</span>
          </div>
          <input
            id={`${uid}-down`}
            type="range"
            min={0}
            max={90}
            step={5}
            value={downPct}
            onChange={(e) => setDownPct(Number(e.target.value))}
            className="mt-2 w-full accent-[#0B5E87]"
          />
        </div>

        <fieldset>
          <legend className="text-sm text-[#4A525E]">Müddət</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {TERMS.map((term) => (
              <button
                key={term}
                type="button"
                aria-pressed={months === term}
                onClick={() => setMonths(term)}
                className={months === term ? "chip chip-active" : "chip"}
              >
                {term} ay
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex items-center justify-between gap-3 text-sm">
          <label htmlFor={`${uid}-rate`} className="text-[#4A525E]">İllik faiz</label>
          <div className="flex items-center gap-1.5">
            <input
              id={`${uid}-rate`}
              type="number"
              inputMode="decimal"
              min={0}
              max={60}
              step={0.5}
              value={rate}
              onChange={(e) => setRate(Math.min(60, Math.max(0, Number(e.target.value) || 0)))}
              className="input-field font-data w-20 py-1.5 text-right"
            />
            <span className="text-[#4A525E]">%</span>
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-[#4A525E]">
        Hesablama istiqamət üçündür. Faiz, komissiya və sığorta banka görə dəyişir; dəqiq şərtləri satıcı və ya bankdan öyrənin.
      </p>
    </section>
  );
}
