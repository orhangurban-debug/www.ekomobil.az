import assert from "node:assert/strict";
import test from "node:test";
import { formatMileageKm, formatThousands } from "./format-mileage";

const NBSP = " ";

test("formatMileageKm groups thousands with non-breaking spaces", () => {
  assert.equal(formatMileageKm(120000), `120${NBSP}000${NBSP}km`);
  assert.equal(formatMileageKm(1234567), `1${NBSP}234${NBSP}567${NBSP}km`);
  assert.equal(formatMileageKm(999), `999${NBSP}km`);
  assert.equal(formatMileageKm(0), `0${NBSP}km`);
});

test("formatThousands handles invalid and fractional input", () => {
  assert.equal(formatThousands(Number.NaN), "0");
  assert.equal(formatThousands(-5), "0");
  assert.equal(formatThousands(15499.6), `15${NBSP}500`);
});
