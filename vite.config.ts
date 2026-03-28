import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // Dev must use "/" so HMR and hard reload in Electron resolve modules from http://localhost:5173.
  // Production uses "./" so packaged loadFile(file://.../dist/index.html) can load relative /assets/*.
  base: command === "serve" ? "/" : "./",
  plugins: [react(), tailwindcss()],
  // Port comes from package.json (`vite --port 5173`). Do not set `server.origin` here —
  // it rewrites dev asset URLs and often breaks Electron’s renderer (white screen).
  build: {
    // Recharts remains large; lazy-loaded dashboard chunk + sensible limit avoids noisy warnings.
    chunkSizeWarningLimit: 900,
  },
}));
