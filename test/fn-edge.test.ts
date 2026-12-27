import { describe, expect, it } from "vitest";
import { inspectPureFn, PureParseError, parsePureFn, pureParser } from "../src";

describe("parsePureFn ergonomics, inspection, and edge cases", () => {
  it("supports default parameters and destructuring defaults", () => {
    const greet = parsePureFn<(name?: string, greeting?: string) => string>(
      `(name = "world", greeting = "Hello " + name) => greeting`,
    );
    expect(greet()).toBe("Hello world");
    expect(greet("Ada")).toBe("Hello Ada");
    expect(greet("Ada", "Hi")).toBe("Hi");

    const fromObj = parsePureFn<(cfg?: { host?: string; port?: number }) => string>(
      `({ host = "localhost", port = 3000 } = {}) => \`\${host}:\${port}\``,
    );
    expect(fromObj()).toBe("localhost:3000");
    expect(fromObj({ port: 8080 })).toBe("localhost:8080");
  });

  it("supports rest parameters and array/object rest destructuring", () => {
    const sumRest = parsePureFn<(first: number, ...rest: number[]) => number>(
      `(first, ...rest) => rest.reduce((acc, n) => acc + n, first)`,
    );
    expect(sumRest(10, 1, 2, 3)).toBe(16);

    const splitArr = parsePureFn<(items: number[]) => { head: number; tail: number[] }>(
      `([head, ...tail]) => ({ head, tail })`,
    );
    expect(splitArr([1, 2, 3, 4])).toEqual({ head: 1, tail: [2, 3, 4] });

    const omitKey = parsePureFn<
      (obj: { secret: string; a: number; b: number }) => Record<string, unknown>
    >(`({ secret, ...publicFields }) => ({ ...publicFields, hadSecret: Boolean(secret) })`);
    expect(omitKey({ secret: "x", a: 1, b: 2 })).toEqual({ a: 1, b: 2, hadSecret: true });
  });

  it("inspects pure functions without executing them", () => {
    const report = pureParser.inspectFn(
      `(price, { tax = 0.1 } = {}) => Math.round(price * (1 + tax)) + Number(String(1))`,
    );
    expect(report.params).toEqual(["price", "tax"]);
    expect(report.usedNamespaces).toEqual(["Math", "Number", "String"]);
    expect(report.usedMethods).toEqual(["Math.round", "Number", "String"]);
    expect(report.usesRandom).toBe(false);
    expect(report.astDepth).toBeGreaterThan(0);
    expect(report.nodeCount).toBeGreaterThan(5);

    const randomReport = inspectPureFn(`() => Math.random()`, { allowRandom: true });
    expect(randomReport.usesRandom).toBe(true);
    expect(randomReport.usedNamespaces).toEqual(["Math"]);
  });

  it("covers array, string, number, and object edge cases", () => {
    const fn = parsePureFn<() => Record<string, unknown>>(`
      () => ({
        arrFromEmptyLike: Array.from({ length: -5 }),
        arrFromNoMap: Array.from({ length: 2, "0": "a", "1": "b" }),
        findMiss: [1, 2].find((x) => x > 10),
        findIdxMiss: [1, 2].findIndex((x) => x > 10),
        findLastMiss: [1, 2].findLast((x) => x > 10),
        findLastIdxMiss: [1, 2].findLastIndex((x) => x > 10),
        everyFalse: [1, -1].every((x) => x > 0),
        someFalse: [1, 2].some((x) => x > 10),
        lastIdx2: [1, 2, 1].lastIndexOf(1, 1),
        flatDefault: [[1, 2], [3]].flat(),
        flatMapScalar: [1, 2].flatMap((x) => x * 2),
        joinNulls: [1, null, undefined, 2].join(),
        strLastIdx2: "abca".lastIndexOf("a", 2),
        strReplaceEmpty: "ab".replaceAll("", "-"),
        strSplitDefault: "abc".split(),
        strPadDefault: "x".padStart(3),
        strPadEndDefault: "x".padEnd(3),
        numPrecDefault: (12.3).toPrecision(),
        spreadNull: { ...null, ...undefined, a: 1 },
        spreadCall: Math.max(...[1, 9, 3]),
        chainedMissing: (null)?.foo?.bar,
        objStr: String({ a: 1 }),
        arrStr: String([1, 2]),
        numToStr: String(42),
        jsonSpace: JSON.stringify({ a: 1 }, null, 2),
        shortAnd: false && (1 / 0),
        shortOr: true || (1 / 0),
        shortNull: "ok" ?? "fallback"
      })
    `);
    expect(fn()).toEqual({
      arrFromEmptyLike: [],
      arrFromNoMap: ["a", "b"],
      findMiss: undefined,
      findIdxMiss: -1,
      findLastMiss: undefined,
      findLastIdxMiss: -1,
      everyFalse: false,
      someFalse: false,
      lastIdx2: 0,
      flatDefault: [1, 2, 3],
      flatMapScalar: [2, 4],
      joinNulls: "1,,,2",
      strLastIdx2: 0,
      strReplaceEmpty: "-a-b-",
      strSplitDefault: ["abc"],
      strPadDefault: "  x",
      strPadEndDefault: "x  ",
      numPrecDefault: "12.3",
      spreadNull: { a: 1 },
      spreadCall: 9,
      chainedMissing: undefined,
      objStr: "[object Object]",
      arrStr: "1,2",
      numToStr: "42",
      jsonSpace: '{\n  "a": 1\n}',
      shortAnd: false,
      shortOr: true,
      shortNull: "ok",
    });
  });

  it("throws structured PureParseError on invalid builtin arguments", () => {
    expect(() => parsePureFn(`() => [].reduce((a, b) => a + b)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => [].reduceRight((a, b) => a + b)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => [1].map(123)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => Array.from(123)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => Array.from([1], 123)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => Object.fromEntries(123)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => Object.fromEntries([["onlyKey"]])`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => Object.keys(123)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => JSON.parse("{bad")`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => "a".repeat(-1)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => "a".includes(123)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => (1).toFixed(200)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => (1).toPrecision(0)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => (1).toUpperCase()`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => "a".map((x) => x)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => [1].toUpperCase()`)()).toThrow(PureParseError);
    expect(() => parsePureFn<(x: unknown) => unknown>(`([a]) => a`)(123)).toThrow(PureParseError);
    expect(() => parsePureFn<(x: unknown) => unknown>(`({ a }) => a`)(123)).toThrow(PureParseError);
    expect(() => parsePureFn<(x: unknown) => unknown>(`(x) => x.a`)(null)).toThrow(PureParseError);
    expect(() => parsePureFn<(x: unknown) => unknown>(`(x) => [...x]`)(123)).toThrow(
      PureParseError,
    );
    expect(() => parsePureFn<(x: unknown) => unknown>(`(x) => ({ ...x })`)(123)).toThrow(
      PureParseError,
    );
    expect(() => parsePureFn<(x: unknown) => unknown>(`(x) => Math.max(...x)`)(123)).toThrow(
      PureParseError,
    );
    expect(() => parsePureFn(`() => { const x = 1; const x = 2; return x; }`)).toThrow(
      PureParseError,
    );
    expect(() =>
      parsePureFn(`() => Math.max(1, 2)`, { limits: { maxCallDepth: 1 } })(),
    ).not.toThrow();
    expect(() =>
      parsePureFn(`() => [1].map((x) => [x].map((y) => y))`, { limits: { maxCallDepth: 2 } })(),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
  });

  it("blocks disallowed patterns and validation corner cases", () => {
    expect(() => parsePureFn(`({ [a]: b }) => b`)).toThrow(PureParseError);
    expect(() => parsePureFn(`(a = 1) => 1n`)).toThrow(PureParseError);
    expect(() => parsePureFn(`() => [1, , 2]`)).toThrow(PureParseError);
    expect(() => parsePureFn(`() => Math["PI"]`)).toThrow(PureParseError);
    expect(() => parsePureFn(`() => (x => x)()`)).toThrow(PureParseError);
    expect(() => parsePureFn(`() => foo(1)`)).toThrow(PureParseError);
    expect(() => parsePureFn(`() => String(x => x)`)()).toThrow(PureParseError);
    expect(() => parsePureFn(`() => (x => x) + 1`)()).toThrow(PureParseError);
    expect(parsePureFn(`() => typeof (x => x)`)()).toBe("function");
    expect(() =>
      parsePureFn<(x: unknown) => unknown>(`(x) => x`, { limits: { maxObjectKeys: 1 } })({
        a: 1,
        b: 2,
      }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      parsePureFn<(x: unknown) => unknown>(`(x) => x`, { limits: { maxArrayLength: 1 } })([1, 2]),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      parsePureFn<(x: unknown) => unknown>(`(x) => x`, { limits: { maxStringLength: 2 } })("abcd"),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
    expect(() =>
      parsePureFn<(x: unknown) => unknown>(`(x) => x`, { limits: { maxAstDepth: 1 } })({
        a: { b: { c: 1 } },
      }),
    ).toThrow(expect.objectContaining({ code: "RESOURCE_LIMIT" }));
  });
});
