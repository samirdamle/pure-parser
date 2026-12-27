import { performance } from "node:perf_hooks";
import { compilePureFn, createPureFnCache, parsePureFn } from "../dist/fn.js";

const formula = `(order) => (order?.items ?? []).filter((item) => item.active).reduce((sum, item) => sum + item.price, 0)`;
const sample = {
  items: [
    { price: 12, active: true },
    { price: 5, active: false },
    { price: 28, active: true },
    { price: 7, active: true },
  ],
};

function measure(label, iterations, task) {
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    task();
  }
  const elapsedMs = performance.now() - start;
  const opsPerSec = Math.round((iterations / elapsedMs) * 1000);
  console.log(`${label}: ${elapsedMs.toFixed(1)} ms (${opsPerSec.toLocaleString()} ops/s, n=${iterations})`);
}

const cache = createPureFnCache({ maxEntries: 32 });
const compiled = compilePureFn(formula, { cache });

// Warm-up
for (let i = 0; i < 100; i += 1) {
  compiled.fn(sample);
}

measure("parsePureFn (uncached)", 1000, () => parsePureFn(formula));
measure("compilePureFn (cache hit)", 1000, () => compilePureFn(formula, { cache }));
measure("execute (pure AST eval)", 5000, () => compiled.fn(sample));
