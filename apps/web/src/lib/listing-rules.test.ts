import test from "node:test";
import assert from "node:assert/strict";
import { canViewListingDetail } from "./listing-visibility";
import { listingPlanPriorityOrderSql } from "./listing-plan-order";
import { calculatePlanExpiry, isPaidPlan, shouldArchiveListing } from "./listing-plans";

test("elan görünürlüyü: aktiv elan hamıya, qeyri-aktiv yalnız sahib və moderatora", () => {
  assert.equal(canViewListingDetail({ status: "active", isOwner: false }), true);
  for (const status of ["pending_review", "rejected", "archived", "sold", "draft"]) {
    assert.equal(canViewListingDetail({ status, isOwner: false }), false, `anonim: ${status}`);
    assert.equal(canViewListingDetail({ status, isOwner: false, viewerRole: "viewer" }), false, `viewer: ${status}`);
    assert.equal(canViewListingDetail({ status, isOwner: false, viewerRole: "dealer" }), false, `dealer: ${status}`);
    assert.equal(canViewListingDetail({ status, isOwner: true, viewerRole: "viewer" }), true, `sahib: ${status}`);
    assert.equal(canViewListingDetail({ status, isOwner: false, viewerRole: "admin" }), true, `admin: ${status}`);
    assert.equal(canViewListingDetail({ status, isOwner: false, viewerRole: "support" }), true, `support: ${status}`);
  }
});

test("VIP sıralaması: müddəti bitmiş plan pulsuz kimi sıralanır", () => {
  const sql = listingPlanPriorityOrderSql("l");
  assert.match(sql, /l\.plan_expires_at < NOW\(\) THEN 3/);
  assert.match(sql, /WHEN 'vip' THEN 1 WHEN 'standard' THEN 2 ELSE 3/);
  assert.throws(() => listingPlanPriorityOrderSql("l; DROP TABLE listings"));
});

test("elan planları: ödənişli planlar və müddət", () => {
  assert.equal(isPaidPlan("free"), false);
  assert.equal(isPaidPlan("standard"), true);
  assert.equal(isPaidPlan("vip"), true);
  const now = Date.now();
  for (const plan of ["free", "standard", "vip"] as const) {
    assert.ok(calculatePlanExpiry(plan).getTime() > now, `${plan} müddəti gələcəkdə olmalıdır`);
  }
});

test("elan arxivi: müddəti keçmiş elan arxivlənir, təzəsi yox", () => {
  const past = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
  const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  assert.equal(shouldArchiveListing(past, "free"), true);
  assert.equal(shouldArchiveListing(future, "vip"), false);
});
