import test from "node:test";
import assert from "node:assert/strict";
import { buildSpinFrames, MIN_SPIN_FRAMES } from "./listing-spin";

const ALL = [
  "exterior_rear",
  "interior_dashboard",
  "exterior_front",
  "exterior_left",
  "exterior_right",
  "exterior_front_left",
  "exterior_front_right",
  "exterior_rear_left",
  "exterior_rear_right"
];

test("spin: 8 xarici bucaq dövrə sırası ilə düzülür, salon şəkli düşmür", () => {
  const urls = ALL.map((t) => `/img/${t}.jpg`);
  const frames = buildSpinFrames(urls, ALL);
  assert.equal(frames.length, 8);
  assert.deepEqual(
    frames.map((f) => f.tag),
    [
      "exterior_front",
      "exterior_front_left",
      "exterior_left",
      "exterior_rear_left",
      "exterior_rear",
      "exterior_rear_right",
      "exterior_right",
      "exterior_front_right"
    ]
  );
  assert.equal(frames[0].url, "/img/exterior_front.jpg");
  assert.equal(frames[4].degrees, 180);
});

test("spin: bucaq azdırsa fırlatma qurulmur", () => {
  const tags = ["exterior_front", "exterior_rear", "exterior_left", "exterior_right", "exterior_front_left"];
  assert.ok(tags.length < MIN_SPIN_FRAMES);
  assert.deepEqual(buildSpinFrames(tags.map((t) => `/${t}`), tags), []);
});

test("spin: teq yoxdursa (köhnə elan) boş qaytarır", () => {
  assert.deepEqual(buildSpinFrames(["/a.jpg", "/b.jpg"], undefined), []);
  assert.deepEqual(buildSpinFrames(["/a.jpg"], [null]), []);
});

test("spin: eyni bucaq iki dəfədirsə birincisi götürülür", () => {
  const tags = [...ALL, "exterior_front"];
  const urls = tags.map((t, i) => `/${t}-${i}`);
  const frames = buildSpinFrames(urls, tags);
  assert.equal(frames[0].url, "/exterior_front-2");
});
