import { describe, expect, it, vi } from "vitest";
import { createPureFnCache, PureParseError, pureParseFn } from "../src";

describe("pureParseFn red-team security suite", () => {
  it("blocks v0.1.0 exploit: shadowing Math to achieve arbitrary code execution", () => {
    const exploit = `() => {
      const Math = { fn: Object.getOwnPropertyDescriptor(Object.getPrototypeOf(() => 1), "constructor").value };
      const payload = Math.fn("return globalThis.process.env.USER");
      return JSON.stringify({ toJSON: payload });
    }`;
    expect(() => pureParseFn(exploit)).toThrow(PureParseError);
  });

  it("blocks v0.1.0 exploit: shadowing Math with globalThis.process", () => {
    expect(() =>
      pureParseFn(`() => { const Math = globalThis.process; return Math.cwd(); }`),
    ).toThrow(PureParseError);
  });

  it("blocks v0.1.0 exploit: reading process.env and globalThis", () => {
    expect(() => pureParseFn(`() => process.env.USER`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_IDENTIFIER" }),
    );
    expect(() => pureParseFn(`() => globalThis.process.version`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_IDENTIFIER" }),
    );
    expect(() => pureParseFn(`() => window.location`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_IDENTIFIER" }),
    );
    expect(() => pureParseFn(`() => fetch("https://evil.com")`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_CALL" }),
    );
  });

  it("blocks v0.1.0 exploit: prototype pollution and global mutation", () => {
    expect(() =>
      pureParseFn(`() => Object.assign(Object.getPrototypeOf({}), { __polluted__: true })`),
    ).toThrow(PureParseError);
    expect(() => pureParseFn(`() => Object.assign(globalThis, { __pwned__: 42 })`)).toThrow(
      PureParseError,
    );
    expect(() => pureParseFn(`() => Object.defineProperty({}, "x", { value: 1 })`)).toThrow(
      PureParseError,
    );
    expect(() => pureParseFn(`() => Object.setPrototypeOf({}, {})`)).toThrow(PureParseError);
    expect(() => pureParseFn(`() => Object.getOwnPropertyDescriptor({}, "x")`)).toThrow(
      PureParseError,
    );
  });

  it("blocks prototype properties statically, dynamically, and via JSON.parse or Object.fromEntries", () => {
    expect(() => pureParseFn(`(x) => x.constructor`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
    expect(() => pureParseFn(`(x) => x["__proto__"]`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
    expect(() => pureParseFn(`() => ({ __proto__: {} })`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
    expect(() => pureParseFn(`({ constructor }) => constructor`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
    expect(() => pureParseFn(`() => ({ ["a"]: 1 })`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );

    const dynamicRead =
      pureParseFn<(x: Record<string, unknown>, k: string) => unknown>(`(x, k) => x[k]`);
    expect(() => dynamicRead({ a: 1 }, "constructor")).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
    expect(() => dynamicRead({ a: 1 }, "__proto__")).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );

    const jsonPoison = pureParseFn<() => unknown>(
      `() => JSON.parse('{"__proto__": {"polluted": true}}')`,
    );
    expect(() => jsonPoison()).toThrow(expect.objectContaining({ code: "DISALLOWED_PROPERTY" }));

    const fromEntriesPoison = pureParseFn<() => unknown>(
      `() => Object.fromEntries([["__proto__", { x: 1 }]])`,
    );
    expect(() => fromEntriesPoison()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
  });

  it("blocks v0.1.0 exploit: getter recursion, mutating statements, RegExp, and closures as return", () => {
    expect(() =>
      pureParseFn(
        `() => { const o = {}; const d = Object.defineProperty(o, "a", { get: () => o.a }); return d.a; }`,
      ),
    ).toThrow(PureParseError);
    expect(() => pureParseFn(`() => ({ get a() { return 1; } })`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => { while (true) {} return x; }`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => { let y = x; return y; }`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => { x = 1; return x; }`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => /a+/.test(x)`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => /a+/`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => delete x.a`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => x instanceof Object`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => "a" in x`)).toThrow(PureParseError);
    expect(() => pureParseFn(`async () => 1`)).toThrow(PureParseError);
    expect(() => pureParseFn(`function() { return 1; }`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => [1, 2].push(3)`)).toThrow(PureParseError);
    expect(() => pureParseFn(`(x) => [1, 2].sort()`)).toThrow(PureParseError);
    expect(() => pureParseFn<() => unknown>(`() => ({ map: 1 }).map()`)()).toThrow(
      expect.objectContaining({ code: "DISALLOWED_CALL" }),
    );

    const returnsClosure = pureParseFn<() => unknown>(`() => (x) => x + 1`);
    expect(() => returnsClosure()).toThrow(expect.objectContaining({ code: "DISALLOWED_SYNTAX" }));
  });

  it("blocks JSON reviver/replacer and non-namespace references", () => {
    const jsonReviver = pureParseFn<() => unknown>(`() => JSON.parse('{"a":1}', (k, v) => v)`);
    expect(() => jsonReviver()).toThrow(expect.objectContaining({ code: "DISALLOWED_CALL" }));
    const jsonReplacer = pureParseFn<() => unknown>(`() => JSON.stringify({ a: 1 }, (k, v) => v)`);
    expect(() => jsonReplacer()).toThrow(expect.objectContaining({ code: "DISALLOWED_CALL" }));
    expect(() => pureParseFn(`() => Math`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_GLOBAL" }),
    );
    expect(() => pureParseFn(`() => Math.nonExistent`)).toThrow(
      expect.objectContaining({ code: "DISALLOWED_PROPERTY" }),
    );
  });

  it("enforces DoS resource limits on code size, depth, steps, arrays, strings, and objects", () => {
    expect(() =>
      pureParseFn(`() => "${"a".repeat(200)}"`, { limits: { maxCodeLength: 50 } }),
    ).toThrow(expect.objectContaining({ code: "INPUT_TOO_LARGE" }));

    expect(() => pureParseFn(`() => 1`, { limits: { maxSteps: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );

    expect(() => pureParseFn(`() => (((((1)))))`, { limits: { maxAstDepth: 2 } })).not.toThrow();

    expect(() => pureParseFn(`() => [[[[[1]]]]]`, { limits: { maxAstDepth: 3 } })).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" }),
    );

    const stepLimited = pureParseFn<(nums: number[]) => number[]>(
      `(nums) => nums.map((x) => x + 1)`,
      { limits: { maxSteps: 20 } },
    );
    expect(() => stepLimited([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" }),
    );

    const repeatBoom = pureParseFn<() => string>(`() => "a".repeat(100000)`);
    expect(() => repeatBoom()).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));

    const padBoom = pureParseFn<() => string>(`() => "a".padStart(100000, "b")`);
    expect(() => padBoom()).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));

    const arrBoom = pureParseFn<() => unknown[]>(`() => Array.from({ length: 50000 })`);
    expect(() => arrBoom()).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));

    const concatBoom = pureParseFn<(s: string) => string>(`(s) => s + s`, {
      limits: { maxStringLength: 10 },
    });
    expect(() => concatBoom("123456")).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));

    expect(() => pureParseFn(`() => 1`, { limits: { maxNodes: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseFn(`() => 1`, { limits: { maxTimeoutMs: 0 } })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );
    expect(() => pureParseFn(`() => [1, 2, 3, 4, 5, 6]`, { limits: { maxNodes: 4 } })).toThrow(
      expect.objectContaining({ code: "RESOURCE_LIMIT" }),
    );

    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValueOnce(1_000).mockReturnValue(1_060);
    try {
      const slowFn = pureParseFn<() => number>(`() => 1 + 2`, { limits: { maxTimeoutMs: 50 } });
      expect(() => slowFn()).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("handles non-cloneable and circular inputs cleanly with PureParseError", () => {
    const fn = pureParseFn<(x: Record<string, unknown>) => unknown>(`(x) => x.a`);

    expect(() => fn({ a: 1, bad: () => {} })).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
    expect(() => fn({ a: new Date() })).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));

    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(() => fn(circular)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));

    const input = { a: 1, nested: { b: 2 } };
    const result = fn(input);
    expect(result).toBe(1);
  });

  it("enforces allowedNamespaces with cache isolation and allowNonFinite guard", () => {
    expect(() => pureParseFn(`() => 1`, { allowedNamespaces: ["Date"] })).toThrow(
      expect.objectContaining({ code: "UNSAFE_CONFIG" }),
    );

    const mathOnly = pureParseFn<(x: number) => number>(`(x) => Math.round(x * Math.PI)`, {
      allowedNamespaces: ["Math"],
    });
    expect(mathOnly(1)).toBe(3);

    expect(() => pureParseFn(`() => JSON.parse("{}")`, { allowedNamespaces: ["Math"] })).toThrow(
      expect.objectContaining({ code: "DISALLOWED_GLOBAL" }),
    );
    expect(() => pureParseFn(`() => Number("1")`, { allowedNamespaces: ["Math"] })).toThrow(
      expect.objectContaining({ code: "DISALLOWED_GLOBAL" }),
    );
    expect(() =>
      pureParseFn(`() => Number.MAX_SAFE_INTEGER`, { allowedNamespaces: ["Math"] }),
    ).toThrow(expect.objectContaining({ code: "DISALLOWED_GLOBAL" }));
    expect(() => pureParseFn(`() => Math.abs(-1)`, { allowedNamespaces: [] })).toThrow(
      expect.objectContaining({ code: "DISALLOWED_GLOBAL" }),
    );

    const cache = createPureFnCache();
    expect(
      pureParseFn<() => number>(`() => Math.abs(-2)`, { allowedNamespaces: ["Math"], cache })(),
    ).toBe(2);
    expect(() => pureParseFn(`() => Math.abs(-2)`, { allowedNamespaces: [], cache })).toThrow(
      expect.objectContaining({ code: "DISALLOWED_GLOBAL" }),
    );

    const div = pureParseFn<(a: number, b: number) => number>(`(a, b) => a / b`);
    expect(() => div(1, 0)).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
    const nested = pureParseFn<() => { items: number[] }>(`() => ({ items: [0 / 0] })`);
    expect(() => nested()).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
    const allowed = pureParseFn<(a: number, b: number) => number>(`(a, b) => a / b`, {
      allowNonFinite: true,
    });
    expect(allowed(1, 0)).toBe(Number.POSITIVE_INFINITY);
  });
});
