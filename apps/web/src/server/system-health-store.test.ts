import test from "node:test";
import assert from "node:assert/strict";
import { summarizePayments, worstLevel } from "./system-health-store";
import sitemap from "@/app/sitemap";

delete (process.env as Record<string, string | undefined>).DATABASE_URL;

test("sağlamlıq: ən pis səviyyə seçilir", () => {
  assert.equal(worstLevel(["ok", "ok"]), "ok");
  assert.equal(worstLevel(["ok", "warn"]), "warn");
  assert.equal(worstLevel(["warn", "fail", "ok"]), "fail");
});

test("sağlamlıq: ödəniş xülasəsi son 24 saatı və ilişib qalanları sayır", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const summary = summarizePayments(
    [
      { status: "succeeded", createdAt: ago(1) },
      { status: "held", createdAt: ago(2) },
      { status: "failed", createdAt: ago(3) },
      { status: "redirect_ready", createdAt: ago(0.2) }, // təzə, ilişməyib
      { status: "pending", createdAt: ago(5) }, // 1 saatdan çox gözləyir
      { status: "succeeded", createdAt: ago(30) } // 24 saatdan köhnə
    ],
    now
  );
  assert.deepEqual(summary, { total: 5, succeeded: 2, failed: 1, pending: 2, stuckPending: 1 });
});

test("sitemap: baza əlçatmaz olanda statik səhifələr (salonlar daxil) qalır", async () => {
  const urls = (await sitemap()).map((entry) => entry.url);
  for (const path of ["/", "/listings", "/dealers", "/services", "/auction"]) {
    assert.ok(urls.some((url) => url.endsWith(path)), `${path} sitemap-də olmalıdır`);
  }
});
