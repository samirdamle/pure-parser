import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  PureParseError,
  pureInspectCss,
  pureInspectHtml,
  pureParseCss,
  pureParseFn,
  pureParseHtml,
} from "../src";

describe("fast-check property and fuzz tests", () => {
  it("pureParseFn preserves arithmetic consistency and never throws unexpected errors on random numbers", () => {
    const fn = pureParseFn<(a: number, b: number) => number>(`(a, b) => a + b * 2`);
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

  it("pureParseFn rejects arbitrary fuzz strings with PureParseError or evaluates safely", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (code) => {
        try {
          const fn = pureParseFn<() => unknown>(code, {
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

  it("pureParseFn never pollutes Object.prototype on random object inputs", () => {
    const fn = pureParseFn<(obj: Record<string, unknown>) => Record<string, unknown>>(
      `(obj) => ({ ...obj, checked: true })`,
    );

    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ maxLength: 16 }), fc.jsonValue(), { maxKeys: 8 }),
        (input) => {
          try {
            const result = fn(input);
            expect(result.checked).toBe(true);
          } catch (err) {
            expect(err).toBeInstanceOf(PureParseError);
            expect((err as PureParseError).code).toBe("DISALLOWED_PROPERTY");
          }
          expect(({} as Record<string, unknown>).checked).toBeUndefined();
        },
      ),
      { numRuns: 200 },
    );
  });

  it("pureParseHtml never leaves script tags or javascript: URLs under random obfuscation", () => {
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
        const clean = pureParseHtml(html, { allowLinks: true });
        expect(clean.toLowerCase()).not.toContain("<script");
        expect(clean.toLowerCase()).not.toContain("href=");
      }),
      { numRuns: 100 },
    );
  });

  it("pureInspectHtml returns consistent changed flag for random plain text", () => {
    const plainText = fc
      .string({ maxLength: 40 })
      .filter((s) => !s.includes("<") && !s.includes(">"));
    fc.assert(
      fc.property(plainText, (text) => {
        const report = pureInspectHtml(`<p>${text}</p>`, { strict: true });
        expect(report.changed).toBe(false);
        expect(report.removedTags).toEqual([]);
        expect(report.removedAttributes).toEqual([]);
        expect(report.removedSchemes).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });

  it("pureParseCss rejects arbitrary fuzz strings safely and strips url() / @import", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        try {
          const out = pureParseCss(raw);
          expect(out.toLowerCase()).not.toContain("@import");
          expect(out.toLowerCase()).not.toContain("expression(");
        } catch (err) {
          expect(err).toBeInstanceOf(PureParseError);
        }
      }),
      { numRuns: 150 },
    );

    const badUrl = fc.constantFrom(
      "javascript:alert(1)",
      "data:text/html,x",
      "//evil.com/a.png",
      "https://evil.com/a.png",
    );
    fc.assert(
      fc.property(badUrl, (url) => {
        const report = pureInspectCss(`.card { background: url("${url}"); }`);
        expect(report.changed).toBe(true);
        expect(report.css).toBe("");
      }),
      { numRuns: 50 },
    );
  });
});
