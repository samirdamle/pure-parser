import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

async function importDist(filename: string): Promise<Record<string, unknown>> {
  const url = new URL(`../dist/${filename}`, import.meta.url).href;
  return (await import(/* @vite-ignore */ url)) as Record<string, unknown>;
}

describe("built package exports (ESM and CJS)", () => {
  it("exports unified and subpath APIs from ESM dist bundles", async () => {
    const root = await importDist("index.js");
    const fnMod = await importDist("fn.js");
    const htmlMod = await importDist("html.js");
    const cssMod = await importDist("css.js");

    expect(typeof root.parsePureFn).toBe("function");
    expect(typeof root.compilePureFn).toBe("function");
    expect(typeof root.inspectPureFn).toBe("function");
    expect(typeof root.createPureFnCache).toBe("function");
    expect(typeof root.parsePureHtml).toBe("function");
    expect(typeof root.inspectPureHtml).toBe("function");
    expect(typeof root.createDomPurifyConfig).toBe("function");
    expect(typeof root.parsePureCss).toBe("function");
    expect(typeof root.inspectPureCss).toBe("function");
    expect(typeof root.parsePureStyleSheet).toBe("function");
    expect(typeof root.parsePureUi).toBe("function");
    expect(typeof root.inspectPureUi).toBe("function");
    expect(typeof root.PureParseError).toBe("function");
    expect(fnMod.PureParseError).toBe(root.PureParseError);
    expect(htmlMod.PureParseError).toBe(root.PureParseError);
    expect(cssMod.PureParseError).toBe(root.PureParseError);
    expect(typeof fnMod.safeParsePureFn).toBe("function");
    expect(typeof fnMod.safeCompilePureFn).toBe("function");
    expect(typeof htmlMod.safeParsePureHtml).toBe("function");
    expect(typeof cssMod.safeParsePureCss).toBe("function");
    expect(typeof root.safeParsePureUi).toBe("function");
    expect(typeof htmlMod.HTML_POLICY_PRESETS).toBe("object");
    expect(typeof htmlMod.createHtmlPolicy).toBe("function");
    expect(typeof cssMod.CSS_POLICY_PRESETS).toBe("object");
    expect(typeof cssMod.createCssPolicy).toBe("function");

    const parseFn = fnMod.parsePureFn as <T>(code: string) => T;
    const parseHtml = htmlMod.parsePureHtml as (html: string) => string;
    const parseCss = cssMod.parsePureCss as (css: string) => string;

    expect(parseFn<(a: number, b: number) => number>(`(a, b) => a + b`)(20, 22)).toBe(42);
    expect(parseHtml(`<p onclick="alert(1)">ok</p><script>x()</script>`)).toBe(`<p>ok</p>`);
    expect(parseCss(`.card { color: red; position: fixed; }`).replace(/\s+/g, " ").trim()).toBe(
      `.card { color: red }`,
    );
  });

  it("exports unified and subpath APIs from CJS dist bundles", () => {
    const root = require("../dist/index.cjs") as Record<string, unknown>;
    const fnMod = require("../dist/fn.cjs") as {
      parsePureFn: <T>(code: string) => T;
    };
    const htmlMod = require("../dist/html.cjs") as {
      parsePureHtml: (html: string) => string;
      createDomPurifyConfig: () => { ALLOWED_TAGS: string[] };
    };
    const cssMod = require("../dist/css.cjs") as {
      parsePureCss: (css: string) => string;
    };

    expect(typeof root.pureParser).toBe("object");
    expect(typeof root.parsePureUi).toBe("function");
    expect(typeof root.inspectPureUi).toBe("function");
    expect(htmlMod.createDomPurifyConfig().ALLOWED_TAGS.length).toBeGreaterThan(0);

    const calc = fnMod.parsePureFn<(x: number) => number>(`(x) => Math.pow(x, 2)`);
    expect(calc(6)).toBe(36);
    expect(htmlMod.parsePureHtml(`<div class="spoof">hi</div>`)).toBe(`<div>hi</div>`);
    expect(
      cssMod.parsePureCss(`body { color: red; } .ok { color: green; }`).replace(/\s+/g, " ").trim(),
    ).toBe(`.ok { color: green }`);
  });
});
