import { readFile, readdir, access } from "node:fs/promises";
import assert from "node:assert/strict";

const base = "/poker-equity/";
const dist = new URL("../dist/", import.meta.url);
const read = (file) => readFile(new URL(file, dist), "utf8");
const exists = (file) => access(new URL(file, dist));
const [html, manifestText, serviceWorker, assets] = await Promise.all([
  read("index.html"),
  read("manifest.webmanifest"),
  read("sw.js"),
  readdir(new URL("assets/", dist)),
]);
const manifest = JSON.parse(manifestText);
for (const field of ["id", "start_url", "scope"])
  assert.equal(manifest[field], base);
assert.equal(manifest.display, "standalone");
assert.ok(html.includes(base + "manifest.webmanifest"));
assert.ok(serviceWorker.includes(base + "index.html"));
assert.ok(serviceWorker.includes("SKIP_WAITING"));
assert.match(
  serviceWorker,
  /SKIP_WAITING.{0,60}self\.skipWaiting\(\)/,
  "Updates must wait for consent",
);
assert.equal((serviceWorker.match(/self\.skipWaiting\(\)/g) ?? []).length, 1);
for (const icon of manifest.icons) {
  await exists(icon.src);
  assert.ok(
    serviceWorker.includes(icon.src),
    "Missing icon cache: " + icon.src,
  );
}
await exists("icons/apple-touch-icon.png");
const worker = assets.find(
  (name) => name.startsWith("equity.worker-") && name.endsWith(".js"),
);
assert.ok(worker, "Missing equity worker bundle");
const advisor = assets.find((name) => /^advisor\.worker-.*\.js$/.test(name));
assert.ok(advisor, "Missing advisor worker bundle");
assert.ok(
  assets.some((name) => /^scan\.worker-.*\.js$/.test(name)),
  "Missing scanner worker",
);
assert.ok(
  assets.some((name) => /^glyph-.*\.bin$/.test(name)),
  "Missing scanner model",
);
for (const asset of assets) {
  if (/\.(js|css|bin)$/.test(asset))
    assert.ok(
      serviceWorker.includes("assets/" + asset),
      "Missing precache: " + asset,
    );
}
const main = assets.find((name) => /^index-.*\.js$/.test(name));
assert.ok(main);
const bundledApp = await read("assets/" + main);
assert.ok(bundledApp.includes(base + "sw.js"));
assert.ok(bundledApp.includes(base + "assets/" + worker));
assert.ok(bundledApp.includes(base + "assets/" + advisor));
console.log(
  "GitHub Pages base, manifest, update mode, icons, app assets and offline worker verified.",
);
