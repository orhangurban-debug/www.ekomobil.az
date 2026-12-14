/**
 * Telemetriya imza komponentləri: etibar spidometri və bazar qiyməti zolağı.
 * Rənglər açıqlıqca da fərqlənir (mavi tünd, narıncı açıq) — rəng korluğunda da oxunur.
 */

import { MARKET_TIER_LABEL, type MarketTier } from "@/lib/market-price";

export function TrustGauge({
  score,
  size = 40,
  tone = "light"
}: {
  score: number;
  size?: number;
  tone?: "light" | "dark";
}) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  const track = tone === "dark" ? "#2A313B" : "#E4E0D8";
  const fg = tone === "dark" ? "#F4F2EE" : "#0B0F14";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={`Etibar xalı: ${value}/100`}
      className="shrink-0"
    >
      <title>{`Etibar xalı: ${value}/100`}</title>
      <circle cx="20" cy="20" r="16" fill="none" stroke={track} strokeWidth="4" />
      <circle
        cx="20"
        cy="20"
        r="16"
        fill="none"
        stroke={fg}
        strokeWidth="4"
        pathLength={100}
        strokeDasharray={`${value} 100`}
        strokeLinecap="round"
        transform="rotate(-90 20 20)"
      />
      <text
        x="20"
        y="24"
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fill={fg}
        style={{ fontFamily: "var(--font-jetbrains), ui-monospace, monospace" }}
      >
        {value}
      </text>
    </svg>
  );
}

const TIER_META: Record<MarketTier, { position: number; className: string }> = {
  great: { position: 10, className: "text-[#0B5E87]" },
  good: { position: 30, className: "text-[#0B5E87]" },
  fair: { position: 50, className: "text-[#4A525E]" },
  high: { position: 70, className: "text-[#C2410C]" },
  overpriced: { position: 90, className: "text-[#C2410C]" }
};

/** 5 pilləli bazar zolağı: Əla / Yaxşı / Bazar / Baha / Çox baha. */
export function MarketMeter({
  tier,
  size = "sm",
  caption
}: {
  tier: MarketTier;
  size?: "sm" | "lg";
  caption?: string;
}) {
  const meta = TIER_META[tier];
  const barH = size === "lg" ? "h-2.5" : "h-1.5";
  const markH = size === "lg" ? "h-5 -top-[5px] w-1.5" : "h-3.5 -top-1 w-1";
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={`relative ${barH} rounded-full`}
        style={{
          background:
            "linear-gradient(90deg,#08415E 0 20%,#0B5E87 20% 40%,#CFC9BE 40% 60%,#E8915F 60% 80%,#C2410C 80%)"
        }}
        aria-hidden="true"
      >
        <span
          className={`absolute ${markH} rounded-full bg-[#0B0F14] ring-2 ring-white`}
          style={{ left: `calc(${meta.position}% - 2px)` }}
        />
      </div>
      <div className={`text-[13px] font-semibold ${meta.className}`}>
        {MARKET_TIER_LABEL[tier]}
        {caption ? <span className="font-normal text-[#4A525E]"> · {caption}</span> : null}
      </div>
    </div>
  );
}
