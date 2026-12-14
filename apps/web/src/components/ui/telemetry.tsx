/**
 * Telemetriya imza komponentləri: etibar spidometri və bazar qiyməti zolağı.
 * Rənglər açıqlıqca da fərqlənir (mavi tünd, narıncı açıq) — rəng korluğunda da oxunur.
 */

export type PriceInsight = "below_market" | "market_rate" | "above_market";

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

const INSIGHT_META: Record<PriceInsight, { label: string; position: number; className: string }> = {
  below_market: { label: "Bazardan ucuz", position: 18, className: "text-[#0B5E87]" },
  market_rate: { label: "Bazar qiymətində", position: 50, className: "text-[#4A525E]" },
  above_market: { label: "Bazardan baha", position: 82, className: "text-[#C2410C]" }
};

export function marketInsightLabel(insight: PriceInsight): string {
  return INSIGHT_META[insight].label;
}

export function MarketMeter({
  insight,
  size = "sm",
  caption
}: {
  insight: PriceInsight;
  size?: "sm" | "lg";
  caption?: string;
}) {
  const meta = INSIGHT_META[insight];
  const barH = size === "lg" ? "h-2.5" : "h-1.5";
  const markH = size === "lg" ? "h-5 -top-[5px] w-1.5" : "h-3.5 -top-1 w-1";
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={`relative ${barH} rounded-full`}
        style={{ background: "linear-gradient(90deg,#0B5E87 0 33%,#CFC9BE 33% 66%,#C2410C 66%)" }}
        aria-hidden="true"
      >
        <span
          className={`absolute ${markH} rounded-full bg-[#0B0F14] ring-2 ring-white`}
          style={{ left: `calc(${meta.position}% - 2px)` }}
        />
      </div>
      <div className={`text-[13px] font-semibold ${meta.className}`}>
        {meta.label}
        {caption ? <span className="font-normal text-[#4A525E]"> · {caption}</span> : null}
      </div>
    </div>
  );
}
