import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Every build carries an id — the git commit Vercel builds from — baked into
// the code and written to /version.json, so an open tab can tell that a newer
// version is live (src/lib/update.js, decisions/037).
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`).slice(0, 40);
const versionFile = {
  name: "version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD_ID }) + "\n" });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile],
  define: { __BUILD_ID__: JSON.stringify(process.env.VITEST ? "dev" : BUILD_ID) },
  server: { port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: false },
  test: { environment: "node", include: ["tests/**/*.test.{js,jsx}"] },
});
