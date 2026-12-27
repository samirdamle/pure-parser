import { describe, expect, it, vi } from "vitest";
import { inspectPureCss, parsePureCss, parsePureStyleSheet, pureParser } from "../src";

const compact = (css: string) => css.replace(/\s+/g, " ").trim();

describe("parsePureCss and inspectPureCss", () => {
  it("keeps safe presentation properties, colors, gradients, calc, and flex/grid rules", () => {
    const css = pureParser.css(`
      /* comment stripped */
      .card {
        display: flex;
        flex-direction: column;
        gap: clamp(8px, 2vw, 24px);
        padding: 16px;
        color: oklch(0.2 0.02 250);
        background: linear-gradient(135deg, rgb(255, 255, 255), rgba(0, 0, 0, 0.05));
        border-radius: 8px;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
      }
      .card:hover, p:first-child {
        color: color-mix(in oklch, red, blue);
      }
      .card::placeholder {
        opacity: 0.7;
      }
    `);
    expect(css).not.toContain("/*");
    expect(css).toContain("display: flex");
    expect(css).toContain("color: oklch(0.2 0.02 250)");
    expect(css).toContain("background: linear-gradient");
    expect(css).toContain(".card:hover, p:first-child");
    expect(css).toContain(".card::placeholder");
  });

  it("prefixes kept selectors when scope is provided", () => {
    const css = parsePureCss(`.card, p > b { color: navy; }`, { scope: ".pp-sandbox" });
    expect(compact(css)).toBe(`.pp-sandbox .card, .pp-sandbox p > b { color: navy }`);
  });

  it("filters class selectors using allowClasses modes", () => {
    const input = `.card { color: red; } .evil { color: blue; } .prose-lg { padding: 8px; }`;
    expect(compact(parsePureCss(input, { allowClasses: ["card"] }))).toBe(`.card { color: red }`);
    expect(compact(parsePureCss(input, { allowClasses: /^prose-/ }))).toBe(
      `.prose-lg { padding: 8px }`,
    );
    expect(compact(parsePureCss(input, { allowClasses: (c) => c === "card" }))).toBe(
      `.card { color: red }`,
    );
    expect(parsePureCss(input, { allowClasses: true })).toContain(".evil");
  });

  it("supports opted-in at-rules (@media, @supports, @container, @keyframes)", () => {
    const css = parsePureCss(
      `
      @media (min-width: 600px) {
        .card { padding: 24px; }
      }
      @supports (display: grid) {
        .grid { display: grid; }
      }
      @container (min-width: 400px) {
        .card { gap: 16px; }
      }
      @keyframes fade {
        from { opacity: 0; }
        50% { opacity: 0.5; }
        to { opacity: 1; }
        invalid { opacity: 1; }
      }
      `,
      { allowAtRules: ["media", "supports", "container", "keyframes"] },
    );
    expect(css).toContain("@media (min-width: 600px)");
    expect(css).toContain("@supports (display: grid)");
    expect(css).toContain("@container (min-width: 400px)");
    expect(css).toContain("@keyframes fade");
    expect(compact(css)).toContain("from { opacity: 0 }");
    expect(css).not.toContain("invalid");
  });

  it("allows https urls, !important, custom properties, IDs, attributes, and globals when opted in", () => {
    const css = parsePureCss(
      `
      :root { --accent: teal; }
      #hero[data-theme="dark"] { color: var(--accent) !important; }
      .img { background: url("https://example.com/bg.png"); }
      .proto { background: url("//example.com/bg.png"); }
      `,
      {
        allowCustomProperties: true,
        allowGlobalSelectors: true,
        allowIdSelectors: true,
        allowAttributeSelectors: true,
        allowImportant: true,
        allowUrls: true,
        allowProtocolRelative: true,
      },
    );
    expect(css).toContain("--accent: teal");
    expect(css).toContain('#hero[data-theme="dark"]');
    expect(css).toContain("!important");
    expect(css).toContain("https://example.com/bg.png");
    expect(css).toContain("//example.com/bg.png");
  });

  it("returns structured reports and throws UNSAFE_CSS in strict mode", () => {
    const report = inspectPureCss(
      `@import url("https://evil.com"); body { color: red; } .ok { color: green; position: fixed; font-weight: bold !important; }`,
    );
    expect(report.changed).toBe(true);
    expect(report.removedAtRules).toEqual(["@import"]);
    expect(report.removedSelectors).toEqual(["body"]);
    expect(report.removedProperties).toContainEqual({
      selector: ".ok",
      property: "position",
      reason: "disallowed property",
    });
    expect(report.removedValues).toContainEqual({
      property: "font-weight",
      reason: "stripped !important",
    });
    expect(compact(report.css)).toBe(".ok { color: green; font-weight: bold }");

    expect(() => parsePureCss(`.ok { color: green; position: fixed; }`, { strict: true })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CSS" }),
    );

    expect(() => parsePureCss(`.ok { color: green; }`, { strict: true })).not.toThrow();
  });

  it("handles parsePureStyleSheet runtime guard and Constructable Stylesheet", () => {
    expect(() => parsePureStyleSheet(`.a { color: red; }`)).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );

    const replaceSync = vi.fn();
    class MockCSSStyleSheet {
      replaceSync(css: string) {
        replaceSync(css);
      }
    }
    vi.stubGlobal("CSSStyleSheet", MockCSSStyleSheet);
    try {
      const sheet = pureParser.styleSheet(`.a { color: red; position: fixed; }`);
      expect(sheet).toBeInstanceOf(MockCSSStyleSheet);
      expect(compact(replaceSync.mock.calls[0]?.[0] ?? "")).toBe(".a { color: red }");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
