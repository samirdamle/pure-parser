import { describe, expect, it } from "vitest";
import { parsePureFn, PureParseError } from "../src";

describe("parsePureFn red-team security suite", () => {
  it("blocks v0.1.0 exploit: shadowing Math to achieve arbitrary code execution", () => {
    const exploit = `() => {
      const Math = { fn: Object.getOwnPropertyDescriptor(Object.getPrototypeOf(() => 1), "constructor").value };
      const payload = Math.fn("return globalThis.process.env.USER");
      return JSON.stringify({ toJSON: payload });
    }`;
    expect(() => parsePureFn(exploit)).toThrow(PureParseError);
  });

  it("blocks v0.1.0 exploit: shadowing Math with globalThis.process", () => {
    expect(() =>
      parsePureFn(`() => { const Math = globalThis.process; return Math.cwd(); }`)
    ).toThrow(PureParseError);
  });

  it("blocks v0.1.0 exploit: reading process.env and globalThis", () => {
    expect(() => parsePureFn(`() => process.env.USER`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_IDENTIFIER" })
    );
    expect(() => parsePureFn(`() => globalThis.process.version`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_IDENTIFIER" })
    );
    expect(() => parsePureFn(`() => window.location`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_IDENTIFIER" })
    );
    expect(() => parsePureFn(`() => fetch("https://evil.com")`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_CALL" })
    );
  });

  it("blocks v0.1.0 exploit: prototype pollution and global mutation", () => {
    expect(() =>
      parsePureFn(`() => Object.assign(Object.getPrototypeOf({}), { __polluted__: true })`)
    ).toThrow(PureParseError);
    expect(() =>
      parsePureFn(`() => Object.assign(globalThis, { __pwned__: 42 })`)
    ).toThrow(PureParseError);
    expect(() =>
      parsePureFn(`() => Object.defineProperty({}, "x", { value: 1 })`)
    ).toThrow(PureParseError);
    expect(() =>
      parsePureFn(`() => Object.setPrototypeOf({}, {})`)
    ).toThrow(PureParseError);
    expect(() =>
      parsePureFn(`() => Object.getOwnPropertyDescriptor({}, "x")`)
    ).toThrow(PureParseError);
  });

  it("blocks prototype properties statically, dynamically, and via JSON.parse or Object.fromEntries", () => {
    expect(() => parsePureFn(`(x) => x.constructor`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
    expect(() => parsePureFn(`(x) => x["__proto__"]`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
    expect(() => parsePureFn(`() => ({ __proto__: {} })`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
    expect(() => parsePureFn(`({ constructor }) => constructor`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
    expect(() => parsePureFn(`() => ({ ["a"]: 1 })`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );

    const dynamicRead = parsePureFn<(x: Record<string, unknown>, k: string) => unknown>(
      `(x, k) => x[k]`
    );
    expect(() => dynamicRead({ a: 1 }, "constructor")).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
    expect(() => dynamicRead({ a: 1 }, "__proto__")).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );

    const jsonPoison = parsePureFn<() => unknown>(
      `() => JSON.parse('{"__proto__": {"polluted": true}}')`
    );
    expect(() => jsonPoison()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );

    const fromEntriesPoison = parsePureFn<() => unknown>(
      `() => Object.fromEntries([["__proto__", { x: 1 }]])`
    );
    expect(() => fromEntriesPoison()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
  });

  it("blocks v0.1.0 exploit: getter recursion, mutating statements, RegExp, and closures as return", () => {
    expect(() =>
      parsePureFn(`() => { const o = {}; const d = Object.defineProperty(o, "a", { get: () => o.a }); return d.a; }`)
    ).toThrow(PureParseError);
    expect(() => parsePureFn(`() => ({ get a() { return 1; } })`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => { while (true) {} return x; }`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => { let y = x; return y; }`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => { x = 1; return x; }`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => /a+/.test(x)`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => /a+/`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => delete x.a`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => x instanceof Object`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => "a" in x`)).toThrow(PureParseError);
    expect(() => parsePureFn(`async () => 1`)).toThrow(PureParseError);
    expect(() => parsePureFn(`function() { return 1; }`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => [1, 2].push(3)`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(x) => [1, 2].sort()`)).toThrow(PureParseError);
    expect(() => parsePureFn<() => unknown>(`() => ({ map: 1 }).map()`)()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_CALL" })
    );

    const returnsClosure = parsePureFn<() => unknown>(`() => (x) => x + 1`);
    expect(() => returnsClosure()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_SYNTAX" })
    );
  });

  it("blocks JSON reviver/replacer and non-namespace references", () => {
    const jsonReviver = parsePureFn<() => unknown>(
      `() => JSON.parse('{"a":1}', (k, v) => v)`
    );
    expect(() => jsonReviver()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_CALL" })
    );
    const jsonReplacer = parsePureFn<() => unknown>(
      `() => JSON.stringify({ a: 1 }, (k, v) => v)`
    );
    expect(() => jsonReplacer()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_CALL" })
    );
    expect(() => parsePureFn(`() => Math`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_GLOBAL" })
    );
    expect(() => parsePureFn(`() => Math.nonExistent`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" })
    );
  });

  it("enforces DoS resource limits on code size, depth, steps, arrays, strings, and objects", () => {
    expect(() =>
      parsePureFn(`() => "${"a".repeat(200)}"`, { limits: { maxCodeLength: 50 } })
    ).toThrow(expect.objectContaining({ code: "INPUT_TOO_LARGE" }));

    expect(() =>
      parsePureFn(`() => 1`, { limits: { maxSteps: 0 } })
    ).toThrow(expect.objectContaining({ code: "UNSAFE_CONFIG" }));

    expect(() =>
      parsePureFn(`() => (((((1)))))`, { limits: { maxAstDepth: 2 } })
    ).not.toThrow();

    expect(() =>
      parsePureFn(`() => [[[[[1]]]]]`, { limits: { maxAstDepth: 3 } })
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));

    const stepLimited = parsePureFn<(nums: number[]) => number[]>(
      `(nums) => nums.map((x) => x + 1)`,
      { limits: { maxSteps: 20 } }
    );
    expect(() => stepLimited([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" })
    );

    const repeatBoom = parsePureFn<() => string>(`() => "a".repeat(100000)`);
    expect(() => repeatBoom()).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" })
    );

    const padBoom = parsePureFn<() => string>(`() => "a".padStart(100000, "b")`);
    expect(() => padBoom()).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" })
    );

    const arrBoom = parsePureFn<() => unknown[]>(`() => Array.from({ length: 50000 })`);
    expect(() => arrBoom()).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" })
    );

    const concatBoom = parsePureFn<(s: string) => string>(`(s) => s + s`, {
      limits: { maxStringLength: 10 },
    });
    expect(() => concatBoom("123456")).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" })
    );
  });

  it("handles non-cloneable and circular inputs cleanly with PureParseError", () => {
    const fn = parsePureFn<(x: Record<string, unknown>) => unknown>(`(x) => x.a`);

    expect(() => fn({ a: 1, bad: () => {} })).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" })
    );
    expect(() => fn({ a: new Date() })).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" })
    );

    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(() => fn(circular)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" })
    );

    const input = { a: 1, nested: { b: 2 } };
    const result = fn(input);
    expect(result).toBe(1);
  });
});
