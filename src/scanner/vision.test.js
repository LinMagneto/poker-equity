import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { detect } from "./vision";
const weights = new Float32Array(readFileSync("src/scanner/glyph.bin").buffer);
it("从像素识别 A♦，空白牌和背景不会当成牌值", () => {
  const width = 365,
    height = 256;
  const data = new Uint8ClampedArray(width * height * 4);
  const image = { width, height, data };
  expect(detect(image, weights)).toEqual([]);
  for (let y = 12; y < 244; y++)
    for (let x = 13; x < 352; x++) {
      if (x >= 178 && x < 187) continue;
      const i = 4 * (y * width + x);
      const u = Math.abs(x - 34);
      const ace =
        y >= 23 &&
        y <= 48 &&
        u <= 3 + (y - 23) * 0.38 &&
        (u >= (y - 23) * 0.38 - 2 || (y >= 39 && y <= 42));
      const diamond = Math.abs(y - 65) + 1.35 * u <= 13;
      data[i] = 255;
      data[i + 1] = data[i + 2] = ace || diamond ? 0 : 255;
      data[i + 3] = 255;
    }
  expect(detect(image, weights).map((d) => d.card)).toEqual([51, null]);
  expect(() => detect(image, new Float32Array())).toThrow();
});
