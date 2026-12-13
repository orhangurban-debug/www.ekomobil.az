import test from "node:test";
import assert from "node:assert/strict";
import type { AuctionDepositRecord, AuctionDepositStatus } from "@/lib/auction";
import { getAuctionDepositsMemory } from "./auction-memory";
import { finalizeAuctionDeposit } from "./auction-payment-store";
import { settleHeldDepositsForAuctionOutcome } from "./auction-deposit-settlement-store";
import { pickClosedStatus } from "./auction-close-worker";
import { runAuctionBidPreflight } from "./auction-bid-preflight";

// Bazasız: auksion store-ları inkişaf rejimində in-memory fallback istifadə edir.
delete (process.env as Record<string, string | undefined>).DATABASE_URL;
(process.env as Record<string, string | undefined>).NODE_ENV = "test";

let seq = 0;
function seedDeposit(input: { auctionId: string; bidderUserId: string; status: AuctionDepositStatus }): AuctionDepositRecord {
  const now = new Date().toISOString();
  const deposit: AuctionDepositRecord = {
    id: `dep-${++seq}`,
    auctionId: input.auctionId,
    bidderUserId: input.bidderUserId,
    amountAzn: 100,
    provider: "kapital_bank",
    status: input.status,
    createdAt: now,
    updatedAt: now
  };
  getAuctionDepositsMemory().unshift(deposit);
  return deposit;
}

test("auksion depoziti: uğurlu callback → held, uğursuz → failed, ləğv → cancelled", async () => {
  const a = seedDeposit({ auctionId: "auc-1", bidderUserId: "b1", status: "redirect_ready" });
  assert.equal((await finalizeAuctionDeposit({ depositId: a.id, status: "succeeded", paymentReference: "ref-a" })).deposit?.status, "held");

  const b = seedDeposit({ auctionId: "auc-1", bidderUserId: "b2", status: "pending" });
  assert.equal((await finalizeAuctionDeposit({ depositId: b.id, status: "failed" })).deposit?.status, "failed");

  const c = seedDeposit({ auctionId: "auc-1", bidderUserId: "b3", status: "pending" });
  assert.equal((await finalizeAuctionDeposit({ depositId: c.id, status: "cancelled" })).deposit?.status, "cancelled");
});

test("auksion depoziti: uğursuz ödənişdən sonra təkrar cəhd uğurlu ola bilər", async () => {
  const d = seedDeposit({ auctionId: "auc-2", bidderUserId: "b1", status: "failed" });
  assert.equal((await finalizeAuctionDeposit({ depositId: d.id, status: "succeeded" })).deposit?.status, "held");
});

test("auksion depoziti: yekunlaşmış depozit təkrar callback ilə dəyişmir", async () => {
  for (const status of ["held", "returned", "forfeited", "cancelled"] as const) {
    const dep = seedDeposit({ auctionId: "auc-3", bidderUserId: `b-${status}`, status });
    const again = await finalizeAuctionDeposit({ depositId: dep.id, status: "succeeded" });
    assert.equal(again.ok, true);
    assert.equal(again.deposit?.status, status, `${status} dəyişməməlidir`);
    const cancel = await finalizeAuctionDeposit({ depositId: dep.id, status: "cancelled" });
    assert.equal(cancel.deposit?.status, status, `${status} ləğv ilə dəyişməməlidir`);
  }
});

test("auksion depoziti: naməlum depozit xəta qaytarır", async () => {
  const result = await finalizeAuctionDeposit({ depositId: "nope", status: "succeeded" });
  assert.equal(result.ok, false);
});

test("depozit hesablaşması: satışsız bağlanışda bütün held depozitlər qaytarılır", async () => {
  const x = seedDeposit({ auctionId: "auc-4", bidderUserId: "b1", status: "held" });
  const y = seedDeposit({ auctionId: "auc-4", bidderUserId: "b2", status: "held" });
  const pending = seedDeposit({ auctionId: "auc-4", bidderUserId: "b3", status: "pending" });
  const result = await settleHeldDepositsForAuctionOutcome({ auctionId: "auc-4", outcomeStatus: "not_met_reserve" });
  assert.deepEqual(result, { returned: 2, forfeited: 0 });
  assert.equal(x.status, "returned");
  assert.equal(y.status, "returned");
  assert.equal(pending.status, "pending");
});

test("depozit hesablaşması: no_show-da qalibin depoziti tutulur, digərləri qaytarılır", async () => {
  const winner = seedDeposit({ auctionId: "auc-5", bidderUserId: "winner", status: "held" });
  const loser = seedDeposit({ auctionId: "auc-5", bidderUserId: "loser", status: "held" });
  const result = await settleHeldDepositsForAuctionOutcome({
    auctionId: "auc-5",
    outcomeStatus: "no_show",
    winnerUserId: "winner"
  });
  assert.deepEqual(result, { returned: 1, forfeited: 1 });
  assert.equal(winner.status, "forfeited");
  assert.equal(loser.status, "returned");
});

test("depozit hesablaşması: müayinə gözləyən hərracda depozitlərə toxunulmur", async () => {
  const held = seedDeposit({ auctionId: "auc-6", bidderUserId: "b1", status: "held" });
  const result = await settleHeldDepositsForAuctionOutcome({
    auctionId: "auc-6",
    outcomeStatus: "ended_pending_inspection",
    winnerUserId: "b1"
  });
  assert.deepEqual(result, { returned: 0, forfeited: 0 });
  assert.equal(held.status, "held");
});

test("hərrac bağlanışı: təklif yoxdursa satışsız", () => {
  assert.deepEqual(
    pickClosedStatus({ currentBidAzn: null, reservePriceAzn: 10000, currentBidderUserId: null }),
    { status: "not_met_reserve", winnerUserId: null }
  );
});

test("hərrac bağlanışı: rezerv yoxdursa və ya qarşılanıbsa qalib müayinəyə keçir", () => {
  for (const reserve of [null, 0, 10000]) {
    const result = pickClosedStatus({ currentBidAzn: 10000, reservePriceAzn: reserve, currentBidderUserId: "u1" });
    assert.equal(result.status, "ended_pending_inspection");
    assert.equal(result.winnerUserId, "u1");
    assert.ok(result.inspectionDeadlineAt, "24 saatlıq müayinə müddəti təyin olunmalıdır");
    const hours = (new Date(result.inspectionDeadlineAt!).getTime() - Date.now()) / 3_600_000;
    assert.ok(hours > 23.9 && hours <= 24, `müayinə müddəti ~24 saat olmalıdır, ${hours}`);
  }
});

test("hərrac bağlanışı: rezervə 5%-dən az çatmırsa satıcı təsdiqi, çox çatmırsa satışsız", () => {
  assert.deepEqual(
    pickClosedStatus({ currentBidAzn: 9600, reservePriceAzn: 10000, currentBidderUserId: "u1" }),
    { status: "pending_seller_approval", winnerUserId: "u1" }
  );
  assert.deepEqual(
    pickClosedStatus({ currentBidAzn: 9000, reservePriceAzn: 10000, currentBidderUserId: "u1" }),
    { status: "not_met_reserve", winnerUserId: null }
  );
});

test("bid preflight: istifadəçi təsdiqlənə bilmirsə təklif rədd edilir (fail-closed)", async () => {
  // Baza əlçatmazdırsa preflight ya xəta atır (route 500), ya da ok:false qaytarır —
  // heç vaxt ok:true (təklif keçir) qaytarmamalıdır.
  const result = await runAuctionBidPreflight({
    userId: "unknown-user",
    auctionId: "00000000-0000-0000-0000-000000000000"
  }).catch(() => ({ ok: false as const }));
  assert.equal(result.ok, false);
});
