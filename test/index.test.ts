import { describe, expect, it } from "vitest";
import { pureParser, PureParseError } from "../src";

describe("pureParser.fn", () => {
  it("compiles valid pure arrow functions", () => {
    const fn = pureParser.fn<(a: number, b: number) => number>(
      `(a, b) => { const m = Math.max(a, b); return m * 2; }`
    );
    expect(fn(3, 7)).toBe(14);
  });

  it("clones object inputs to prevent caller mutation", () => {
    const fn = pureParser.fn<(user: { score: number }) => number>(
      `(user) => user.score + 10`
    );
    const input = { score: 5 };
    expect(fn(input)).toBe(15);
    expect(input.score).toBe(5);
  });

  it("blocks loops, assignments, and arbitrary calls", () => {
    expect(() => pureParser.fn(`(x) => { while(true) {} return x; }`)).toThrow(PureParseError);
    expect(() => pureParser.fn(`(x) => { x = 1; return x; }`)).toThrow(PureParseError);
    expect(() => pureParser.fn(`(x) => fetch("https://evil.com")`)).toThrow(PureParseError);
  });

  it("blocks prototype chain escapes", () => {
    expect(() =>
      pureParser.fn(`(x) => x.constructor.constructor("return process")()`)
    ).toThrow(PureParseError);
    expect(() => pureParser.fn(`(x) => x["constructor"]`)).toThrow(PureParseError);
  });
});

describe("pureParser.html", () => {
  it("preserves safe presentation markup", () => {
    const clean = pureParser.html(`<div class="card"><h2>Title</h2><p>Hello <b>world</b></p></div>`);
    expect(clean).toBe(`<div class="card"><h2>Title</h2><p>Hello <b>world</b></p></div>`);
  });

  it("strips scripts, event handlers, and javascript: links", () => {
    const dirty = `<p onclick="alert(1)">Hi</p><script>steal()</script><a href="javascript:alert(1)">Click</a>`;
    expect(pureParser.html(dirty)).toBe(`<p>Hi</p>Click`);
  });

  it("throws in strict mode when unsafe HTML is present", () => {
    expect(() =>
      pureParser.html(`<p>Safe</p><script>alert(1)</script>`, { strict: true })
    ).toThrow(PureParseError);
  });
});
