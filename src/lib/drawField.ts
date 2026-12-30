import { fieldColors, inks, songField, songNodes, tracers } from "./songField";
import type { Track } from "./tempo";

// Used by both the first, server-rendered line drawing and the live canvas.
export function fieldProjection(
  width: number,
  height: number,
  yaw: number,
  pitch: number,
) {
  const size = Math.min(width * 0.497, height * 0.656);
  const ox = width * 0.51,
    oy = height * 0.49;
  const a = Math.sin(yaw),
    b = Math.cos(yaw),
    d = Math.sin(pitch),
    e = Math.cos(pitch);
  const fov = 2.5;
  const project = (x: number, y: number, z: number) => {
    const v = a * x + b * z,
      depth = e * v - d * y;
    const f = fov / (fov - depth);
    return {
      x: ox + size * (b * x - a * z) * f,
      y: oy + size * (e * y + d * v) * f,
      f,
    };
  };
  return { ox, oy, size, fov, a, b, d, e, project };
}

// Deposit one sample across four neighbouring pixels. Callers clip the
// footprint to the buffer first. Only particles have a brighter leading pixel.
function stamp(
  data: Uint8ClampedArray,
  w: number,
  u: number,
  t: number,
  red: number,
  green: number,
  blue: number,
  hl: number,
) {
  const px = u | 0,
    py = t | 0,
    di = 4 * (py * w + px),
    fx = u - px,
    fy = t - py;
  const s00 = (1 - fx) * (1 - fy) + hl,
    s01 = fx * (1 - fy),
    s10 = (1 - fx) * fy,
    s11 = fx * fy;
  data[di] += red * s00;
  data[di + 1] += green * s00;
  data[di + 2] += blue * s00;
  data[di + 4] += red * s01;
  data[di + 5] += green * s01;
  data[di + 6] += blue * s01;
  const up = di + w * 4;
  data[up] += red * s10;
  data[up + 1] += green * s10;
  data[up + 2] += blue * s10;
  data[up + 4] += red * s11;
  data[up + 5] += green * s11;
  data[up + 6] += blue * s11;
}

// Reuse one small falloff per colour. A canvas shadow on each individual
// moving dot can require 25 separate blur passes on software renderers.
function halo(ink: string) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 64;
  const ctx = tile.getContext("2d");
  if (ctx) {
    const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, ink + "bf");
    light.addColorStop(0.4, ink + "5c");
    light.addColorStop(0.72, ink + "0e");
    light.addColorStop(1, ink + "00");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 64, 64);
  }
  return tile;
}

// Software projection also works in browsers where WebGL is disabled. A single
// additive pixel pass avoids one path / state change per particle.
export function fieldRenderer(canvas: HTMLCanvasElement, tracks: Track[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const nodes = songNodes(tracks);
  const points = nodes.map(() => ({ x: 0, y: 0, f: 0 }));
  const edges = nodes.map(({ pos, g }, i) =>
    nodes
      .map(({ pos: q, g: h }, j) => ({
        j,
        d:
          h !== g || i === j
            ? Infinity
            : Math.hypot(...q.map((v, k) => v - pos[k])),
      }))
      .filter((e) => Number.isFinite(e.d))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .map((e) => e.j),
  );
  const highlight = "#ff964d";
  const glows = inks.map(halo);
  const selectedGlow = halo(highlight);
  const trailColors = inks.map((ink) =>
    [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)),
  );
  const lines = tracers();
  const cloud = songField();
  const tints = fieldColors.map(({ particle }) => particle);
  let width = 1,
    height = 1,
    ratio = 1,
    w = 1,
    h = 1,
    field = ctx.createImageData(1, 1);
  function resize(sw: number, sh: number) {
    width = sw;
    height = sh;
    ratio = Math.max(
      0.5,
      Math.min(devicePixelRatio || 1, 2, Math.sqrt(1550000 / (sw * sh))),
    );
    w = canvas.width = Math.max(1, Math.round(sw * ratio));
    h = canvas.height = Math.max(1, Math.round(sh * ratio));
    field = ctx!.createImageData(w, h);
    ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function nearest(x: number, y: number) {
    let best = Infinity,
      hit = 0;
    points.forEach((p, i) => {
      const distance = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (distance < best) {
        best = distance;
        hit = i;
      }
    });
    return hit;
  }
  let lastTrack = -1,
    side = 1,
    dy = -1;
  function render(
    time: number,
    selected: number,
    yaw: number,
    pitch: number,
    progress: number,
  ) {
    const c = ctx!;
    const { ox, oy, size, fov, a, b, d, e, project } = fieldProjection(
      width,
      height,
      yaw,
      pitch,
    );
    c.clearRect(0, 0, width, height);
    const data = field.data;
    new Uint32Array(data.buffer).fill(0xff000000);
    const weight = Math.min(1.55, Math.max(0.34, (size * ratio) / 385));
    const base = weight * (1 - progress * 0.94);
    const wave = Math.sin(time * 0.31) * 0.012;
    const hl = weight * weight * 0.5;
    for (let j = 0; j < cloud.length; j += 6) {
      const x = cloud[j],
        y = cloud[j + 1],
        z = cloud[j + 2];
      const g = cloud[j + 3],
        seed = cloud[j + 5];
      const v = a * x + b * z,
        depth = e * v - d * y;
      const f = fov / (fov - depth);
      const u = (ox + size * f * (b * x - a * z + wave * (seed - 0.5))) * ratio;
      const t = (oy + size * f * (e * y + d * v + wave * z)) * ratio;
      if (u < 1 || u > w - 3 || t < 1 || t > h - 3) continue;
      const k = base * cloud[j + 4] * f * f * (seed > 0.98 ? 560 : 225);
      const tint = tints[g];
      const red = tint[0] * k;
      const green = tint[1] * k;
      const blue = tint[2] * k;
      stamp(data, w, u, t, red, green, blue, hl);
    }
    // Integrate every tracer along its projected length in the same buffer.
    // Midpoint samples at most a pixel apart preserve a subpixel width through
    // the turn. The length factor keeps very short segments from flaring.
    const intensity = (1 - progress) * 0.28 * 0.65 * ratio;
    if (intensity > 0) {
      for (const { g, ps } of lines) {
        const tint = trailColors[g];
        let last = project(...ps[0]);
        for (let j = 1; j < ps.length; j++) {
          const next = project(...ps[j]);
          const x = last.x * ratio - 0.5,
            y = last.y * ratio - 0.5;
          const dx = (next.x - last.x) * ratio,
            dy = (next.y - last.y) * ratio;
          last = next;
          const length = Math.sqrt(dx * dx + dy * dy);
          const count = Math.ceil(length);
          if (!count) continue;
          const scale = (intensity * length) / count;
          const red = tint[0] * scale,
            green = tint[1] * scale,
            blue = tint[2] * scale;
          for (let n = 0; n < count; n++) {
            const step = (n + 0.5) / count;
            const u = x + dx * step,
              v = y + dy * step;
            if (u < 0 || v < 0 || u > w - 2 || v > h - 2) continue;
            stamp(data, w, u, v, red, green, blue, 0);
          }
        }
      }
    }
    // putImageData addresses physical pixels regardless of setTransform.
    c.putImageData(field, 0, 0);
    c.globalCompositeOperation = "lighter";
    nodes.forEach(({ pos, track }, i) => {
      const p = project(...pos);
      p.x +=
        (ox + size * 1.7 * ((track.bpm - 70) / 100 - 0.5) - p.x) * progress;
      p.y += (oy + size * ((i % 3) - 1) * 0.056 - p.y) * progress;
      points[i] = p;
    });
    for (let i = 0; i < nodes.length; i++) {
      const p = points[i],
        ink = inks[nodes[i].g];
      const r = size * 0.23;
      const haze = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      haze.addColorStop(0, ink + "17");
      haze.addColorStop(1, ink + "00");
      c.fillStyle = haze;
      c.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
      c.beginPath();
      for (const j of edges[i]) {
        if (j < i && edges[j].includes(i)) continue;
        c.moveTo(p.x, p.y);
        c.lineTo(points[j].x, points[j].y);
      }
      c.lineWidth = 1.05;
      c.strokeStyle = ink + (i === selected ? "fe" : "b5");
      c.stroke();
    }
    c.globalCompositeOperation = "source-over";
    points.forEach(({ x, y, f }, i) => {
      const ink = i === selected ? highlight : inks[nodes[i].g];
      const r = Math.min(6, Math.max(3.8, size * 0.0118)) * f;
      const light = i === selected ? selectedGlow : glows[nodes[i].g];
      const radius = 2 * Math.sqrt(r * r + (10 / ratio) ** 2);
      c.drawImage(light, x - radius, y - radius, 2 * radius, 2 * radius);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = ink;
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = "#010a16cd";
      c.stroke();
      c.beginPath();
      c.arc(x, y, r * 0.58, 0, Math.PI * 2);
      c.fillStyle = "#eaffff";
      c.fill();
    });
    const p = points[selected];
    // Retain the side while idle so the label cannot jump when the
    // selection passes the center of the screen.
    if (
      lastTrack !== selected ||
      (side === 1 && p.x > width * 0.74) ||
      (side === -1 && p.x < width * 0.26)
    )
      side = p.x > width * 0.57 ? -1 : 1;
    if (
      lastTrack !== selected ||
      (dy === -1 && p.y < height * 0.15) ||
      (dy === 1 && p.y > height * 0.85)
    )
      dy = p.y < height * 0.22 ? 1 : -1;
    lastTrack = selected;
    const arm = Math.min(80, Math.max(32, size * 0.17));
    c.beginPath();
    c.moveTo(p.x + 10 * side, p.y + 10 * dy);
    c.lineTo(p.x + arm * side, p.y + arm * dy);
    c.lineTo(p.x + (arm + 18) * side, p.y + arm * dy);
    c.strokeStyle = "#ff995f";
    c.lineWidth = 1.2;
    c.stroke();
    const r = 12 + Math.sin(time * 2.5) * 1.5;
    c.save();
    c.translate(p.x, p.y);
    c.fillStyle = highlight;
    c.fillRect(-4, -4, 8, 8);
    c.lineWidth = 1.7;
    c.beginPath();
    for (let a = 0; a < 4; a++) {
      c.moveTo(r, r * 0.4);
      c.lineTo(r, r);
      c.lineTo(r * 0.4, r);
      c.rotate(Math.PI / 2);
    }
    c.stroke();
    c.restore();
    return { x: p.x + (arm + 18) * side, y: p.y + arm * dy, side };
  }
  return { render, resize, nearest };
}
