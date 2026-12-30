import { partition, type Track } from "./tempo";

export type XYZ = [number, number, number];

// A layout for the three tempo groups. Only the 25 marked vertices represent
// songs. The connecting filaments illustrate membership, not audio samples or
// measured distances. The film exports the same geometry at higher density.
// Each renderer has a separate exposure. Canvas 2D accumulates unit RGB
// values. The offline camera grades the same three groups in byte RGB.
export const fieldColors = [
  {
    vertex: "#9793ff",
    particle: [0.49, 0.42, 1],
    filmVertex: "#a09bff",
    filmParticle: [137, 111, 255],
  },
  {
    vertex: "#15ddeb",
    particle: [0.031, 0.83, 1],
    filmVertex: "#20deed",
    filmParticle: [13, 204, 255],
  },
  {
    vertex: "#ff8755",
    particle: [1, 0.39, 0.16],
    filmVertex: "#ff8656",
    filmParticle: [255, 102, 39],
  },
];
export const inks = fieldColors.map((color) => color.vertex);
const lobes: XYZ[] = [
  [-0.48, -0.23, 0.05],
  [0.065, 0.015, 0],
  [0.525, 0.325, -0.17],
];
const axes: XYZ[] = [
  [0.83, -0.24, 0.46],
  [0.77, -0.64, -0.17],
  [0.61, -0.72, 0.22],
];
const spread = [0.47, 0.84, 0.48];

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function strand(
  g: number,
  u: number,
  theta: number,
  radius: number,
  bend: number,
): XYZ {
  const [x, y, z] = lobes[g];
  const [a, b, c] = axes[g];
  const w = spread[g];
  const t = theta + u * (2.5 + bend) + 0.85 * Math.sin(3.8 * u + g * 1.1);
  const h = radius * (1 - Math.min(1, u * u) * 0.24);
  const rx =
    Math.sin(t) * h + Math.cos(u * 4.7 + g * 2) * (g === 1 ? 0.071 : 0.1);
  const rz = Math.cos(t) * h + Math.sin(u * 3.8 + g) * 0.24;
  return [
    x + w * (a * u - b * rx - a * c * rz),
    y + w * (b * u + a * rx - b * c * rz),
    z + w * (c * u + rz),
  ];
}

export function songNodes(tracks: Track[]) {
  const groups = partition(tracks, 3);
  const random = seeded(870);
  return groups.flatMap((group, g) =>
    group.map((track, i) => {
      const u = group.length === 1 ? 0 : (i / (group.length - 1) - 0.5) * 1.36;
      const pos = strand(g, u, i * 1.95 + g, 0.083 + random() * 0.31, 0);
      return { g, track, pos };
    }),
  );
}

export function songField(count = 62000) {
  const random = seeded(25685);
  const noise = () => random() + random() + random() - 1.5;
  const out = new Float32Array(count * 6);
  const step = 145;
  for (let start = 0; start < count; start += step) {
    const mix = random();
    const g = mix < 0.23 ? 0 : mix < 0.81 ? 1 : 2;
    const theta = g * 2.1 + 0.12 * noise() + Math.round(random() * 4) * 1.57,
      r = 0.03 + random() ** 1.2 * 0.33,
      bend = noise() * 0.72;
    const puff = random() ** 3,
      weight = 0.3 + random() * 0.7;
    const grain = 0.0008 + puff * 0.146;
    const shift = noise() * 0.15;
    for (let i = 0; i < step && i + start < count; i++) {
      const u = (i / (step - 1) - 0.5) * 2.0 + shift + 0.011 * noise();
      const p = strand(g, u, theta, r, bend);
      const j = (i + start) * 6;
      out[j] = p[0] + grain * noise();
      out[j + 1] = p[1] + grain * noise();
      out[j + 2] = p[2] + grain * noise();
      out[j + 3] = g;
      out[j + 4] =
        (0.39 + random() ** 2 * 1.48) *
        weight *
        (0.08 + 0.98 * Math.max(0, 1 - u * u)) *
        (1 - 0.3 * puff);
      out[j + 5] = random();
    }
  }
  return out;
}

// Fine tracers share the particles' deformation field. Each has its own
// depth, so these can pass in front of or behind the labeled vertices.
export function tracers(count = 96) {
  const random = seeded(2898);
  return Array.from({ length: count }, (_, i) => {
    const g = i % 4 === 0 ? 0 : i % 4 === 3 ? 2 : 1;
    const t =
      g * 2.1 + (random() - 0.5) * 0.28 + Math.round(random() * 4) * 1.57;
    const r = 0.08 + random() * 0.36;
    const bend = (random() - 0.5) * 0.83;
    const start = -1.1 + random() * 0.94;
    const end = start + 0.46 + random() * 1.14;
    const ps = Array.from({ length: 58 }, (_, j) =>
      strand(g, start + (j / 57) * (end - start), t, r, bend),
    );
    return { g, ps };
  });
}
