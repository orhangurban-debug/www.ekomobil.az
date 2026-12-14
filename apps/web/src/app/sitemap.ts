import type { MetadataRoute } from "next";
import { getPgPool } from "@/lib/postgres";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://ekomobil.az";

const STATIC_ROUTES: Array<{ path: string; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"]; priority: number }> = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/listings", changeFrequency: "hourly", priority: 0.9 },
  { path: "/sell", changeFrequency: "weekly", priority: 0.8 },
  { path: "/parts", changeFrequency: "hourly", priority: 0.85 },
  { path: "/auction", changeFrequency: "hourly", priority: 0.8 },
  { path: "/dealers", changeFrequency: "daily", priority: 0.7 },
  { path: "/services", changeFrequency: "daily", priority: 0.7 },
  { path: "/pricing", changeFrequency: "weekly", priority: 0.7 },
  { path: "/terms", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.5 },
  { path: "/rules", changeFrequency: "monthly", priority: 0.5 },
  { path: "/legal", changeFrequency: "monthly", priority: 0.5 },
  { path: "/refund-policy", changeFrequency: "monthly", priority: 0.5 }
];

// Elan statusları tez dəyişir (satılır, arxivlənir) — sitemap ən çox 10 dəqiqə köhnə qala bilər.
export const revalidate = 600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const urls: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${APP_URL}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority
  }));

  // Hər sorğu ayrıca try/catch-dədir: biri yıxılanda (məs. dealer_profiles-də olmayan
  // sütun) digərləri sitemap-dən sükutla itməsin və xəta loqda görünsün.
  try {
    const listings = await getPgPool().query<{ id: string; updated_at: Date | string | null }>(
      `
        SELECT id, updated_at
        FROM listings
        WHERE status = 'active'
        ORDER BY updated_at DESC
        LIMIT 5000
      `
    );

    for (const row of listings.rows) {
      urls.push({
        url: `${APP_URL}/listings/${row.id}`,
        lastModified: row.updated_at ? new Date(row.updated_at) : now,
        changeFrequency: "daily",
        priority: 0.8
      });
    }
  } catch (error) {
    console.error("[sitemap] listings query failed:", error);
  }

  try {
    // dealer_profiles cədvəlində updated_at sütunu yoxdur (yalnız created_at) — əvvəlki sorğu
    // həmişə xəta verirdi və salonlar sitemap-ə düşmürdü.
    const dealers = await getPgPool().query<{ id: string; last_modified: Date | string | null }>(
      `
        SELECT dp.id, GREATEST(dp.created_at, MAX(l.updated_at)) AS last_modified
        FROM dealer_profiles dp
        LEFT JOIN listings l ON l.dealer_profile_id = dp.id AND l.status = 'active'
        GROUP BY dp.id, dp.created_at
        ORDER BY last_modified DESC NULLS LAST
        LIMIT 2000
      `
    );

    for (const row of dealers.rows) {
      urls.push({
        url: `${APP_URL}/dealers/${row.id}`,
        lastModified: row.last_modified ? new Date(row.last_modified) : now,
        changeFrequency: "weekly",
        priority: 0.6
      });
    }
  } catch (error) {
    console.error("[sitemap] dealers query failed:", error);
  }

  return urls;
}
