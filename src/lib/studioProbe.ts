// Evaluated at build time. The player and home page do not load TensorFlow,
// the studio bundles, model JSON or any recordings to show this comparison.
import model from "../../public/launch/example-trained-model.json";
import projection from "./studioRun.json";
import type { Track } from "./tempo";

type Projection = {
  x: number;
  y: number;
  group: number;
  split: string;
};

export type StudioTrack = Track &
  Projection & {
    hidden: number[];
    slow: number;
    fast: number;
  };

const recorded: Record<string, Projection> = projection;
const blob = Buffer.from(model.model.weightDataBase64, "base64");
// The studio serializes its dense kernels in input-major order.
const weights = Array.from({ length: blob.length / 4 }, (_, i) =>
  blob.readFloatLE(i * 4),
);
const shapes = model.model.weightSpecs
  .map(({ shape }) => shape.join("x"))
  .join(",");
if (
  weights.length !== 34 ||
  shapes !== "1x8,8,8x2,2" ||
  model.training.activation !== "relu" ||
  model.outputLabels.join(",") !== "Slow,Fast" ||
  model.model.weightSpecs.some((w) => w.dtype !== "float32")
) {
  throw new Error(
    "Regenerate the landing page readout for the new studio model.",
  );
}

// Forward pass of the saved 1–8–2 network on the recorded normalized BPM.
// A song ID is the join key, as the studios can use different row orderings.
export function studioProbe(songId: string): Omit<StudioTrack, "name" | "bpm"> {
  const row = recorded[songId];
  const index = model.modelInput.songIds.indexOf(songId);
  if (!row || index < 0) {
    throw new Error(
      "Update the recorded PCA run and the model together with the song cache.",
    );
  }
  const z = model.modelInput.vectors[index][0];
  const hidden = weights
    .slice(0, 8)
    .map((weight, i) => Math.max(0, weight * z + weights[8 + i]));
  const logit = (j: number) =>
    hidden.reduce(
      (sum, value, i) => sum + value * weights[16 + 2 * i + j],
      weights[32 + j],
    );
  const slow = 1 / (1 + Math.exp(logit(1) - logit(0)));
  return {
    ...row,
    hidden: hidden.map((value) => Number(value.toFixed(6))),
    slow,
    fast: 1 - slow,
  };
}
