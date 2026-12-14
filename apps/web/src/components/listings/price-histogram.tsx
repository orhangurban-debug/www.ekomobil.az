"use client";

import { useId } from "react";
import { formatThousands } from "@/lib/format-mileage";

export interface PriceDistribution {
  min: number;
  max: number;
  buckets: number[];
}

/** Sütunun sərhədini yuvarlaq rəqəmə çəkir (slayder dəyərləri "23 417" kimi olmasın). */
function niceStep(range: number): number {
  if (range <= 20_000) return 500;
  if (range <= 100_000) return 1_000;
  return 5_000;
}

/**
 * Qiymət histoqramı + iki tutacaqlı slayder. Seçilmiş aralıq Xəzər mavisi, qalan hissə boz.
 * Klaviatura: hər tutacaq adi range input-dur (ox düymələri, Home/End).
 */
export function PriceHistogram({
  distribution,
  minPrice,
  maxPrice,
  onChange
}: {
  distribution: PriceDistribution;
  minPrice?: number;
  maxPrice?: number;
  onChange: (min: number | undefined, max: number | undefined) => void;
}) {
  const uid = useId();
  const { min, max, buckets } = distribution;
  const step = niceStep(max - min);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const range = Math.max(1, hi - lo);
  const selMin = Math.max(lo, Math.min(minPrice ?? lo, hi));
  const selMax = Math.min(hi, Math.max(maxPrice ?? hi, lo));
  const peak = Math.max(1, ...buckets);
  const bucketWidth = (max - min) / buckets.length || 1;

  function commit(nextMin: number, nextMax: number) {
    onChange(nextMin <= lo ? undefined : nextMin, nextMax >= hi ? undefined : nextMax);
  }

  return (
    <div className="space-y-2">
      <div className="flex h-14 items-end gap-[2px]" aria-hidden="true">
        {buckets.map((count, i) => {
          const from = min + i * bucketWidth;
          const to = from + bucketWidth;
          const inside = to >= selMin && from <= selMax;
          return (
            <span
              key={i}
              className={`flex-1 rounded-t-sm ${inside ? "bg-[#4DB8E8]" : "bg-[#D9D4CB]"}`}
              style={{ height: `${count === 0 ? 2 : Math.max(8, (count / peak) * 100)}%` }}
            />
          );
        })}
      </div>
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#E4E0D8]" />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#0B0F14]"
          style={{ left: `${((selMin - lo) / range) * 100}%`, right: `${100 - ((selMax - lo) / range) * 100}%` }}
        />
        <input
          id={`${uid}-min`}
          type="range"
          min={lo}
          max={hi}
          step={step}
          value={selMin}
          aria-label="Minimum qiymət"
          aria-valuetext={`${formatThousands(selMin)} manat`}
          onChange={(e) => commit(Math.min(Number(e.target.value), selMax - step), selMax)}
          className="range-thumb absolute inset-0 w-full"
        />
        <input
          id={`${uid}-max`}
          type="range"
          min={lo}
          max={hi}
          step={step}
          value={selMax}
          aria-label="Maksimum qiymət"
          aria-valuetext={`${formatThousands(selMax)} manat`}
          onChange={(e) => commit(selMin, Math.max(Number(e.target.value), selMin + step))}
          className="range-thumb absolute inset-0 w-full"
        />
      </div>
      <div className="font-data flex justify-between text-xs text-[#4A525E]">
        <span>{formatThousands(selMin)} ₼</span>
        <span>{selMax >= hi ? `${formatThousands(hi)}+ ₼` : `${formatThousands(selMax)} ₼`}</span>
      </div>
    </div>
  );
}
