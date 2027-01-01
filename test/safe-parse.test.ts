import { describe, expect, it } from "vitest";
import { runSafe } from "../src/errors";
import {
  PureParseError,
  pureParser,
  safePureCompileFn,
  safePureParseCss,
  safePureParseFn,
  safePureParseHtml,
  safePureParseUi,
} from "../src/index";

describe("safePureParse* helpers", () => {
  it("safePureParseFn returns ok result with callable function on valid input", () => {
    const res = safePureParseFn<(x: number, y: number) => number>("(x, y) => x + y");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value(2, 5)).toBe(7);
    }
  });

  it("safePureParseFn returns structured PureParseError on blocked input", () => {
    const res = safePureParseFn("() => process.env.SECRET");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBeInstanceOf(PureParseError);
      expect(res.error.code).toBe("DISALLOWED_IDENTIFIER");
    }
  });

  it("safePureCompileFn returns function and inspection report on valid input", () => {
    const res = safePureCompileFn<(price: number) => number>("(price) => Math.round(price * 0.9)");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.fn(100)).toBe(90);
      expect(res.value.report.params).toEqual(["price"]);
      expect(res.value.report.usedMethods).toEqual(["Math.round"]);
    }
  });

  it("safePureCompileFn returns PureParseError on disallowed syntax", () => {
    const res = safePureCompileFn("() => { while (true) {} }");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("DISALLOWED_SYNTAX");
    }
  });

  it("safePureParseHtml returns sanitized HTML and errors cleanly in strict mode", () => {
    const clean = safePureParseHtml('<p onclick="alert(1)">Hello <strong>world</strong></p>');
    expect(clean).toEqual({ ok: true, value: "<p>Hello <strong>world</strong></p>" });

    const strict = safePureParseHtml("<script>alert(1)</script>", { strict: true });
    expect(strict.ok).toBe(false);
    if (!strict.ok) {
      expect(strict.error).toBeInstanceOf(PureParseError);
      expect(strict.error.code).toBe("UNSAFE_HTML");
    }
  });

  it("safePureParseCss returns scoped CSS and errors cleanly in strict mode", () => {
    const clean = safePureParseCss(".card { padding: 12px; position: fixed; }", {
      scope: ".pp-root",
    });
    expect(clean.ok).toBe(true);
    if (clean.ok) {
      expect(clean.value).toContain(".pp-root .card");
      expect(clean.value).not.toContain("position");
    }

    const strict = safePureParseCss("body { color: red; }", { strict: true });
    expect(strict.ok).toBe(false);
    if (!strict.ok) {
      expect(strict.error.code).toBe("UNSAFE_CSS");
    }

    const syntax = safePureParseCss(".card { color: ");
    expect(syntax.ok).toBe(false);
    if (!syntax.ok) {
      expect(syntax.error.code).toBe("SYNTAX_ERROR");
    }
  });

  it("safePureParseUi bundles HTML, CSS, and JS safely or returns error", () => {
    const ok = safePureParseUi<(n: number) => number>(
      {
        html: '<div class="card">{{val}}</div>',
        css: ".card { color: white; }",
        fn: "(n) => n * 2",
      },
      { allowClasses: ["card"], scope: ".pp-widget" },
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.html).toBe('<div class="card">{{val}}</div>');
      expect(ok.value.css).toContain(".pp-widget .card");
      expect(ok.value.fn?.(21)).toBe(42);
    }

    const bad = safePureParseUi(
      { html: "<script>alert(1)</script>", css: ".card { color: red; }" },
      { strict: true },
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("UNSAFE_HTML");
    }
  });

  it("exposes safe* methods on the pureParser convenience object", () => {
    expect(pureParser.safeFn<(x: number) => number>("(x) => x + 1").ok).toBe(true);
    expect(pureParser.safeCompileFn("(x) => x").ok).toBe(true);
    expect(pureParser.safeHtml("<p>ok</p>").ok).toBe(true);
    expect(pureParser.safeCss(".a { color: red; }").ok).toBe(true);
    expect(pureParser.safeUi({ html: "<p>ok</p>" }).ok).toBe(true);
  });

  it("rethrows unexpected non-PureParseError errors in runSafe", () => {
    expect(() =>
      runSafe(() => {
        throw new TypeError("unexpected host bug");
      }),
    ).toThrow(TypeError);
  });
});
