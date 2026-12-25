// Card index reader. All coordinates are in the cropped input, in pixels.
import { type Card } from "../core/cards";
type Point = { x: number; y: number };
type Box = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  area: number;
};
export type Detection = { outline: Point[]; card: Card | null; score: number };
type Region = Box & { outline: Point[] };

// Flood fill uses one queue for the whole image. Four extrema give an initial
// quadrilateral for a separated, roughly upright card on a contrasting table.
function regions(mask: Uint8Array, w: number, h: number, minArea: number) {
  const queue = new Int32Array(mask.length);
  const result: Region[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    let n = 1,
      left = w,
      top = h,
      right = 0,
      bottom = 0;
    queue[0] = start;
    mask[start] = 0;
    const best = [-Infinity, -Infinity, -Infinity, -Infinity],
      indices = [0, 0, 0, 0];
    function add(i: number) {
      if (mask[i]) {
        mask[i] = 0;
        queue[n++] = i;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = queue[i],
        x = p % w,
        y = (p / w) | 0;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const s = x + y,
        d = x - y;
      if (-s > best[0]) {
        best[0] = -s;
        indices[0] = p;
      }
      if (d > best[1]) {
        best[1] = d;
        indices[1] = p;
      }
      if (s > best[2]) {
        best[2] = s;
        indices[2] = p;
      }
      if (-d > best[3]) {
        best[3] = -d;
        indices[3] = p;
      }
      if (x) add(p - 1);
      if (x < w - 1) add(p + 1);
      if (y) add(p - w);
      if (y < h - 1) add(p + w);
    }
    if (n >= minArea)
      result.push({
        left,
        right,
        top,
        bottom,
        area: n,
        outline: indices.map((p) => ({ x: p % w, y: (p / w) | 0 })),
      });
  }
  return result;
}

// Project the unit square onto a card so both opposite indices are upright.
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function projection([a, b, c, d]: Point[]) {
  const dx = b.x - c.x,
    dy = b.y - c.y,
    ex = d.x - c.x,
    ey = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y;
  const det = dx * ey - dy * ex;
  const g = (sx * ey - sy * ex) / det,
    k = (dx * sy - dy * sx) / det;
  return (u: number, v: number) => {
    const f = 1 + g * u + k * v;
    return {
      x: (a.x + u * (b.x * (1 + g) - a.x) + v * (d.x * (1 + k) - a.x)) / f,
      y: (a.y + u * (b.y * (1 + g) - a.y) + v * (d.y * (1 + k) - a.y)) / f,
    };
  };
}

// Area-normalize each tightly cropped connected glyph to the training grid.
function classify(weights: Float32Array, ink: Uint8Array, w: number, box: Box) {
  const width = box.right - box.left + 1,
    height = box.bottom - box.top + 1;
  const hidden = weights.slice(320 * 96, 321 * 96);
  for (let j = 0; j < 20; j++)
    for (let i = 0; i < 16; i++) {
      const x0 = box.left + Math.round((i * width) / 16),
        y0 = box.top + Math.round((j * height) / 20);
      const x1 = Math.max(
        x0 + 1,
        box.left + Math.round(((i + 1) * width) / 16),
      );
      const y1 = Math.max(
        y0 + 1,
        box.top + Math.round(((j + 1) * height) / 20),
      );
      let sum = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) sum += ink[y * w + x];
      if (!sum) continue;
      const input = sum / ((x1 - x0) * (y1 - y0)),
        offset = (j * 16 + i) * 96;
      for (let k = 0; k < 96; k++) hidden[k] += input * weights[offset + k];
    }
  const logits = weights.slice(-17);
  for (let k = 0; k < 96; k++)
    if (hidden[k] > 0)
      for (let i = 0; i < 17; i++)
        logits[i] += hidden[k] * weights[321 * 96 + k * 17 + i];
  const max = Math.max(...logits);
  const score = 1 / logits.reduce((s, z) => s + Math.exp(z - max), 0);
  return { label: logits.indexOf(max), score };
}

function readIndex(
  weights: Float32Array,
  rgba: Uint8ClampedArray,
  stride: number,
  outline: Point[],
) {
  const project = projection(outline);
  const w = 90,
    h = 148,
    light = new Uint8Array(w * h);
  let paper = 0,
    dark = 255;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = project((x + 1) / 270, (y + 1) / 378);
      const idx = 4 * (Math.round(p.y) * stride + Math.round(p.x));
      const l = Math.min(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      paper = Math.max(l, paper);
      dark = Math.min(l, dark);
      light[y * w + x] = l;
    }
  if (paper - dark < 44) return null;
  const mask = light.map((l) => Number(l < dark + 0.56 * (paper - dark)));
  const parts = regions(mask.slice(), w, h, 24).filter(
    (b) =>
      b.right < w - 1 &&
      b.bottom < h - 1 &&
      b.bottom - b.top >= 9 &&
      b.right - b.left >= 3,
  );
  const rank = parts.find(
    (b) => b.left < 39 && b.top < 41 && b.bottom - b.top >= 16,
  );
  if (!rank) return null;
  // "10" has two components, sometimes with the zero starting above the one.
  for (const other of parts) {
    if (
      other === rank ||
      Math.abs(other.top - rank.top) > 8 ||
      Math.abs(other.bottom - rank.bottom) > 9
    )
      continue;
    if (Math.max(other.left - rank.right, rank.left - other.right) > 11)
      continue;
    rank.left = Math.min(other.left, rank.left);
    rank.right = Math.max(other.right, rank.right);
    rank.top = Math.min(other.top, rank.top);
    rank.bottom = Math.max(other.bottom, rank.bottom);
  }
  const suit = parts.find(
    (b) =>
      b.top > rank.bottom &&
      b.top - rank.bottom < 24 &&
      Math.abs(b.left + b.right - rank.left - rank.right) < 23,
  );
  if (!suit) return null;
  const r = classify(weights, mask, w, rank),
    s = classify(weights, mask, w, suit);
  if (r.label >= 13 || s.label < 13) return null;
  return {
    card: r.label + (s.label - 13) * 13,
    score: Math.min(r.score, s.score),
  };
}

export function detect(
  image: Pick<ImageData, "width" | "height" | "data">,
  weights: Float32Array,
): Detection[] {
  const { width: w, height: h, data } = image;
  if (weights.length !== 321 * 96 + 97 * 17) throw Error("字形模型不完整");
  const light = new Uint8Array(w * h),
    histogram = new Uint32Array(256);
  for (let i = 0; i < light.length; i++) {
    const v = Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
    light[i] = v;
    histogram[v]++;
  }
  let high = 255,
    total = 0;
  while (high > 0 && (total += histogram[high]) < light.length * 0.035) high--;
  if (high < 85) return [];
  const mask = light.map((l) => Number(l >= Math.max(70, high * 0.68)));
  const found: Detection[] = [];
  for (const b of regions(mask, w, h, Math.max(1600, w * h * 0.007))) {
    if (b.left < 2 || b.top < 2 || b.right >= w - 2 || b.bottom >= h - 2)
      continue;
    const q = b.outline;
    const width = dist(q[0], q[1]),
      height = dist(q[0], q[3]);
    if (
      width < 45 ||
      height < 48 ||
      height / width < 0.72 ||
      height / width > 2.15 ||
      Math.abs(dist(q[2], q[3]) / width - 1) > 0.42 ||
      Math.abs(dist(q[1], q[2]) / height - 1) > 0.42 ||
      b.area < width * height * 0.38 ||
      b.area > width * height * 1.65
    )
      continue;
    const a = readIndex(weights, data, w, q),
      z = readIndex(weights, data, w, [q[2], q[3], q[0], q[1]]);
    const best = !a || (z && z.score > a.score) ? z : a;
    const conflict =
      a && z && a.card !== z.card && Math.min(a.score, z.score) > 0.6;
    const both = a && z && a.card === z.card;
    const valid = best && !conflict && best.score >= (both ? 0.75 : 0.97);
    found.push({
      outline: q,
      card: valid ? best.card : null,
      score: best?.score ?? 0,
    });
  }
  return found.sort((a, b) => a.outline[0].x - b.outline[0].x);
}
