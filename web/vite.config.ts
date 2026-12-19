import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// The browser only talks to /api. In dev, Vite forwards it to the API and adds the bearer
// token; in production nginx does the same, so the token never reaches the bundle.
const apiToken = process.env.API_TOKEN ?? "local-demo";
const apiTarget = process.env.API_TARGET ?? "http://localhost:15080";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: {
    port: 15173,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ""),
        configure(proxy) {
          proxy.on("proxyReq", (outgoing, incoming) => {
            if (!incoming.headers.authorization) outgoing.setHeader("Authorization", `Bearer ${apiToken}`);
          });
        },
      },
    },
  },
});
