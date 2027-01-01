import { describe, expect, it } from "vitest";
import {
  createDomPurifyConfig,
  PureParseError,
  pureInspectHtml,
  pureParseHtml,
  pureParser,
} from "../src";

describe("pureParseHtml and pureInspectHtml", () => {
  it("preserves safe presentation tags and strips class by default", () => {
    const clean = pureParser.html(
      `<div class="fixed inset-0 z-50"><h2>Title</h2><p>Hello <b>world</b></p></div>`,
    );
    expect(clean).toBe(`<div><h2>Title</h2><p>Hello <b>world</b></p></div>`);
  });

  it("supports allowClasses as boolean, string[], RegExp, and predicate", () => {
    const input = `<p class="card prose-lg fixed">Hi</p>`;
    expect(pureParseHtml(input, { allowClasses: true })).toBe(input);
    expect(pureParseHtml(input, { allowClasses: ["card"] })).toBe(`<p class="card">Hi</p>`);
    expect(pureParseHtml(input, { allowClasses: /^prose-/ })).toBe(`<p class="prose-lg">Hi</p>`);
    expect(
      pureParseHtml(input, {
        allowClasses: (cls, tag) => tag === "p" && cls === "card",
      }),
    ).toBe(`<p class="card">Hi</p>`);
  });

  it("strips scripts, event handlers, javascript: links, and protocol-relative URLs", () => {
    const dirty = `<p onclick="alert(1)">Hi</p><script>steal()</script><a href="javascript:alert(1)">Click</a><a href="//evil.com">Proto</a>`;
    expect(pureParseHtml(dirty)).toBe(`<p>Hi</p>ClickProto`);
    expect(pureParseHtml(`<a href="//evil.com">Proto</a>`, { allowLinks: true })).toBe(
      `<a>Proto</a>`,
    );
    expect(pureParseHtml(`<a href="&#106;avascript:alert(1)">Bad</a>`, { allowLinks: true })).toBe(
      `<a>Bad</a>`,
    );
  });

  it("hardens allowed links with rel='noopener noreferrer nofollow' and allows mailto/https", () => {
    const clean = pureParseHtml(
      `<a href="https://example.com" title="Ex" target="_blank">Link</a> <a href="mailto:hi@example.com">Mail</a>`,
      { allowLinks: true },
    );
    expect(clean).toBe(
      `<a href="https://example.com" title="Ex" rel="noopener noreferrer nofollow">Link</a> <a href="mailto:hi@example.com" rel="noopener noreferrer nofollow">Mail</a>`,
    );
  });

  it("allows protocol-relative URLs only when explicitly opted in", () => {
    expect(
      pureParseHtml(`<a href="//example.com">Link</a>`, {
        allowLinks: true,
        allowProtocolRelative: true,
      }),
    ).toBe(`<a href="//example.com" rel="noopener noreferrer nofollow">Link</a>`);
  });

  it("does not throw false positives in strict mode on benign HTML normalization", () => {
    const benignSamples = [
      `<p>a & b</p>`,
      `<br/>`,
      `<DIV>hi</DIV>`,
      `<p>unclosed`,
      `<a href="https://example.com" title='hi'>link</a>`,
    ];
    for (const html of benignSamples) {
      expect(() => pureParseHtml(html, { strict: true, allowLinks: true })).not.toThrow();
    }
  });

  it("throws PureParseError(UNSAFE_HTML) in strict mode and returns detailed report", () => {
    const dirty = `<p onclick="x()" class="evil">Hi</p><script>evil()</script><a href="javascript:alert(1)">bad</a>`;
    const report = pureParser.inspectHtml(dirty, { allowLinks: true });
    expect(report.changed).toBe(true);
    expect(report.removedTags).toEqual(["script"]);
    expect(report.removedAttributes).toContainEqual({ tag: "p", attribute: "onclick" });
    expect(report.removedAttributes).toContainEqual({ tag: "p", attribute: "class" });
    expect(report.removedAttributes).toContainEqual({ tag: "a", attribute: "href" });
    expect(report.removedSchemes).toContain("javascript");

    expect(() => pureParseHtml(dirty, { strict: true, allowLinks: true })).toThrow(
      expect.objectContaining({ code: "UNSAFE_HTML" }),
    );
  });

  it("rejects inherently unsafe tags and unsafe URL schemes in options", () => {
    expect(() => pureParseHtml("<b>ok</b>", { allowedTags: ["script"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseHtml("<b>ok</b>", { allowedTags: ["svg"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseHtml("<b>ok</b>", { allowedSchemes: ["javascript"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseHtml("<b>ok</b>", { limits: { maxCodeLength: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
  });

  it("allows unsafe tags only when allowUnsafeTags is explicitly true", () => {
    const html = pureParseHtml(`<p>ok</p><style>.a{color:red}</style>`, {
      allowedTags: ["p", "style"],
      allowUnsafeTags: true,
    });
    expect(html).toBe(`<p>ok</p><style>.a{color:red}</style>`);
  });

  it("validates non-string input and limits.maxCodeLength", () => {
    expect(() => pureParseHtml(null as unknown as string)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
    expect(() => pureParseHtml("<p>hello world</p>", { limits: { maxCodeLength: 5 } })).toThrow(
      expect.objectContaining({ code: "INPUT_TOO_LARGE" }),
    );
  });

  it("enforces limits.maxDepth and limits.maxNodes without void tags leaking depth", () => {
    expect(() => pureParseHtml("<b>ok</b>", { limits: { maxDepth: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseHtml("<b>ok</b>", { limits: { maxNodes: -1 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() =>
      pureParseHtml("<div><div><p>deep</p></div></div>", { limits: { maxDepth: 2 } }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() => pureParseHtml("<p>1</p><p>2</p><p>3</p>", { limits: { maxNodes: 2 } })).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" }),
    );
    expect(pureParseHtml("<div>a<br><hr>b</div>", { limits: { maxDepth: 2, maxNodes: 4 } })).toBe(
      "<div>a<br /><hr />b</div>",
    );
    expect(pureParseHtml("</div><p>ok</p>", { limits: { maxDepth: 1 } })).toBe("<p>ok</p>");
  });

  it("records disallowed schemes inside disallowed tags and non-href URL attributes", () => {
    const report = pureInspectHtml(`<img src="javascript:alert(1)"><div href="//evil.com">x</div>`);
    expect(report.removedTags).toContain("img");
    expect(report.removedSchemes).toContain("javascript");
    expect(report.removedSchemes).toContain("//");
    expect(report.html).toBe(`<div>x</div>`);
  });

  it("enforces allowedHosts for HTML links with exact and wildcard subdomains", () => {
    expect(() => pureParseHtml(`<p>ok</p>`, { allowedHosts: ["*"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseHtml(`<p>ok</p>`, { allowedHosts: ["https://example.com"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );

    const input = [
      `<a href="https://EXAMPLE.com/docs">exact</a>`,
      `<a href="https://cdn.example.com/a">sub</a>`,
      `<a href="https://evilexample.com/a">spoof</a>`,
      `<a href="https://example.com@evil.com/a">userinfo</a>`,
      `<a href="/local">rel</a>`,
      `<a href="mailto:hi@example.com">mail</a>`,
    ].join(" ");
    const report = pureInspectHtml(input, {
      allowLinks: true,
      allowedHosts: ["example.com", "*.example.com"],
    });
    expect(report.html).toContain(`href="https://EXAMPLE.com/docs"`);
    expect(report.html).toContain(`href="https://cdn.example.com/a"`);
    expect(report.html).toContain(`href="/local"`);
    expect(report.html).toContain(`href="mailto:hi@example.com"`);
    expect(report.html).not.toContain("evilexample.com");
    expect(report.html).not.toContain("evil.com");
    expect(report.removedSchemes).toContain("host:evilexample.com");
    expect(report.removedSchemes).toContain("host:evil.com");
    expect(report.changed).toBe(true);

    expect(() =>
      pureParseHtml(`<a href="https://example.com">root</a>`, {
        allowLinks: true,
        allowedHosts: ["*.example.com"],
        strict: true,
      }),
    ).toThrow(expect.objectContaining({ code: "UNSAFE_HTML" }));
  });

  it("exposes PureParseError cleanly", () => {
    const err = new PureParseError("boom", "UNSAFE_HTML", { line: 1, column: 2 });
    expect(err.name).toBe("PureParseError");
    expect(err.code).toBe("UNSAFE_HTML");
    expect(err.loc).toEqual({ line: 1, column: 2 });
  });

  it("builds policy-aligned DOMPurify configs for browser-only usage", () => {
    const strictCfg = createDomPurifyConfig();
    expect(strictCfg.ALLOWED_TAGS).not.toContain("a");
    expect(strictCfg.ALLOWED_ATTR).toEqual([]);
    expect(strictCfg.FORBID_TAGS).toContain("script");
    expect(strictCfg.ALLOW_UNKNOWN_PROTOCOLS).toBe(false);
    expect(strictCfg.ALLOW_DATA_ATTR).toBe(false);
    expect(strictCfg.ALLOWED_URI_REGEXP.test("https://example.com")).toBe(true);
    expect(strictCfg.ALLOWED_URI_REGEXP.test("javascript:alert(1)")).toBe(false);
    expect(strictCfg.ALLOWED_URI_REGEXP.test("//evil.com")).toBe(false);

    const linkCfg = createDomPurifyConfig({ allowLinks: true, allowClasses: ["prose"] });
    expect(linkCfg.ALLOWED_TAGS).toContain("a");
    expect(linkCfg.ALLOWED_ATTR).toEqual(["class", "href", "title", "rel"]);

    const emptySchemesCfg = createDomPurifyConfig({ allowedSchemes: [] });
    expect(emptySchemesCfg.ALLOWED_URI_REGEXP.test("https://example.com")).toBe(false);
    expect(emptySchemesCfg.ALLOWED_URI_REGEXP.test("/relative")).toBe(true);

    expect(() => createDomPurifyConfig({ allowedTags: ["script"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
  });
});
