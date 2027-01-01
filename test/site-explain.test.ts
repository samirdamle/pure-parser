import { describe, expect, it } from "vitest";
import {
  buildCodeSnippet,
  explainCssReport,
  explainError,
  explainHtmlReport,
  type SnippetState,
} from "../site/src/explain";
import { CSS_PRESETS, FN_PRESETS, HTML_PRESETS, UI_PRESETS } from "../site/src/presets";
import { PureParseError, pureInspectCss, pureInspectFn, pureInspectHtml } from "../src/index";

function makeSnippetState(overrides: Partial<SnippetState> = {}): SnippetState {
  return {
    tab: "fn",
    fn: {
      code: "(price, off = 0.2) => price * (1 - off)",
      args: "[100, 0.25]",
      allowRandom: false,
    },
    html: {
      input: '<p onclick="alert(1)">Hello</p>',
      allowLinks: false,
      allowClasses: "",
      allowProtocolRelative: false,
      strict: false,
    },
    css: {
      input: ".card { color: indigo; position: fixed; }",
      scope: "",
      allowUrls: false,
      allowImportant: false,
      allowCustomProperties: false,
      allowMedia: false,
      strict: false,
    },
    ui: {
      html: '<div class="card">{{name}}</div>',
      css: ".card { color: white; }",
      fn: "(d) => ({ name: d.user })",
      args: '[{"user":"Jordan"}]',
      allowClasses: "",
      scope: "",
    },
    ...overrides,
  };
}

describe("explainHtmlReport", () => {
  it("returns empty array when nothing was removed", () => {
    const report = pureInspectHtml("<p><strong>All clean</strong></p>");
    expect(explainHtmlReport(report)).toEqual([]);
  });

  it("pairs removed tags, attributes, and schemes with plain-English reasons", () => {
    const notes = explainHtmlReport({
      html: "",
      changed: true,
      removedTags: ["script", "style", "iframe", "svg", "img", "form", "marquee"],
      removedAttributes: [
        { tag: "h2", attribute: "onclick" },
        { tag: "div", attribute: "class" },
        { tag: "p", attribute: "style" },
        { tag: "a", attribute: "target" },
        { tag: "a", attribute: "href" },
        { tag: "a", attribute: "href" },
        { tag: "div", attribute: "data-custom" },
      ],
      removedSchemes: ["javascript", "//", "data", "ftp"],
    });

    expect(notes).toEqual([
      { item: "<script>", reason: "Removed so untrusted code cannot run on your page." },
      { item: "<style>", reason: "Removed so it cannot change styles outside this box." },
      { item: "<iframe>", reason: "Removed so it cannot embed outside pages or plugins." },
      { item: "<svg>", reason: "Removed because these tags often hide script-based attacks." },
      {
        item: "<img>",
        reason: "Removed because images can trigger error handlers or track visitors.",
      },
      { item: "<form>", reason: "Removed to prevent fake login or phishing forms." },
      { item: "<marquee>", reason: "Not on the safe formatting list, so we removed it." },
      {
        item: "onclick on <h2>",
        reason: "Event handler removed so clicks or load errors cannot run JavaScript.",
      },
      {
        item: "class on <div>",
        reason: "Class name dropped because it is not on your allowClasses list.",
      },
      {
        item: "style on <p>",
        reason: "Inline styles removed so untrusted markup cannot reshape your page.",
      },
      {
        item: "target on <a>",
        reason: "Removed so links cannot control how tabs open without your approval.",
      },
      { item: "href on <a> (×2)", reason: "Unsafe or disallowed URL removed from <a>." },
      {
        item: "data-custom on <div>",
        reason: "Attribute is not allowed on <div>, so we dropped it.",
      },
      { item: "javascript: link", reason: "Link protocol blocked because clicking it runs code." },
      { item: "// link", reason: "Protocol-relative link blocked unless you opt in below." },
      {
        item: "data: link",
        reason: "Link protocol blocked because it can open embedded or local content.",
      },
      { item: "ftp: link", reason: "Link protocol is not on the allowed list (https, mailto)." },
    ]);
  });

  it("explains all real HTML attack presets cleanly", () => {
    for (const preset of HTML_PRESETS) {
      const report = pureInspectHtml(preset.html, {
        allowLinks: preset.allowLinks ?? true,
        allowClasses: preset.allowClasses
          ? preset.allowClasses.split(",").map((c) => c.trim())
          : undefined,
      });
      const notes = explainHtmlReport(report);
      if (preset.kind === "attack") {
        expect(notes.length).toBeGreaterThan(0);
      }
      for (const note of notes) {
        expect(note.item.length).toBeGreaterThan(0);
        expect(note.reason.length).toBeGreaterThan(10);
      }
    }
  });
});

describe("explainCssReport", () => {
  it("deduplicates overlapping removedProperties and removedValues entries", () => {
    const notes = explainCssReport({
      css: "",
      changed: true,
      removedAtRules: ["@import", "@supports"],
      removedSelectors: ['input[value^="s"]', "body", ".evil", "div > span"],
      removedProperties: [
        { selector: ".card", property: "position", reason: "disallowed property" },
        { selector: ".card", property: "z-index", reason: "disallowed property" },
        { selector: ".card", property: "pointer-events", reason: "disallowed property" },
        { selector: ".card", property: "width", reason: "disallowed function 'expression()'" },
        { selector: ".card", property: "color", reason: "hex escape blocked" },
        { selector: ".card", property: "background", reason: "url() blocked" },
        { selector: ".card", property: "filter", reason: "custom reason" },
        { selector: ".card", property: "cursor", reason: "" },
      ],
      removedValues: [
        { property: "width", reason: "disallowed function 'expression()'" },
        { property: "font-weight", reason: "stripped !important" },
      ],
    });

    const widthEntries = notes.filter((n) => n.item === "width");
    expect(widthEntries).toHaveLength(1);
    expect(widthEntries[0]?.reason).toContain("expression()");
    expect(notes.find((n) => n.item === "font-weight")?.reason).toContain("flag removed");
    expect(notes.find((n) => n.item === "@import")?.reason).toContain("outside files");
    expect(notes.find((n) => n.item === "@supports")?.reason).toContain("explicitly allow");
    expect(notes.find((n) => n.item === 'input[value^="s"]')?.reason).toContain("secret input");
    expect(notes.find((n) => n.item === "body")?.reason).toContain("entire page");
    expect(notes.find((n) => n.item === ".evil")?.reason).toContain("allowClasses");
    expect(notes.find((n) => n.item === "position")?.reason).toContain("whole app");
    expect(notes.find((n) => n.item === "z-index")?.reason).toContain("menus or modals");
    expect(notes.find((n) => n.item === "pointer-events")?.reason).toContain("real buttons");
    expect(notes.find((n) => n.item === "color")?.reason).toContain("backslash escapes");
    expect(notes.find((n) => n.item === "background")?.reason).toContain("external url()");
    expect(notes.find((n) => n.item === "filter")?.reason).toBe("Dropped (custom reason).");
    expect(notes.find((n) => n.item === "cursor")?.reason).toBe(
      "Property is not on the safe presentation list.",
    );
  });

  it("explains the real CSS attack preset with non-empty reasons", () => {
    const attack = CSS_PRESETS.find((p) => p.kind === "attack");
    expect(attack).toBeDefined();
    const report = pureInspectCss(attack!.css, { scope: attack!.scope });
    const notes = explainCssReport(report);
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(notes.some((n) => n.item === "@import")).toBe(true);
    expect(notes.some((n) => n.item === "position")).toBe(true);
  });
});

describe("explainError", () => {
  it("maps PureParseError codes to friendly headlines, tips, and locations", () => {
    const cases: Array<{ err: PureParseError; headline: string; tipPart: string }> = [
      {
        err: new PureParseError("Blocked identifier 'process'", "DISALLOWED_IDENTIFIER", {
          line: 2,
          column: 7,
        }),
        headline: "Blocked global lookup",
        tipPart: "globalThis",
      },
      {
        err: new PureParseError("Math.random is disallowed", "DISALLOWED_CALL"),
        headline: "Blocked unsafe function call",
        tipPart: "Allow Math.random()",
      },
      {
        err: new PureParseError("eval is disallowed", "DISALLOWED_CALL"),
        headline: "Blocked unsafe function call",
        tipPart: "built-in pure helpers",
      },
      {
        err: new PureParseError("while not allowed", "DISALLOWED_SYNTAX"),
        headline: "Blocked unsupported syntax",
        tipPart: "synchronous arrow function",
      },
      {
        err: new PureParseError("constructor blocked", "DISALLOWED_PROPERTY"),
        headline: "Blocked dangerous property access",
        tipPart: "Prototype and constructor",
      },
      {
        err: new PureParseError("unsafe tag", "UNSAFE_HTML"),
        headline: "Strict mode flagged unsafe HTML",
        tipPart: "Turn off strict mode",
      },
      {
        err: new PureParseError("unsafe css", "UNSAFE_CSS"),
        headline: "Strict mode flagged unsafe CSS",
        tipPart: "Turn off strict mode",
      },
      {
        err: new PureParseError("other", "RESOURCE_LIMIT"),
        headline: "Stopped before running",
        tipPart: "Edit the input",
      },
    ];

    for (const c of cases) {
      const result = explainError(c.err);
      expect(result.code).toBe(c.err.code);
      expect(result.headline).toBe(c.headline);
      expect(result.tip).toContain(c.tipPart);
    }

    expect(explainError(cases[0]!.err).loc).toBe("Line 2, column 7");
    expect(explainError(cases[1]!.err).loc).toBeUndefined();
  });

  it("handles plain Error and non-Error values", () => {
    expect(explainError(new Error("Bad JSON"))).toEqual({
      code: "ERROR",
      headline: "Something went wrong",
      message: "Bad JSON",
      tip: "Double-check your input syntax and try again.",
    });
    expect(explainError("plain string").message).toBe("plain string");
  });

  it("parses all safe presets and rejects all attack JS presets", () => {
    for (const preset of FN_PRESETS) {
      if (preset.kind === "safe") {
        const report = pureInspectFn(preset.code);
        expect(report.nodeCount).toBeGreaterThan(0);
      } else {
        expect(() => pureInspectFn(preset.code)).toThrow(PureParseError);
      }
    }
    expect(UI_PRESETS.length).toBeGreaterThanOrEqual(2);
  });
});

describe("buildCodeSnippet", () => {
  it("builds fn snippets with escaped template characters and optional allowRandom", () => {
    const snippet = buildCodeSnippet(
      makeSnippetState({
        tab: "fn",
        fn: {
          code: "() => `hi \\$" + "{name}`",
          args: "[1, 2]",
          allowRandom: true,
        },
      }),
    );
    expect(snippet).toContain('import { pureParseFn } from "@samirdamle/pure-parser/fn";');
    expect(snippet).toContain("allowRandom: true,");
    expect(snippet).toContain("const result = fn(1, 2);");
    expect(snippet).toContain("\\`hi");

    const invalidArgs = buildCodeSnippet(
      makeSnippetState({
        tab: "fn",
        fn: { code: "(x) => x", args: "{not-json", allowRandom: false },
      }),
    );
    expect(invalidArgs).toContain("const result = fn(...args);");
  });

  it("builds html, css, and ui snippets reflecting selected options", () => {
    const html = buildCodeSnippet(
      makeSnippetState({
        tab: "html",
        html: {
          input: "<p>Hi</p>",
          allowLinks: true,
          allowClasses: "card, title",
          allowProtocolRelative: true,
          strict: true,
        },
      }),
    );
    expect(html).toContain('import { pureParseHtml } from "@samirdamle/pure-parser/html";');
    expect(html).toContain("allowLinks: true,");
    expect(html).toContain('allowClasses: ["card","title"],');
    expect(html).toContain("allowProtocolRelative: true,");
    expect(html).toContain("strict: true,");

    const css = buildCodeSnippet(
      makeSnippetState({
        tab: "css",
        css: {
          input: ".card { color: red; }",
          scope: ".pp-card",
          allowUrls: true,
          allowImportant: true,
          allowCustomProperties: true,
          allowMedia: true,
          strict: true,
        },
      }),
    );
    expect(css).toContain('import { pureParseCss } from "@samirdamle/pure-parser/css";');
    expect(css).toContain('scope: ".pp-card",');
    expect(css).toContain('allowAtRules: ["media"],');
    expect(css).toContain("allowUrls: true,");
    expect(css).toContain("allowImportant: true,");
    expect(css).toContain("allowCustomProperties: true,");
    expect(css).toContain("strict: true,");

    const ui = buildCodeSnippet(
      makeSnippetState({
        tab: "ui",
        ui: {
          html: '<div class="card">{{name}}</div>',
          css: ".card { color: white; }",
          fn: "(d) => ({ name: d.user })",
          args: "[]",
          allowClasses: "card, badge",
          scope: ".pp-demo",
        },
      }),
    );
    expect(ui).toContain('import { pureParseUi } from "@samirdamle/pure-parser";');
    expect(ui).toContain('allowClasses: ["card","badge"],');
    expect(ui).toContain('scope: ".pp-demo",');

    const fnWithLimit = buildCodeSnippet(
      makeSnippetState({
        tab: "fn",
        fn: { code: "(x) => x", args: "[1]", allowRandom: false, maxCodeLength: "500" },
      }),
    );
    expect(fnWithLimit).toContain("limits: { maxCodeLength: 500 },");

    const htmlWithLimit = buildCodeSnippet(
      makeSnippetState({
        tab: "html",
        html: {
          input: "<p>Hi</p>",
          allowLinks: false,
          allowClasses: "",
          allowProtocolRelative: false,
          strict: false,
          maxCodeLength: "1024",
        },
      }),
    );
    expect(htmlWithLimit).toContain("limits: { maxCodeLength: 1024 },");

    const cssWithLimit = buildCodeSnippet(
      makeSnippetState({
        tab: "css",
        css: {
          input: ".a { color: red; }",
          scope: "",
          allowUrls: false,
          allowImportant: false,
          allowCustomProperties: false,
          allowMedia: false,
          strict: false,
          maxCodeLength: "2048",
        },
      }),
    );
    expect(cssWithLimit).toContain("limits: { maxCodeLength: 2048 },");
  });
});
