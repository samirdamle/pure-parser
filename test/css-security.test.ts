import { describe, expect, it } from "vitest";
import { PureParseError, pureInspectCss, pureParseCss } from "../src";

const compact = (css: string) => css.replace(/\s+/g, " ").trim();

describe("pureParseCss red-team security suite", () => {
  it("blocks @import, @charset, @namespace, and @font-face", () => {
    const css = `
      @charset "UTF-8";
      @namespace svg url("http://www.w3.org/2000/svg");
      @import url("https://attacker.com/evil.css");
      @font-face { font-family: x; src: url("https://attacker.com/track.woff2"); }
      .ok { color: black; }
    `;
    const report = pureInspectCss(css);
    expect(report.removedAtRules).toEqual(["@charset", "@namespace", "@import", "@font-face"]);
    expect(compact(report.css)).toBe(".ok { color: black }");

    expect(() =>
      pureParseCss(`.a { color: red; }`, { allowAtRules: ["import" as "media"] }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CONFIG" }));
    expect(() =>
      pureParseCss(`.a { color: red; }`, { allowAtRules: ["font-face" as "media"] }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CONFIG" }));
  });

  it("blocks attribute-selector data exfiltration, globals, IDs, and escaped selectors", () => {
    const css = `
      input[value^="a"] { color: red; }
      * { color: red; }
      html { color: red; }
      body { color: red; }
      :root { color: red; }
      :host { color: red; }
      #secret { color: red; }
      .\\63 ard { color: red; }
      .a:unknown-pseudo { color: red; }
      .a::unknown-element { color: red; }
      .a:is(body, #id) { color: red; }
      .ok:where(.nested, span) { color: green; }
    `;
    const report = pureInspectCss(css);
    expect(compact(report.css)).toBe(".ok:where(.nested, span) { color: green }");
    expect(report.removedSelectors.length).toBe(11);
  });

  it("blocks UI redressing properties, custom property smuggling, and unsafe display values", () => {
    const css = `
      .overlay {
        position: fixed;
        inset: 0;
        top: 0;
        z-index: 99999;
        pointer-events: auto;
        cursor: pointer;
        content: "Fake Login";
        background-image: linear-gradient(red, blue);
        filter: blur(9999px);
        transform: scale(50);
        behavior: url(x.htc);
        --evil: red;
        color: var(--evil);
        display: contents;
        font-weight: bold;
      }
    `;
    const report = pureInspectCss(css);
    expect(compact(report.css)).toBe(".overlay { font-weight: bold }");
  });

  it("blocks url(), hex-escaped functions, expression(), progid, env(), and unsafe schemes", () => {
    const css = `
      .a {
        background: url("https://evil.com/pixel.png");
        color: \\72 gb(1, 2, 3);
        width: expression(alert(1));
        border: progid:DXImageTransform.Microsoft.gradient(startColorstr=#fff);
        padding: env(safe-area-inset-top);
      }
    `;
    const out = pureParseCss(css);
    expect(out).toBe("");

    const badSchemes = pureParseCss(
      `
      .j { background: url("javascript:alert(1)"); }
      .d { background: url("data:image/svg+xml,<svg/>"); }
      .p { background: url("//evil.com/x.png"); }
      .h { background: url("http://evil.com/x.png"); }
      `,
      { allowUrls: true },
    );
    expect(badSchemes).toBe("");

    expect(() =>
      pureParseCss(`.a { background: url("https://evil.com/x.png"; }`, { allowUrls: true }),
    ).toThrow(expect.objectContaining({ code: "SYNTAX_ERROR" }));

    expect(() => pureParseCss(`.a { color: red; }`, { allowedSchemes: ["javascript"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
  });

  it("blocks malicious at-rule params and invalid scopes", () => {
    const out = pureParseCss(`@media (min-width: env(x)) { .a { color: red; } }`, {
      allowAtRules: ["media"],
    });
    expect(out).toBe("");

    expect(() => pureParseCss(`.a { color: red; }`, { scope: "" })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseCss(`.a { color: red; }`, { scope: ".a, body" })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseCss(`.a { color: red; }`, { scope: ".a { }" })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseCss(`.a { color: red; }`, { scope: "* > .a" })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
  });

  it("enforces DoS resource limits and input validation", () => {
    expect(() => pureParseCss(123 as unknown as string)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
    expect(() => pureParseCss(`.a { color: red; }`, { limits: { maxRules: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() =>
      pureParseCss(`.a { color: ${"red ".repeat(100)}; }`, { limits: { maxCodeLength: 20 } }),
    ).toThrow(expect.objectContaining({ code: "INPUT_TOO_LARGE" }));
    expect(() => pureParseCss(`.a { color: red`, { limits: { maxCodeLength: 100 } })).toThrow(
      expect.objectContaining({ code: "SYNTAX_ERROR" }),
    );
    expect(() =>
      pureParseCss(`.a { color: red; } .b { color: blue; }`, { limits: { maxRules: 1 } }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      pureParseCss(`.a { color: red; padding: 1px; }`, { limits: { maxDeclarations: 1 } }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      pureParseCss(`.${"a".repeat(50)} { color: red; }`, { limits: { maxSelectorLength: 20 } }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      pureParseCss(`.a { font-family: ${"a".repeat(50)}; }`, { limits: { maxValueLength: 20 } }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      pureParseCss(`@media (min-width: 1px) { @media (min-width: 2px) { .a { color: red; } } }`, {
        allowAtRules: ["media"],
        limits: { maxNestingDepth: 1 },
      }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(PureParseError).toBeDefined();
  });

  it("validates scope selectors in linear time without ReDoS", () => {
    expect(pureParseCss(`.btn { color: green; }`, { scope: "div.card .inner" })).toContain(
      "div.card .inner .btn",
    );
    const start = performance.now();
    expect(() =>
      pureParseCss(`.btn { color: green; }`, { scope: `${"-".repeat(50_000)}!` }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CONFIG" }));
    expect(performance.now() - start).toBeLessThan(100);
  });

  it("enforces allowedHosts for CSS url() values", () => {
    expect(() =>
      pureParseCss(`.a { color: red; }`, { allowedHosts: [123 as unknown as string] }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CONFIG" }));
    expect(() => pureParseCss(`.a { color: red; }`, { allowedHosts: ["a.*.example.com"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );

    const css = `
      .ok { background: url("https://cdn.example.com/a.png"); }
      .proto { background: url("//cdn.example.com/b.png"); }
      .bad { background: url("https://tracker.evil.com/pixel.png"); }
      .malformed { background: url("https://"); }
    `;
    const report = pureInspectCss(css, {
      allowUrls: true,
      allowProtocolRelative: true,
      allowedHosts: ["*.example.com"],
    });
    expect(report.css).toContain("cdn.example.com/a.png");
    expect(report.css).toContain("//cdn.example.com/b.png");
    expect(report.css).not.toContain("evil.com");
    expect(
      report.removedValues.some((v) => v.reason === "disallowed URL host 'tracker.evil.com'"),
    ).toBe(true);
    expect(
      report.removedValues.some((v) => v.reason === "disallowed URL host 'invalid-host'"),
    ).toBe(true);

    expect(() =>
      pureParseCss(`.bad { background: url("https://evil.com/p.png"); }`, {
        allowUrls: true,
        allowedHosts: ["example.com"],
        strict: true,
      }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CSS" }));
  });

  it("enforces limits.maxOutputLength and limits.maxSelectorComplexity", () => {
    expect(() => pureParseCss(`.a { color: red; }`, { limits: { maxOutputLength: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() =>
      pureParseCss(`.a { color: red; }`, { limits: { maxSelectorComplexity: 0 } }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CONFIG" }));

    expect(() =>
      pureParseCss(`.a { color: red; } .b { color: blue; }`, {
        scope: ".very-long-scope-prefix",
        limits: { maxOutputLength: 40 },
      }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));

    const complex = `.a > .b + .c .d:hover::before { color: red; }`;
    const report = pureInspectCss(`${complex} .ok { color: green; }`, {
      limits: { maxSelectorComplexity: 4 },
    });
    expect(report.removedSelectors).toEqual([".a > .b + .c .d:hover::before"]);
    expect(report.css).toContain(".ok");
    expect(report.changed).toBe(true);

    expect(() =>
      pureParseCss(complex, { limits: { maxSelectorComplexity: 4 }, strict: true }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CSS" }));
  });
});
