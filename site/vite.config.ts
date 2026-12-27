import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "./",
  resolve: {
    alias: {
      "@samirdamle/pure-parser": fileURLToPath(new URL("../src/index.ts", import.meta.url)),
      "@samirdamle/pure-parser/fn": fileURLToPath(new URL("../src/fn/index.ts", import.meta.url)),
      "@samirdamle/pure-parser/html": fileURLToPath(new URL("../src/html.ts", import.meta.url)),
      "@samirdamle/pure-parser/css": fileURLToPath(new URL("../src/css/index.ts", import.meta.url)),
    },
  },
  build: {
    outDir: fileURLToPath(new URL("./dist", import.meta.url)),
    emptyOutDir: true,
    target: "es2022",
  },
});
