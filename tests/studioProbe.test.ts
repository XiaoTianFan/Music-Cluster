import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import model from "../public/launch/example-trained-model.json";
import projection from "../src/lib/studioRun.json";
import { studioProbe } from "../src/lib/studioProbe";

const cache = JSON.parse(
  readFileSync("public/default_features.json", "utf8"),
).songData;
const keys = Object.keys(cache).sort((a, b) => cache[a].bpm - cache[b].bpm);
const rows = keys.map(studioProbe);

test("The landing page joins the two captured studio runs to the same 25 songs", () => {
  assert.equal(keys.length, 25);
  for (const names of [Object.keys(projection), model.modelInput.songIds])
    assert.deepEqual([...names].sort(), [...keys].sort());
  const labeled = Object.values(model.labelAssignments.namedLists).flat();
  for (const [i, row] of rows.entries()) {
    assert.equal(row.split === "unlabeled", !labeled.includes(keys[i]));
    assert.ok(row.x > -7 && row.x < 5 && row.y > -5.5 && row.y < 5.5);
  }
  assert.deepEqual(
    ["train", "validation", "unlabeled"].map(
      (s) => rows.filter((p) => p.split === s).length,
    ),
    [8, 2, 15],
  );
  assert.throws(() => studioProbe("Missing song"));
});

test("The plotted assignments match the nearest centroid in step 5", () => {
  const groups = [1, 2, 3].map((g) => rows.filter((t) => t.group === g));
  assert.deepEqual(
    groups.map((g) => g.length),
    [5, 12, 8],
  );
  const means = groups.map((g) => ({
    x: g.reduce((t, p) => t + p.x, 0) / g.length,
    y: g.reduce((t, p) => t + p.y, 0) / g.length,
  }));
  for (const r of rows) {
    const distances = means.map((c) => Math.hypot(c.x - r.x, c.y - r.y));
    assert.equal(distances.indexOf(Math.min(...distances)) + 1, r.group);
  }
});

test("Build-time tempo scores track the imported 1–8–2 ReLU model", () => {
  const first = rows[0];
  assert.match(keys[0], /Autumn Leaves/);
  assert.equal(first.group, 2);
  assert.ok(Math.abs(first.slow - 0.99817511) < 1e-7);
  assert.equal(first.split, "train");
  assert.equal(model.training.selectedFeatureIds.join(","), "rhythm");
  for (const [i, row] of rows.entries()) {
    assert.equal(row.hidden.length, 8);
    assert.ok(row.hidden.every((v) => Number.isFinite(v) && v >= 0));
    assert.ok(row.slow > 0 && row.fast > 0);
    assert.equal(row.slow + row.fast, 1);
    if (i) assert.ok(row.fast >= rows[i - 1].fast);
  }
});
