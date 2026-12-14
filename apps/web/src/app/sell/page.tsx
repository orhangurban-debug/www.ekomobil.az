import Link from "next/link";
import type { Metadata } from "next";
import { ValuationForm } from "@/components/sell/valuation-form";
import { getValuation, YEAR_WINDOW, type ValuationResult } from "@/server/market-price-store";
import { MIN_COMPARABLES } from "@/lib/market-price";
import { formatMileageKm, formatThousands } from "@/lib/format-mileage";
import { parsePublishPrefill, publishPrefillQuery } from "@/lib/publish-prefill";

export const metadata: Metadata = {
  title: "Maşınım neçəyə gedər? Pulsuz qiymətləndirmə",
  description:
    "Marka, model, il və yürüşü seçin: EkoMobil-dəki oxşar elanlara əsasən maşınınızın bazar qiymət aralığını dərhal görün. Qeydiyyat tələb olunmur.",
  alternates: { canonical: "/sell" }
};

const azn = (v: number) => `${formatThousands(v)} ₼`;

const STEPS = [
  { n: "01", title: "Qiyməti öyrən", text: "Oxşar elanlara əsasən aralıq. Qeydiyyat lazım deyil." },
  { n: "02", title: "Şəkilləri çək", text: "8 bucaq bələdçisi ilə: alıcı maşını 360° fırladır." },
  { n: "03", title: "Elanı yerləşdir", text: "Məlumatlar formaya özü keçir, qalan bir neçə sahədir." }
];

export default async function SellPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const input = parsePublishPrefill(params);
  const canEstimate = Boolean(input.make && input.model && input.year);

  let result: ValuationResult | null = null;
  let failed = false;
  if (canEstimate) {
    try {
      result = await getValuation({ make: input.make!, model: input.model!, year: input.year! });
    } catch (error) {
      console.error("valuation failed:", error);
      failed = true;
    }
  }

  const publishHref = `/publish?${publishPrefillQuery({ ...input, priceAzn: result?.range?.medianAzn })}`;

  return (
    <div>
      <section className="bg-[#0B0F14] text-[#F4F2EE]">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <p className="eyebrow text-[#4DB8E8]">Satıcılar üçün · pulsuz</p>
          <h1 className="font-display mt-3 max-w-3xl text-3xl font-semibold leading-tight sm:text-5xl">
            Maşınım neçəyə gedər?
          </h1>
          <p className="mt-4 max-w-2xl text-[#B9C0CA]">
            Dörd sahəni seçin, EkoMobil-dəki oxşar elanlara əsasən bazar aralığını dərhal görün. Sonra bir düymə ilə
            həmin məlumatlarla elan yerləşdirin.
          </p>
          <div className="mt-8 rounded-[28px] border border-[#2A313B] bg-[#161B22] p-4 sm:p-6">
            <ValuationForm initial={input} />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {canEstimate && (
          <section aria-live="polite" aria-labelledby="valuation-result" className="mb-12">
            <h2 id="valuation-result" className="section-title">
              {input.make} {input.model}, {input.year}
              {input.mileageKm !== undefined ? ` · ${formatMileageKm(input.mileageKm)}` : ""}
            </h2>

            {failed ? (
              <div className="card mt-4 p-6 text-sm text-[#4A525E]">
                Qiymətləndirmə müvəqqəti alınmadı. Bir az sonra yenidən yoxlayın.
              </div>
            ) : result?.range ? (
              <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
                <div className="rounded-[28px] bg-[#0B0F14] p-6 text-[#F4F2EE] sm:p-8">
                  <p className="eyebrow text-[#4DB8E8]">Bazar aralığı</p>
                  <p className="font-data mt-3 text-3xl font-bold tracking-tight sm:text-5xl">
                    {azn(result.range.lowAzn)} – {azn(result.range.highAzn)}
                  </p>
                  <div className="relative mt-6 h-2.5 rounded-full bg-[#2A313B]" aria-hidden="true">
                    <span className="absolute inset-y-0 left-1/4 right-1/4 rounded-full bg-[#4DB8E8]" />
                    <span className="absolute -top-[5px] left-1/2 h-5 w-1.5 -translate-x-1/2 rounded-full bg-[#F4F2EE]" />
                  </div>
                  <p className="font-data mt-3 text-sm text-[#B9C0CA]">
                    Orta: {azn(result.range.medianAzn)} · {result.range.sampleSize} oxşar elan (il ±{YEAR_WINDOW})
                  </p>
                  <p className="mt-4 text-xs leading-relaxed text-[#9AA3AE]">
                    Bu, satış qiyməti yox, aktiv elanların orta yarısıdır. Yürüş, vəziyyət, rəng və komplektasiya
                    qiyməti hər iki tərəfə dəyişə bilər.
                  </p>
                </div>
                <div className="card flex flex-col justify-between gap-4 p-6">
                  <div>
                    <h3 className="font-semibold text-[#0B0F14]">Bu qiymətə elan yerləşdir</h3>
                    <p className="mt-2 text-sm text-[#4A525E]">
                      Marka, model, il, yürüş və orta qiymət ({azn(result.range.medianAzn)}) formaya özü keçir.
                      Qiyməti istədiyiniz kimi dəyişə bilərsiniz.
                    </p>
                  </div>
                  <Link href={publishHref} className="btn-dark justify-center py-3">Elanı yarat</Link>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
                <div className="card p-6">
                  <p className="eyebrow">Data azdır</p>
                  <p className="mt-3 text-[#0B0F14]">
                    Bu model üçün hələ etibarlı aralıq vermək üçün kifayət qədər elan yoxdur
                    {result ? ` (saytda ${result.modelListingCount} aktiv elan, ən azı ${MIN_COMPARABLES} lazımdır)` : ""}.
                  </p>
                  <p className="mt-2 text-sm text-[#4A525E]">
                    Uydurma rəqəm göstərmirik. Elanınız bu modelin ilk elanlarından biri olacaq və daha çox diqqət çəkəcək.
                  </p>
                </div>
                <div className="card flex flex-col justify-between gap-4 p-6">
                  <h3 className="font-semibold text-[#0B0F14]">Yenə də elan yerləşdir</h3>
                  <Link href={publishHref} className="btn-dark justify-center py-3">Elanı yarat</Link>
                </div>
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="sell-steps">
          <h2 id="sell-steps" className="section-title">Necə işləyir</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="card p-6">
                <span className="font-data text-sm text-[#0B5E87]">{s.n}</span>
                <h3 className="mt-2 font-semibold text-[#0B0F14]">{s.title}</h3>
                <p className="mt-1 text-sm text-[#4A525E]">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
