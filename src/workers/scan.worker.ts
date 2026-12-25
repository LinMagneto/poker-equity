import { detect } from "../scanner/vision";
import url from "../scanner/glyph.bin?url";
let model: Promise<Float32Array> | undefined;
self.onmessage = async ({ data }: MessageEvent<ImageData>) => {
  try {
    model ??= fetch(url).then(async (res) => {
      if (!res.ok) throw Error("模型加载失败");
      return new Float32Array(await res.arrayBuffer());
    });
    self.postMessage({ detections: detect(data, await model) });
  } catch {
    self.postMessage({ error: "识别模型加载失败，请联网刷新后再试" });
  }
};
