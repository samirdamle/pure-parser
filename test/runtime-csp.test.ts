import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { createPureFnCache, pureCompileFn, pureParseFn } from "../src";

const hostRequire = createRequire(import.meta.url);

describe("pureCompileFn and bounded LRU AST cache", () => {
  it("compiles a function with its report and reuses cached AST entries", () => {
    const cache = createPureFnCache({ maxEntries: 2 });
    const compiled = pureCompileFn<(a: number, b: number) => number>(
      `(a, b) => Math.max(a, b) * 2`,
      { cache },
    );
    expect(compiled.fn(3, 8)).toBe(16);
    expect(compiled.report.params).toEqual(["a", "b"]);
    expect(compiled.report.usedMethods).toEqual(["Math.max"]);
    expect(cache.size).toBe(1);

    // Cache hit returns identical behavior without growing cache size
    const hit = pureCompileFn<(a: number, b: number) => number>(`(a, b) => Math.max(a, b) * 2`, {
      cache,
    });
    expect(hit.fn(5, 2)).toBe(10);
    expect(cache.size).toBe(1);
    expect(hit.report).toEqual(compiled.report);

    // LRU eviction respects maxEntries
    pureParseFn<() => number>(`() => 1`, { cache });
    expect(cache.size).toBe(2);
    pureParseFn<() => number>(`() => 2`, { cache });
    expect(cache.size).toBe(2);

    cache.clear();
    expect(cache.size).toBe(0);
  });

  it("refreshes existing keys on overwrite and rejects invalid maxEntries", () => {
    const cache = createPureFnCache({ maxEntries: 2 });
    cache.set("k1", { arrowNode: {} as never });
    cache.set("k1", { arrowNode: {} as never });
    expect(cache.size).toBe(1);

    expect(() => createPureFnCache({ maxEntries: 0 })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
  });
});

describe("strict CSP / Edge runtime smoke test", () => {
  it("runs dist/fn.cjs inside a VM context with codeGeneration disabled (no eval / new Function)", () => {
    const bundleSource = readFileSync(new URL("../dist/fn.cjs", import.meta.url), "utf8");
    const moduleObj = { exports: {} as Record<string, unknown> };

    const requestedModules: string[] = [];
    const safeRequire = (id: string): unknown => {
      requestedModules.push(id);
      if (id !== "acorn") {
        throw new Error(`Unexpected module import in fn bundle: ${id}`);
      }
      return hostRequire(id);
    };

    const context = vm.createContext(
      {
        module: moduleObj,
        exports: moduleObj.exports,
        require: safeRequire,
      },
      {
        codeGeneration: { strings: false, wasm: false },
      },
    );

    vm.runInContext(bundleSource, context, { filename: "dist/fn.cjs" });
    expect(requestedModules).toEqual(["acorn"]);

    const parseFn = moduleObj.exports.pureParseFn as <T>(code: string) => T;
    const calc = parseFn<(x: number) => number>(`(x) => Math.pow(x, 2) + 1`);
    expect(calc(5)).toBe(26);

    expect(() => parseFn(`() => process.env.SECRET`)).toThrow(
      expect.objectContaining({ name: "PureParseError", code: "DISALLOWED_IDENTIFIER" }),
    );
    expect(() => parseFn(`() => globalThis.module`)).toThrow(
      expect.objectContaining({ name: "PureParseError", code: "DISALLOWED_IDENTIFIER" }),
    );
  });
});
