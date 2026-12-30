import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { partition, type Track } from "../src/lib/tempo";
const cache = JSON.parse(readFileSync("public/default_features.json", "utf8"));
const songs = (Object.values(cache.songData) as Track[]).sort(
  (a, b) => a.bpm - b.bpm,
);
test("Launch demo and film use the same ordered 25 songs", () => {
  for (const [k, expected] of [
    [2, [11, 14]],
    [3, [6, 15, 4]],
    [4, [5, 7, 9, 4]],
    [5, [2, 4, 6, 9, 4]],
  ] as const) {
    const groups = partition(songs, k);
    assert.deepEqual(groups.flat(), songs);
    assert.deepEqual(
      groups.map((g) => g.length),
      expected,
    );
  }
  assert.equal(songs[0].bpm.toFixed(2), "76.11");
  assert.throws(() => partition(songs, 26), RangeError);
});
