import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inks, songField, songNodes, tracers } from "../src/lib/songField";
import { fieldProjection } from "../src/lib/drawField";
import { partition, type Track } from "../src/lib/tempo";

const cache = JSON.parse(readFileSync("public/default_features.json", "utf8"));
const songs = Object.entries(cache.songData as Record<string, Track>)
  .map(([name, { bpm }]) => ({ name, bpm }))
  .sort((a, b) => a.bpm - b.bpm);

test("Hero, demo and film share all 25 track identities and tempo groups", () => {
  const keys = songNodes(songs);
  assert.equal(keys.length, 25);
  assert.equal(new Set(keys.map((p) => p.pos.join(","))).size, 25);
  assert.deepEqual(keys, songNodes(songs));
  const groups = partition(songs, 3);
  for (const [i, point] of keys.entries()) {
    assert.equal(point.track, songs[i]);
    assert.ok(groups[point.g].includes(point.track));
    assert.ok(point.pos.every(Number.isFinite));
    assert.ok(inks[point.g]);
  }
  assert.match(keys[0].track.name, /Autumn Leaves/);
  assert.deepEqual(
    keys.map((p) => p.g),
    [...Array(6).fill(0), ...Array(15).fill(1), ...Array(4).fill(2)],
  );
});

test("A future cache with a one-song tempo group still projects finite coordinates", () => {
  const single = songNodes([songs[0], songs[10], songs[24]]);
  assert.ok(single.every((p) => p.pos.every(Number.isFinite)));
  assert.deepEqual(
    single.map((p) => p.g),
    [0, 1, 2],
  );
});

test("Every field size shares its prefix and deterministic tracers", () => {
  const a = songField(352);
  const b = songField(1179);
  assert.deepEqual(a, b.subarray(0, a.length));
  assert.equal(a.length, 352 * 6);
  assert.ok(b.every(Number.isFinite));
  for (let i = 3; i < a.length; i += 6) assert.ok(inks[a[i]]);
  const lines = tracers();
  assert.deepEqual(lines, tracers());
  assert.deepEqual(tracers(20), lines.slice(0, 20));
  assert.ok(
    lines.every(({ g, ps }) => inks[g] && ps.flat().every(Number.isFinite)),
  );
});

test("First-paint and live projections agree at the opening and retain the selection as the map turns", () => {
  const nodes = songNodes(songs);
  const initial = fieldProjection(1000, 758, 0, 0.14 * Math.sin(0.5));
  for (const [width, height] of [
    [304, 209],
    [381, 381],
    [856, 724],
    [1040, 534],
  ]) {
    const live = fieldProjection(width, height, 0, 0.14 * Math.sin(0.5));
    const scale = live.size / initial.size;
    for (const { pos } of nodes) {
      const a = initial.project(...pos);
      const b = live.project(...pos);
      assert.ok(Math.abs((a.x - initial.ox) * scale + live.ox - b.x) < 0.001);
      assert.ok(Math.abs((a.y - initial.oy) * scale + live.oy - b.y) < 0.001);
    }
    for (const pitch of [-0.32, 0, 0.32])
      for (let step = 0; step < 60; step++) {
        const view = fieldProjection(
          width,
          height,
          (Math.PI * step) / 30,
          pitch,
        );
        for (const { pos } of nodes) {
          const point = view.project(...pos);
          assert.ok(
            point.x > 0 && point.x < width && point.y > 0 && point.y < height,
          );
        }
      }
  }
});
