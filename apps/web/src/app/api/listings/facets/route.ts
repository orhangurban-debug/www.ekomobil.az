import { NextResponse } from "next/server";
import { getListingFacets } from "@/server/listing-store";
import { parseListingSearchParams } from "@/lib/listing-search-params";

/** Filtr paneli üçün canlı say və qiymət histoqramı. Yalnız aktiv elanların aqreqatı, şəxsi data yoxdur. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const params: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    params[key] = value.slice(0, 120);
  });
  try {
    const facets = await getListingFacets(parseListingSearchParams(params));
    return NextResponse.json(
      { ok: true, ...facets },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("listing facets failed:", error);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
