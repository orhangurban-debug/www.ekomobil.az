import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMarketSignal, estimateValuation, tierForRatio, type ComparableListing } from "./market-price";

const pool: ComparableListing[] = [18000, 19000, 20000, 21000, 22000, 40000].map((priceAzn, i) => ({
  id: `c${i}`,
  make: "Toyota",
  model: i === 5 ? "Land Cruiser" : "Prius",
  year: 2016 + (i % 2),
  priceAzn
}));

test("5-dən az oxşar elan varsa nişan yoxdur", () => {
  assert.equal(computeMarketSignal({ make: "Toyota", model: "Prius", year: 2016, priceAzn: 15000 }, pool.slice(0, 4)), undefined);
});

test("başqa model və uzaq il müqayisəyə düşmür", () => {
  const far = { id: "x", make: "Toyota", model: "Prius", year: 2010, priceAzn: 9000 };
  assert.equal(computeMarketSignal(far, pool), undefined);
});

test("median 20 000, qiymət 17 000 → əla qiymət, fərq −3 000", () => {
  const s = computeMarketSignal({ make: "toyota", model: "PRIUS", year: 2017, priceAzn: 17000 }, pool);
  assert.ok(s);
  assert.equal(s.tier, "great");
  assert.equal(s.medianAzn, 20000);
  assert.equal(s.diffAzn, -3000);
  assert.equal(s.sampleSize, 5);
});

test("elan özü ilə müqayisə olunmur", () => {
  const s = computeMarketSignal({ id: "c0", make: "Toyota", model: "Prius", year: 2016, priceAzn: 18000 }, pool);
  assert.equal(s, undefined);
});

test("pillə sərhədləri", () => {
  assert.equal(tierForRatio(0.95), "good");
  assert.equal(tierForRatio(1.0), "fair");
  assert.equal(tierForRatio(1.1), "high");
  assert.equal(tierForRatio(1.3), "overpriced");
});

test("qiymətləndirmə aralığı 25–75 faiz", () => {
  const v = estimateValuation({ make: "Toyota", model: "Prius", year: 2016 }, pool);
  assert.deepEqual(v, { lowAzn: 19000, medianAzn: 20000, highAzn: 21000, sampleSize: 5 });
});
