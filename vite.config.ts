import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "/poker-equity/",
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      manifest: {
        id: "/poker-equity/",
        name: "Poker Equity 德州扑克",
        short_name: "Poker Equity",
        description: "离线德州扑克胜率计算与牌局复盘",
        start_url: "/poker-equity/",
        scope: "/poker-equity/",
        display: "standalone",
        orientation: "any",
        background_color: "#101413",
        theme_color: "#101413",
        lang: "zh-CN",
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,webmanifest,woff2,svg,bin}"],
        navigateFallback: "/poker-equity/index.html",
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
