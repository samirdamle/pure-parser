import { describe, expect, it } from "vitest";
import { parsePureFn, pureParser, PureParseError } from "../src";

describe("parsePureFn functional subset", () => {
  it("evaluates block and concise arrow functions with comments", () => {
    const fn = pureParser.fn<(a: number, b: number) => number>(`
      // Compute doubled maximum
      (a, b) => {
        const m = Math.max(a, b);
        return m * 2;
      } // trailing comment
    `);
    expect(fn(3, 7)).toBe(14);

    const double = parsePureFn<(x: number) => number>(`(x) => x * 2`);
    expect(double(21)).toBe(42);
  });

  it("supports nested const blocks, return without value, and undefined", () => {
    const fn = parsePureFn<(flag: boolean) => number | undefined>(`
      (flag) => {
        const base = 10;
        {
          const inner = base + 5;
          if_not_used: {
          }
        }
        return flag ? base : undefined;
      }
    `.replace("if_not_used: {\n          }", ""));
    expect(fn(true)).toBe(10);
    expect(fn(false)).toBeUndefined();

    const emptyReturn = parsePureFn<() => undefined>(`() => { return; }`);
    expect(emptyReturn()).toBeUndefined();

    const noReturn = parsePureFn<() => undefined>(`() => { const x = 1; }`);
    expect(noReturn()).toBeUndefined();
  });

  it("supports destructuring parameters and const declarations", () => {
    const fn = parsePureFn<
      (input: { user: { name: string }; scores: [number, number, number] }) => string
    >(
      `({ user: { name }, scores: [first, , third] }) => {
        const total = first + third;
        return \`\${name}: \${total}\`;
      }`
    );
    expect(fn({ user: { name: "Ada" }, scores: [10, 99, 15] })).toBe("Ada: 25");
  });

  it("supports optional chaining, nullish coalescing, logical, unary, and binary operators", () => {
    const fn = parsePureFn<
      (data: { profile?: { city?: string; tags?: string[] } } | null) => {
        city: string;
        firstTag: string | undefined;
        missing: unknown;
        math: number;
        cmp: boolean;
        kind: string;
      }
    >(
      `(data) => ({
        city: data?.profile?.city ?? "unknown",
        firstTag: data?.profile?.tags?.[0],
        missing: void 0,
        math: (2 ** 3) + (5 % 2) + (4 >> 1) + (1 << 2) + (3 & 1) + (2 | 1) + (5 ^ 1) - 1 + (+1) + (-1),
        cmp: (1 == 1) && (1 != 2) && (1 === 1) && (1 !== 2) && (1 < 2) && (2 <= 2) && (3 > 2) && (3 >= 3) && !false,
        kind: typeof (data?.profile?.city ?? "x")
      })`
    );
    expect(fn(null)).toEqual({
      city: "unknown",
      firstTag: undefined,
      missing: undefined,
      math: 22,
      cmp: true,
      kind: "string",
    });
    expect(fn({ profile: { city: "SF", tags: ["ts"] } })).toEqual({
      city: "SF",
      firstTag: "ts",
      missing: undefined,
      math: 22,
      cmp: true,
      kind: "string",
    });
  });

  it("supports array and object spread safely", () => {
    const fn = parsePureFn<(a: number[], b: { x: number }) => { arr: number[]; obj: Record<string, number> }>(
      `(a, b) => ({
        arr: [...a, 4, 5],
        obj: { ...b, y: 2 }
      })`
    );
    expect(fn([1, 2, 3], { x: 1 })).toEqual({
      arr: [1, 2, 3, 4, 5],
      obj: { x: 1, y: 2 },
    });
  });

  it("supports safe array methods without mutating input", () => {
    const input = [3, 1, 4, 1, 5];
    const fn = parsePureFn<(nums: number[]) => Record<string, unknown>>(`
      (nums) => ({
        mapped: nums.map((n) => n * 2),
        filtered: nums.filter((n) => n >= 3),
        sum: nums.reduce((acc, n) => acc + n, 0),
        sumNoInit: nums.reduce((acc, n) => acc + n),
        sumRight: nums.reduceRight((acc, n) => acc - n, 20),
        sumRightNoInit: nums.reduceRight((acc, n) => acc + n),
        hasBig: nums.some((n) => n > 4),
        allPos: nums.every((n) => n > 0),
        found: nums.find((n) => n > 3),
        foundIdx: nums.findIndex((n) => n > 3),
        foundLast: nums.findLast((n) => n === 1),
        foundLastIdx: nums.findLastIndex((n) => n === 1),
        inc: nums.includes(4),
        idx: nums.indexOf(1),
        lastIdx: nums.lastIndexOf(1),
        sliced: nums.slice(1, 3),
        concatted: nums.concat([9], 10),
        flattened: [[1], [2, [3]]].flat(2),
        flatMapped: [1, 2].flatMap((n) => [n, n * 10]),
        joined: nums.join("-"),
        last: nums.at(-1),
        reversed: nums.toReversed(),
        sortedDefault: [10, 2, 1].toSorted(),
        sortedNum: nums.toSorted((a, b) => a - b),
        spliced: nums.toSpliced(1, 2, 99),
        len: nums.length
      })
    `);
    const result = fn(input);
    expect(input).toEqual([3, 1, 4, 1, 5]);
    expect(result).toEqual({
      mapped: [6, 2, 8, 2, 10],
      filtered: [3, 4, 5],
      sum: 14,
      sumNoInit: 14,
      sumRight: 6,
      sumRightNoInit: 14,
      hasBig: true,
      allPos: true,
      found: 4,
      foundIdx: 2,
      foundLast: 1,
      foundLastIdx: 3,
      inc: true,
      idx: 1,
      lastIdx: 3,
      sliced: [1, 4],
      concatted: [3, 1, 4, 1, 5, 9, 10],
      flattened: [1, 2, 3],
      flatMapped: [1, 10, 2, 20],
      joined: "3-1-4-1-5",
      last: 5,
      reversed: [5, 1, 4, 1, 3],
      sortedDefault: [1, 10, 2],
      sortedNum: [1, 1, 3, 4, 5],
      spliced: [3, 99, 1, 5],
      len: 5,
    });
  });

  it("supports safe string and number methods", () => {
    const fn = parsePureFn<(s: string, n: number) => Record<string, unknown>>(`
      (s, n) => ({
        lower: s.toLowerCase(),
        upper: s.toUpperCase(),
        trimmed: "  hi  ".trim(),
        trimStart: "  hi  ".trimStart(),
        trimEnd: "  hi  ".trimEnd(),
        sliced: s.slice(0, 2),
        sub: s.substring(1, 3),
        inc: s.includes("el"),
        starts: s.startsWith("He"),
        ends: s.endsWith("lo"),
        idx: s.indexOf("l"),
        lastIdx: s.lastIndexOf("l"),
        split: "a,b,c".split(","),
        rep: "a-b-a".replace("a", "z"),
        repAll: "a-b-a".replaceAll("a", "z"),
        padS: "5".padStart(3, "0"),
        padE: "5".padEnd(3, "0"),
        repeat: "ab".repeat(3),
        ch: s.charAt(0),
        code: s.charCodeAt(0),
        at: s.at(-1),
        concat: s.concat("!"),
        idxBracket: s[0],
        len: s.length,
        fixed: n.toFixed(2),
        prec: n.toPrecision(3)
      })
    `);
    expect(fn("Hello", 3.14159)).toEqual({
      lower: "hello",
      upper: "HELLO",
      trimmed: "hi",
      trimStart: "hi  ",
      trimEnd: "  hi",
      sliced: "He",
      sub: "el",
      inc: true,
      starts: true,
      ends: true,
      idx: 2,
      lastIdx: 3,
      split: ["a", "b", "c"],
      rep: "z-b-a",
      repAll: "z-b-z",
      padS: "005",
      padE: "500",
      repeat: "ababab",
      ch: "H",
      code: 72,
      at: "o",
      concat: "Hello!",
      idxBracket: "H",
      len: 5,
      fixed: "3.14",
      prec: "3.14",
    });
  });

  it("supports safe static namespaces (Math, Number, String, Boolean, Array, Object, JSON)", () => {
    const fn = parsePureFn<() => Record<string, unknown>>(`
      () => ({
        pi: Math.PI,
        abs: Math.abs(-5),
        maxSafe: Number.MAX_SAFE_INTEGER,
        isFin: Number.isFinite(10),
        isInt: Number.isInteger(10),
        isNan: Number.isNaN(Number("x")),
        isSafe: Number.isSafeInteger(42),
        parsedF: Number.parseFloat("3.5"),
        parsedI: Number.parseInt("10", 16),
        fromCC: String.fromCharCode(65, 66),
        fromCP: String.fromCodePoint(67),
        boolCall: Boolean(1),
        strCall: String(123),
        emptyStr: String(),
        numCall: Number("42"),
        isArr: Array.isArray([1]),
        arrOf: Array.of(1, 2),
        arrFromArr: Array.from([1, 2], (x) => x + 10),
        arrFromStr: Array.from("hi"),
        arrFromLike: Array.from({ length: 3 }, (_, i) => i),
        keys: Object.keys({ a: 1, b: 2 }),
        vals: Object.values({ a: 1, b: 2 }),
        entries: Object.entries({ a: 1 }),
        fromEntries: Object.fromEntries([["k", "v"]]),
        hasOwn: Object.hasOwn({ a: 1 }, "a"),
        hasOwnNonObj: Object.hasOwn(null, "a"),
        jsonObj: JSON.parse('{"x": 1, "y": [true, null, "ok"]}'),
        jsonStr: JSON.stringify({ x: 1 })
      })
    `);
    expect(fn()).toEqual({
      pi: Math.PI,
      abs: 5,
      maxSafe: Number.MAX_SAFE_INTEGER,
      isFin: true,
      isInt: true,
      isNan: true,
      isSafe: true,
      parsedF: 3.5,
      parsedI: 16,
      fromCC: "AB",
      fromCP: "C",
      boolCall: true,
      strCall: "123",
      emptyStr: "",
      numCall: 42,
      isArr: true,
      arrOf: [1, 2],
      arrFromArr: [11, 12],
      arrFromStr: ["h", "i"],
      arrFromLike: [0, 1, 2],
      keys: ["a", "b"],
      vals: [1, 2],
      entries: [["a", 1]],
      fromEntries: { k: "v" },
      hasOwn: true,
      hasOwnNonObj: false,
      jsonObj: { x: 1, y: [true, null, "ok"] },
      jsonStr: '{"x":1}',
    });
  });

  it("allows Math.random only when allowRandom is true", () => {
    expect(() => parsePureFn(`() => Math.random()`)).toThrow(PureParseError);
    const fn = parsePureFn<() => number>(`() => Math.random()`, { allowRandom: true });
    const value = fn();
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(1);
  });

  it("supports optional validateArgs and validateResult hooks", () => {
    const fn = parsePureFn<(x: number) => number>(`(x) => x * 2`, {
      validateArgs(args) {
        if (typeof args[0] !== "number") {
          throw new Error("x must be number");
        }
        return [args[0]];
      },
      validateResult(result) {
        if (typeof result !== "number" || result > 100) {
          throw new Error("result out of range");
        }
        return result;
      },
    });
    expect(fn(10)).toBe(20);
    expect(() => (fn as unknown as (x: string) => number)("bad")).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" })
    );
    expect(() => fn(80)).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" })
    );
  });

  it("validates non-string input, empty input, syntax errors, and multiple statements", () => {
    expect(() => parsePureFn(123 as unknown as string)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" })
    );
    expect(() => parsePureFn("   ")).toThrow(
      expect.objectContaining({ code: "SYNTAX_ERROR" })
    );
    expect(() => parsePureFn("() => {")).toThrow(
      expect.objectContaining({ code: "SYNTAX_ERROR" })
    );
    expect(() => parsePureFn("() => 1; () => 2")).toThrow(
      expect.objectContaining({ code: "SYNTAX_ERROR" })
    );
    expect(() => parsePureFn("const x = 1;")).toThrow(
      expect.objectContaining({ code: "DISALLOWED_SYNTAX" })
    );
  });
});
