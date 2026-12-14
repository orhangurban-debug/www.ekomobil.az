import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateCredit } from "./credit-estimate";

test("faizsiz kredit bərabər bölünür", () => {
  const r = estimateCredit({ priceAzn: 12000, downPaymentAzn: 0, annualRatePct: 0, months: 12 });
  assert.equal(r.monthlyAzn, 1000);
  assert.equal(r.totalInterestAzn, 0);
});

test("annuitet düsturu: 20 000 ₼, 18%, 36 ay ≈ 723 ₼", () => {
  const r = estimateCredit({ priceAzn: 25000, downPaymentAzn: 5000, annualRatePct: 18, months: 36 });
  assert.equal(r.principalAzn, 20000);
  assert.equal(r.monthlyAzn, 723);
  assert.ok(r.totalInterestAzn > 5900 && r.totalInterestAzn < 6100);
});

test("ilkin ödəniş qiymətdən çoxdursa kredit sıfırdır", () => {
  const r = estimateCredit({ priceAzn: 10000, downPaymentAzn: 15000, annualRatePct: 20, months: 24 });
  assert.deepEqual(r, { principalAzn: 0, monthlyAzn: 0, totalInterestAzn: 0 });
});
