import { describe, expect, it } from "vitest";
import { inspectPureUi, parsePureUi, pureParser } from "../src";

describe("parsePureUi and inspectPureUi", () => {
  it("parses html, css, and fn together with shared class allowlist and scope", () => {
    const ui = pureParser.ui<(price: number) => number>(
      {
        html: `<div class="card evil"><p onclick="alert(1)">Price</p><script>bad()</script></div>`,
        css: `.card { padding: 16px; position: fixed; } .evil { color: red; }`,
        fn: `(price) => Math.round(price * 1.1)`,
      },
      {
        allowClasses: ["card"],
        scope: ".pp-widget",
      },
    );

    expect(ui.html).toBe(`<div class="card"><p>Price</p></div>`);
    expect(ui.css?.replace(/\s+/g, " ").trim()).toBe(`.pp-widget .card { padding: 16px }`);
    expect(ui.fn?.(100)).toBe(110);
  });

  it("inspects partial bundles and reports changed status", () => {
    const report = inspectPureUi(
      {
        html: `<p class="ok">Hi</p>`,
        css: `.ok { color: green; position: fixed; }`,
        fn: `(x) => x + 1`,
      },
      { allowClasses: ["ok"] },
    );
    expect(report.changed).toBe(true);
    expect(report.html?.changed).toBe(false);
    expect(report.css?.removedProperties).toHaveLength(1);
    expect(report.fn?.params).toEqual(["x"]);

    const emptyReport = inspectPureUi({});
    expect(emptyReport).toEqual({ html: undefined, css: undefined, fn: undefined, changed: false });

    const emptyResult = parsePureUi({});
    expect(emptyResult).toEqual({ html: undefined, css: undefined, fn: undefined });
  });

  it("propagates strict mode to both HTML and CSS", () => {
    expect(() => parsePureUi({ html: `<p>ok</p><script>x()</script>` }, { strict: true })).toThrow(
      expect.objectContaining({ code: "UNSAFE_HTML" }),
    );

    expect(() => parsePureUi({ css: `.ok { position: fixed; }` }, { strict: true })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CSS" }),
    );
  });
});
