import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@samirdamle/pure-parser": fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      "@samirdamle/pure-parser/fn": fileURLToPath(new URL("./src/fn/index.ts", import.meta.url)),
      "@samirdamle/pure-parser/html": fileURLToPath(new URL("./src/html.ts", import.meta.url)),
      "@samirdamle/pure-parser/css": fileURLToPath(new URL("./src/css/index.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts"],
      reporter: ["text", "lcov", "json-summary"],
      thresholds: {
        lines: 90,
        branches: 85,
        functions: 90,
        statements: 90,
      },
    },
  },
});
