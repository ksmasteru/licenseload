// Builds the design pages demo: the real pages from src/, answered by the in-browser mock in demo/server.ts instead
// of the backend. `npm run build:demo` writes dist-demo/, a static site that needs no server.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const path = (p: string) => decodeURIComponent(new URL(p, import.meta.url).pathname);
const realClient = path("./src/lib/api.ts");
const demoClient = path("./demo/api.ts");

/** Every import of src/lib/api.ts gets demo/api.ts instead. */
const swapApiClient = (): Plugin => ({
  name: "demo-api-client",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!importer || importer === demoClient || !/(^|\/)api$/.test(source)) return null;
    const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
    return resolved?.id === realClient ? demoClient : null;
  },
});

export default defineConfig({
  root: path("./demo"),
  base: "./",
  plugins: [swapApiClient(), react(), tailwindcss()],
  build: { outDir: path("./dist-demo"), emptyOutDir: true },
});
