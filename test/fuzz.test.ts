import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { inspectPureHtml, PureParseError, parsePureFn, parsePureHtml } from "../src";

describe("fast-check property and fuzz tests", () => {
  it("parsePureFn preserves arithmetic consistency and never throws unexpected errors on random numbers", () => {
    const fn = parsePureFn<(a: number, b: number) => number>(`(a, b) => a + b * 2`);
    fc.assert(
      fc.property(
        fc.integer({ min: -10_000, max: 10_000 }),
        fc.integer({ min: -10_000, max: 10_000 }),
        (a, b) => {
          expect(fn(a, b)).toBe(a + b * 2);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("parsePureFn rejects arbitrary fuzz strings with PureParseError or evaluates safely", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (code) => {
        try {
          const fn = parsePureFn<() => unknown>(code, {
            limits: { maxSteps: 100, maxAstDepth: 16 },
          });
          expect(typeof fn).toBe("function");
        } catch (err) {
          expect(err).toBeInstanceOf(PureParseError);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("parsePureFn never pollutes Object.prototype on random object inputs", () => {
    const fn = parsePureFn<(obj: Record<string, unknown>) => Record<string, unknown>>(
      `(obj) => ({ ...obj, checked: true })`,
    );
    const safeKey = fc
      .string({ minLength: 1, maxLength: 12 })
      .filter(
        (k) =>
          k !== "__proto__" &&
          k !== "prototype" &&
          k !== "constructor" &&
          !k.startsWith("__define") &&
          !k.startsWith("__lookup"),
      );

    fc.assert(
      fc.property(fc.dictionary(safeKey, fc.jsonValue(), { maxKeys: 8 }), (input) => {
        const result = fn(input);
        expect(result.checked).toBe(true);
        expect(({} as Record<string, unknown>).checked).toBeUndefined();
      }),
      { numRuns: 100 },
    );
  });

  it("parsePureHtml never leaves script tags or javascript: URLs under random obfuscation", () => {
    const scheme = fc.constantFrom(
      "javascript",
      "JaVaScRiPt",
      "java\tscript",
      "java\nscript",
      "vbscript",
      "data",
    );
    fc.assert(
      fc.property(scheme, fc.string({ maxLength: 30 }), (badScheme, payload) => {
        const html = `<a href="${badScheme}:${payload}">click</a><script>${payload}</script>`;
        const clean = parsePureHtml(html, { allowLinks: true });
        expect(clean.toLowerCase()).not.toContain("<script");
        expect(clean.toLowerCase()).not.toContain("href=");
      }),
      { numRuns: 100 },
    );
  });

  it("inspectPureHtml returns consistent changed flag for random plain text", () => {
    const plainText = fc
      .string({ maxLength: 40 })
      .filter((s) => !s.includes("<") && !s.includes(">"));
    fc.assert(
      fc.property(plainText, (text) => {
        const report = inspectPureHtml(`<p>${text}</p>`, { strict: true });
        expect(report.changed).toBe(false);
        expect(report.removedTags).toEqual([]);
        expect(report.removedAttributes).toEqual([]);
        expect(report.removedSchemes).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });
});
