import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePublishPrefill, publishPrefillQuery } from "./publish-prefill";

test("düzgün parametrlər oxunur və geri qurulur", () => {
  const p = parsePublishPrefill({ make: "Toyota", model: "Prius", year: "2016", mileage: "142000", price: "20500" });
  assert.deepEqual(p, { make: "Toyota", model: "Prius", year: 2016, mileageKm: 142000, priceAzn: 20500 });
  assert.equal(publishPrefillQuery(p), "make=Toyota&model=Prius&year=2016&mileage=142000&price=20500");
});

test("səhv və həddən kənar dəyərlər atılır", () => {
  const p = parsePublishPrefill({ year: "1800", mileage: "-5", price: "abc", make: ["a", "b"] });
  assert.deepEqual(p, { make: undefined, model: undefined, year: undefined, mileageKm: undefined, priceAzn: undefined });
});
