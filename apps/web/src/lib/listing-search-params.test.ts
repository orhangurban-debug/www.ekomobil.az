import { test } from "node:test";
import assert from "node:assert/strict";
import { parseListingSearchParams } from "./listing-search-params";

test("rəqəm olmayan dəyərlər SQL-ə NaN kimi getmir", () => {
  const q = parseListingSearchParams({ minPrice: "abc", maxPrice: "20000", page: "-3", creditAvailable: "1" });
  assert.equal(q.minPrice, undefined);
  assert.equal(q.maxPrice, 20000);
  assert.equal(q.page, 1);
  assert.equal(q.creditAvailable, true);
});
