import { PureParseError } from "../errors";
import {
  assertSafeKey,
  clonePureData,
  defineSafeProp,
  isPlainObject,
  type ExecutionBudget,
} from "./limits";

export interface Scope {
  parent: Scope | null;
  bindings: Map<string, unknown>;
}

export interface PureClosure {
  readonly __kind: "PureClosure";
  readonly params: unknown[];
  readonly body: unknown;
  readonly env: Scope;
}

export type ClosureInvoker = (closure: PureClosure, args: unknown[]) => unknown;

export function isPureClosure(value: unknown): value is PureClosure {
  return (
    typeof value === "object" &&
    value !== null &&
    "__kind" in value &&
    (value as { __kind?: unknown }).__kind === "PureClosure"
  );
}

const MATH_CONSTANTS = new Map<string, number>([
  ["E", Math.E],
  ["LN10", Math.LN10],
  ["LN2", Math.LN2],
  ["LOG10E", Math.LOG10E],
  ["LOG2E", Math.LOG2E],
  ["PI", Math.PI],
  ["SQRT1_2", Math.SQRT1_2],
  ["SQRT2", Math.SQRT2],
]);

const MATH_FUNCTIONS = new Map<string, (...args: number[]) => number>([
  ["abs", Math.abs],
  ["acos", Math.acos],
  ["acosh", Math.acosh],
  ["asin", Math.asin],
  ["asinh", Math.asinh],
  ["atan", Math.atan],
  ["atan2", Math.atan2],
  ["atanh", Math.atanh],
  ["cbrt", Math.cbrt],
  ["ceil", Math.ceil],
  ["clz32", Math.clz32],
  ["cos", Math.cos],
  ["cosh", Math.cosh],
  ["exp", Math.exp],
  ["expm1", Math.expm1],
  ["floor", Math.floor],
  ["fround", Math.fround],
  ["hypot", Math.hypot],
  ["imul", Math.imul],
  ["log", Math.log],
  ["log10", Math.log10],
  ["log1p", Math.log1p],
  ["log2", Math.log2],
  ["max", Math.max],
  ["min", Math.min],
  ["pow", Math.pow],
  ["round", Math.round],
  ["sign", Math.sign],
  ["sin", Math.sin],
  ["sinh", Math.sinh],
  ["sqrt", Math.sqrt],
  ["tan", Math.tan],
  ["tanh", Math.tanh],
  ["trunc", Math.trunc],
]);

const NUMBER_CONSTANTS = new Map<string, number>([
  ["EPSILON", Number.EPSILON],
  ["MAX_SAFE_INTEGER", Number.MAX_SAFE_INTEGER],
  ["MIN_SAFE_INTEGER", Number.MIN_SAFE_INTEGER],
  ["MAX_VALUE", Number.MAX_VALUE],
  ["MIN_VALUE", Number.MIN_VALUE],
  ["NaN", Number.NaN],
  ["POSITIVE_INFINITY", Number.POSITIVE_INFINITY],
  ["NEGATIVE_INFINITY", Number.NEGATIVE_INFINITY],
]);

export const STATIC_NAMESPACES: ReadonlySet<string> = new Set([
  "Math",
  "Number",
  "String",
  "Boolean",
  "Array",
  "Object",
  "JSON",
]);

export const CALLABLE_GLOBALS: ReadonlySet<string> = new Set([
  "Number",
  "String",
  "Boolean",
]);

export const ARRAY_METHODS: ReadonlySet<string> = new Set([
  "at",
  "concat",
  "every",
  "filter",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "flat",
  "flatMap",
  "includes",
  "indexOf",
  "join",
  "lastIndexOf",
  "map",
  "reduce",
  "reduceRight",
  "slice",
  "some",
  "toReversed",
  "toSorted",
  "toSpliced",
]);

export const STRING_METHODS: ReadonlySet<string> = new Set([
  "at",
  "charAt",
  "charCodeAt",
  "concat",
  "endsWith",
  "includes",
  "indexOf",
  "lastIndexOf",
  "padEnd",
  "padStart",
  "repeat",
  "replace",
  "replaceAll",
  "slice",
  "split",
  "startsWith",
  "substring",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "trimEnd",
  "trimStart",
]);

export const NUMBER_METHODS: ReadonlySet<string> = new Set([
  "toFixed",
  "toPrecision",
]);

export const ALL_ALLOWED_INSTANCE_METHODS: ReadonlySet<string> = new Set([
  ...ARRAY_METHODS,
  ...STRING_METHODS,
  ...NUMBER_METHODS,
]);

export function isAllowedStaticMethod(
  namespace: string,
  method: string,
  allowRandom: boolean
): boolean {
  switch (namespace) {
    case "Math":
      return MATH_FUNCTIONS.has(method) || (allowRandom && method === "random");
    case "Number":
      return (
        method === "isFinite" ||
        method === "isInteger" ||
        method === "isNaN" ||
        method === "isSafeInteger" ||
        method === "parseFloat" ||
        method === "parseInt"
      );
    case "String":
      return method === "fromCharCode" || method === "fromCodePoint";
    case "Array":
      return method === "isArray" || method === "of" || method === "from";
    case "Object":
      return (
        method === "keys" ||
        method === "values" ||
        method === "entries" ||
        method === "fromEntries" ||
        method === "hasOwn"
      );
    case "JSON":
      return method === "parse" || method === "stringify";
    default:
      return false;
  }
}

export function isAllowedStaticProperty(namespace: string, prop: string): boolean {
  if (namespace === "Math") {
    return MATH_CONSTANTS.has(prop);
  }
  if (namespace === "Number") {
    return NUMBER_CONSTANTS.has(prop);
  }
  return false;
}

export function readStaticProperty(namespace: string, prop: string): unknown {
  if (namespace === "Math" && MATH_CONSTANTS.has(prop)) {
    return MATH_CONSTANTS.get(prop);
  }
  if (namespace === "Number" && NUMBER_CONSTANTS.has(prop)) {
    return NUMBER_CONSTANTS.get(prop);
  }
  throw new PureParseError(
    `Access to '${namespace}.${prop}' is blocked`,
    "DISALLOWED_PROPERTY"
  );
}

function assertPureData(value: unknown): void {
  if (isPureClosure(value)) {
    throw new PureParseError(
      "Closures cannot be coerced or serialized as data",
      "DISALLOWED_SYNTAX"
    );
  }
}

export function toSafeString(value: unknown, budget: ExecutionBudget): string {
  assertPureData(value);
  if (typeof value === "string") {
    budget.assertStringLength(value.length);
    return value;
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return String(value);
  }
  if (Array.isArray(value)) {
    return safeJoin(value, ",", budget);
  }
  return "[object Object]";
}

function safeJoin(arr: unknown[], sep: string, budget: ExecutionBudget): string {
  let result = "";
  for (let i = 0; i < arr.length; i += 1) {
    budget.consumeStep();
    if (i > 0) {
      result += sep;
    }
    const item = arr[i];
    if (item !== null && item !== undefined) {
      result += toSafeString(item, budget);
    }
    budget.assertStringLength(result.length);
  }
  return result;
}

function requireClosure(value: unknown, methodName: string): PureClosure {
  if (!isPureClosure(value)) {
    throw new PureParseError(
      `Argument to '${methodName}' must be a pure arrow function`,
      "DISALLOWED_CALL"
    );
  }
  return value;
}

function assertPlainString(value: unknown, methodName: string): string {
  if (typeof value !== "string") {
    throw new PureParseError(
      `Argument to '${methodName}' must be a string`,
      "INVALID_INPUT"
    );
  }
  return value;
}

function sanitizeJsonValue(
  value: unknown,
  budget: ExecutionBudget,
  depth = 0
): unknown {
  if (depth > budget.limits.maxAstDepth) {
    throw new PureParseError(
      `JSON nesting depth exceeds limit (${budget.limits.maxAstDepth})`,
      "RESOURCE_LIMIT"
    );
  }
  budget.consumeStep();

  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return value;
  }
  if (typeof value === "string") {
    budget.assertStringLength(value.length);
    return value;
  }
  if (Array.isArray(value)) {
    budget.assertArrayLength(value.length);
    const out: unknown[] = new Array(value.length);
    for (let i = 0; i < value.length; i += 1) {
      out[i] = sanitizeJsonValue(value[i], budget, depth + 1);
    }
    return out;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    budget.assertObjectKeys(keys.length);
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      assertSafeKey(key);
      defineSafeProp(out, key, sanitizeJsonValue(value[key], budget, depth + 1));
    }
    return out;
  }
  throw new PureParseError("Invalid JSON value", "INVALID_INPUT");
}

function ensureNoClosures(value: unknown, budget: ExecutionBudget): void {
  clonePureData(value, budget.limits);
}

export function callGlobalFunction(
  name: string,
  args: unknown[],
  budget: ExecutionBudget
): unknown {
  switch (name) {
    case "Boolean":
      return Boolean(args[0]);
    case "Number": {
      const value = args[0];
      assertPureData(value);
      return Number(value);
    }
    case "String":
      return args.length === 0 ? "" : toSafeString(args[0], budget);
    default:
      throw new PureParseError(
        `Direct call to '${name}' is not allowed`,
        "DISALLOWED_CALL"
      );
  }
}

export function callStaticMethod(
  namespace: string,
  method: string,
  args: unknown[],
  budget: ExecutionBudget,
  invoke: ClosureInvoker,
  allowRandom: boolean
): unknown {
  if (!isAllowedStaticMethod(namespace, method, allowRandom)) {
    throw new PureParseError(
      `Call to '${namespace}.${method}' is blocked`,
      "DISALLOWED_CALL"
    );
  }

  switch (namespace) {
    case "Math": {
      if (method === "random") {
        return Math.random();
      }
      const fn = MATH_FUNCTIONS.get(method)!;
      const numericArgs = args.map((arg) => {
        assertPureData(arg);
        return Number(arg);
      });
      return fn(...numericArgs);
    }
    case "Number": {
      const first = args[0];
      assertPureData(first);
      switch (method) {
        case "isFinite":
          return Number.isFinite(first);
        case "isInteger":
          return Number.isInteger(first);
        case "isNaN":
          return Number.isNaN(first);
        case "isSafeInteger":
          return Number.isSafeInteger(first);
        case "parseFloat":
          return Number.parseFloat(toSafeString(first, budget));
        case "parseInt": {
          const radix = args[1] === undefined ? undefined : Number(args[1]);
          return Number.parseInt(toSafeString(first, budget), radix);
        }
      }
      break;
    }
    case "String": {
      budget.assertStringLength(args.length);
      const codes = args.map((arg) => {
        assertPureData(arg);
        return Number(arg);
      });
      return method === "fromCharCode"
        ? String.fromCharCode(...codes)
        : String.fromCodePoint(...codes);
    }
    case "Array": {
      if (method === "isArray") {
        return Array.isArray(args[0]);
      }
      if (method === "of") {
        budget.assertArrayLength(args.length);
        return [...args];
      }
      if (method === "from") {
        const source = args[0];
        const mapper = args[1];
        if (mapper !== undefined && !isPureClosure(mapper)) {
          throw new PureParseError(
            "Array.from mapper must be a pure arrow function",
            "DISALLOWED_CALL"
          );
        }
        let items: unknown[];
        if (Array.isArray(source)) {
          budget.assertArrayLength(source.length);
          items = [...source];
        } else if (typeof source === "string") {
          budget.assertArrayLength(source.length);
          items = Array.from(source);
        } else if (isPlainObject(source) && "length" in source) {
          const rawLen = Number(source.length);
          if (!Number.isFinite(rawLen) || rawLen <= 0) {
            items = [];
          } else {
            const len = Math.floor(rawLen);
            budget.assertArrayLength(len);
            items = new Array(len);
            for (let i = 0; i < len; i += 1) {
              budget.consumeStep();
              const key = String(i);
              items[i] = Object.prototype.hasOwnProperty.call(source, key)
                ? source[key]
                : undefined;
            }
          }
        } else {
          throw new PureParseError(
            "Array.from supports only arrays, strings, and array-like plain objects",
            "INVALID_INPUT"
          );
        }

        if (!mapper) {
          return items;
        }
        return items.map((item, index) => {
          budget.consumeStep();
          return invoke(mapper, [item, index]);
        });
      }
      break;
    }
    case "Object": {
      if (method === "fromEntries") {
        const entries = args[0];
        if (!Array.isArray(entries)) {
          throw new PureParseError(
            "Object.fromEntries expects an array of [key, value] pairs",
            "INVALID_INPUT"
          );
        }
        budget.assertObjectKeys(entries.length);
        const out: Record<string, unknown> = {};
        for (const entry of entries) {
          budget.consumeStep();
          if (!Array.isArray(entry) || entry.length < 2) {
            throw new PureParseError(
              "Object.fromEntries entries must be [key, value] arrays",
              "INVALID_INPUT"
            );
          }
          const key = toSafeString(entry[0], budget);
          assertSafeKey(key);
          defineSafeProp(out, key, entry[1]);
        }
        return out;
      }

      const target = args[0];
      if (!isPlainObject(target) && !Array.isArray(target)) {
        if (method === "hasOwn") {
          return false;
        }
        throw new PureParseError(
          `Object.${method} expects a plain object or array`,
          "INVALID_INPUT"
        );
      }

      if (method === "hasOwn") {
        const key = toSafeString(args[1], budget);
        assertSafeKey(key);
        return Object.prototype.hasOwnProperty.call(target, key);
      }

      const keys = Object.keys(target).filter((k) => {
        assertSafeKey(k);
        return true;
      });
      budget.assertObjectKeys(keys.length);
      if (method === "keys") {
        return keys;
      }
      if (method === "values") {
        return keys.map((k) => (target as Record<string, unknown>)[k]);
      }
      if (method === "entries") {
        return keys.map((k) => [k, (target as Record<string, unknown>)[k]]);
      }
      break;
    }
    case "JSON": {
      if (method === "parse") {
        const text = assertPlainString(args[0], "JSON.parse");
        budget.assertStringLength(text.length);
        if (args[1] !== undefined) {
          throw new PureParseError(
            "JSON.parse reviver argument is not allowed",
            "DISALLOWED_CALL"
          );
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch (err) {
          throw new PureParseError(
            `JSON.parse error: ${(err as Error).message}`,
            "INVALID_INPUT"
          );
        }
        return sanitizeJsonValue(parsed, budget);
      }
      if (method === "stringify") {
        if (args[1] !== undefined && args[1] !== null) {
          throw new PureParseError(
            "JSON.stringify replacer argument is not allowed",
            "DISALLOWED_CALL"
          );
        }
        ensureNoClosures(args[0], budget);
        const space =
          typeof args[2] === "number" || typeof args[2] === "string"
            ? args[2]
            : undefined;
        const result = JSON.stringify(args[0], undefined, space);
        if (result !== undefined) {
          budget.assertStringLength(result.length);
        }
        return result;
      }
      break;
    }
  }

  throw new PureParseError(
    `Call to '${namespace}.${method}' is blocked`,
    "DISALLOWED_CALL"
  );
}

function flatArray(
  arr: unknown[],
  depth: number,
  budget: ExecutionBudget
): unknown[] {
  const out: unknown[] = [];
  const step = (items: unknown[], remaining: number): void => {
    for (const item of items) {
      budget.consumeStep();
      if (remaining > 0 && Array.isArray(item)) {
        step(item, remaining - 1);
      } else {
        budget.assertArrayLength(out.length + 1);
        out.push(item);
      }
    }
  };
  step(arr, depth);
  return out;
}

export function callInstanceMethod(
  target: unknown,
  method: string,
  args: unknown[],
  budget: ExecutionBudget,
  invoke: ClosureInvoker
): unknown {
  if (Array.isArray(target)) {
    if (!ARRAY_METHODS.has(method)) {
      throw new PureParseError(
        `Array method '${method}' is not allowed`,
        "DISALLOWED_CALL"
      );
    }
    return callArrayMethod(target, method, args, budget, invoke);
  }

  if (typeof target === "string") {
    if (!STRING_METHODS.has(method)) {
      throw new PureParseError(
        `String method '${method}' is not allowed`,
        "DISALLOWED_CALL"
      );
    }
    return callStringMethod(target, method, args, budget);
  }

  if (typeof target === "number") {
    if (!NUMBER_METHODS.has(method)) {
      throw new PureParseError(
        `Number method '${method}' is not allowed`,
        "DISALLOWED_CALL"
      );
    }
    return callNumberMethod(target, method, args);
  }

  throw new PureParseError(
    `Method call '.${method}()' is not allowed on this value type`,
    "DISALLOWED_CALL"
  );
}

function callArrayMethod(
  target: unknown[],
  method: string,
  args: unknown[],
  budget: ExecutionBudget,
  invoke: ClosureInvoker
): unknown {
  switch (method) {
    case "at":
      return target.at(Number(args[0]));
    case "concat": {
      const out = [...target];
      for (const arg of args) {
        if (Array.isArray(arg)) {
          budget.assertArrayLength(out.length + arg.length);
          out.push(...arg);
        } else {
          budget.assertArrayLength(out.length + 1);
          out.push(arg);
        }
      }
      return out;
    }
    case "every": {
      const fn = requireClosure(args[0], "every");
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        if (!invoke(fn, [target[i], i, target])) {
          return false;
        }
      }
      return true;
    }
    case "some": {
      const fn = requireClosure(args[0], "some");
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        if (invoke(fn, [target[i], i, target])) {
          return true;
        }
      }
      return false;
    }
    case "filter": {
      const fn = requireClosure(args[0], "filter");
      const out: unknown[] = [];
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        if (invoke(fn, [target[i], i, target])) {
          out.push(target[i]);
        }
      }
      return out;
    }
    case "find": {
      const fn = requireClosure(args[0], "find");
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        if (invoke(fn, [target[i], i, target])) {
          return target[i];
        }
      }
      return undefined;
    }
    case "findIndex": {
      const fn = requireClosure(args[0], "findIndex");
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        if (invoke(fn, [target[i], i, target])) {
          return i;
        }
      }
      return -1;
    }
    case "findLast": {
      const fn = requireClosure(args[0], "findLast");
      for (let i = target.length - 1; i >= 0; i -= 1) {
        budget.consumeStep();
        if (invoke(fn, [target[i], i, target])) {
          return target[i];
        }
      }
      return undefined;
    }
    case "findLastIndex": {
      const fn = requireClosure(args[0], "findLastIndex");
      for (let i = target.length - 1; i >= 0; i -= 1) {
        budget.consumeStep();
        if (invoke(fn, [target[i], i, target])) {
          return i;
        }
      }
      return -1;
    }
    case "flat": {
      const depth = args[0] === undefined ? 1 : Math.min(Math.max(0, Math.floor(Number(args[0]))), 16);
      return flatArray(target, depth, budget);
    }
    case "flatMap": {
      const fn = requireClosure(args[0], "flatMap");
      const out: unknown[] = [];
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        const mapped = invoke(fn, [target[i], i, target]);
        if (Array.isArray(mapped)) {
          budget.assertArrayLength(out.length + mapped.length);
          out.push(...mapped);
        } else {
          budget.assertArrayLength(out.length + 1);
          out.push(mapped);
        }
      }
      return out;
    }
    case "includes":
      return target.includes(args[0], args[1] === undefined ? undefined : Number(args[1]));
    case "indexOf":
      return target.indexOf(args[0], args[1] === undefined ? undefined : Number(args[1]));
    case "lastIndexOf":
      return args.length < 2
        ? target.lastIndexOf(args[0])
        : target.lastIndexOf(args[0], Number(args[1]));
    case "join": {
      const sep = args[0] === undefined ? "," : toSafeString(args[0], budget);
      return safeJoin(target, sep, budget);
    }
    case "map": {
      const fn = requireClosure(args[0], "map");
      const out: unknown[] = new Array(target.length);
      for (let i = 0; i < target.length; i += 1) {
        budget.consumeStep();
        out[i] = invoke(fn, [target[i], i, target]);
      }
      return out;
    }
    case "reduce": {
      const fn = requireClosure(args[0], "reduce");
      let acc: unknown;
      let start = 0;
      if (args.length >= 2) {
        acc = args[1];
      } else {
        if (target.length === 0) {
          throw new PureParseError("Reduce of empty array with no initial value", "INVALID_INPUT");
        }
        acc = target[0];
        start = 1;
      }
      for (let i = start; i < target.length; i += 1) {
        budget.consumeStep();
        acc = invoke(fn, [acc, target[i], i, target]);
      }
      return acc;
    }
    case "reduceRight": {
      const fn = requireClosure(args[0], "reduceRight");
      let acc: unknown;
      let start = target.length - 1;
      if (args.length >= 2) {
        acc = args[1];
      } else {
        if (target.length === 0) {
          throw new PureParseError("ReduceRight of empty array with no initial value", "INVALID_INPUT");
        }
        acc = target[target.length - 1];
        start = target.length - 2;
      }
      for (let i = start; i >= 0; i -= 1) {
        budget.consumeStep();
        acc = invoke(fn, [acc, target[i], i, target]);
      }
      return acc;
    }
    case "slice": {
      const start = args[0] === undefined ? undefined : Number(args[0]);
      const end = args[1] === undefined ? undefined : Number(args[1]);
      return target.slice(start, end);
    }
    case "toReversed":
      return [...target].reverse();
    case "toSorted": {
      const copy = [...target];
      if (args[0] === undefined) {
        return copy.sort((a, b) => {
          budget.consumeStep();
          const sa = toSafeString(a, budget);
          const sb = toSafeString(b, budget);
          return sa < sb ? -1 : sa > sb ? 1 : 0;
        });
      }
      const comparator = requireClosure(args[0], "toSorted");
      return copy.sort((a, b) => {
        budget.consumeStep();
        return Number(invoke(comparator, [a, b]));
      });
    }
    case "toSpliced": {
      const start = Number(args[0]);
      const deleteCount = args[1] === undefined ? target.length : Math.max(0, Math.floor(Number(args[1])));
      const insertItems = args.slice(2);
      const copy = [...target];
      copy.splice(start, deleteCount, ...insertItems);
      budget.assertArrayLength(copy.length);
      return copy;
    }
    default:
      throw new PureParseError(
        `Array method '${method}' is not allowed`,
        "DISALLOWED_CALL"
      );
  }
}

function callStringMethod(
  target: string,
  method: string,
  args: unknown[],
  budget: ExecutionBudget
): unknown {
  switch (method) {
    case "at":
      return target.at(Number(args[0]));
    case "charAt":
      return target.charAt(Number(args[0]));
    case "charCodeAt":
      return target.charCodeAt(Number(args[0]));
    case "concat": {
      let out = target;
      for (const arg of args) {
        const piece = toSafeString(arg, budget);
        budget.assertStringLength(out.length + piece.length);
        out += piece;
      }
      return out;
    }
    case "endsWith":
      return target.endsWith(
        assertPlainString(args[0], "endsWith"),
        args[1] === undefined ? undefined : Number(args[1])
      );
    case "includes":
      return target.includes(
        assertPlainString(args[0], "includes"),
        args[1] === undefined ? undefined : Number(args[1])
      );
    case "indexOf":
      return target.indexOf(
        assertPlainString(args[0], "indexOf"),
        args[1] === undefined ? undefined : Number(args[1])
      );
    case "lastIndexOf":
      return args.length < 2
        ? target.lastIndexOf(assertPlainString(args[0], "lastIndexOf"))
        : target.lastIndexOf(assertPlainString(args[0], "lastIndexOf"), Number(args[1]));
    case "padEnd": {
      const len = Math.floor(Number(args[0]));
      if (len > budget.limits.maxStringLength) {
        budget.assertStringLength(len);
      }
      const fill = args[1] === undefined ? undefined : toSafeString(args[1], budget);
      return target.padEnd(len, fill);
    }
    case "padStart": {
      const len = Math.floor(Number(args[0]));
      if (len > budget.limits.maxStringLength) {
        budget.assertStringLength(len);
      }
      const fill = args[1] === undefined ? undefined : toSafeString(args[1], budget);
      return target.padStart(len, fill);
    }
    case "repeat": {
      const count = Math.floor(Number(args[0]));
      if (!Number.isFinite(count) || count < 0) {
        throw new PureParseError("Invalid repeat count", "INVALID_INPUT");
      }
      budget.assertStringLength(target.length * count);
      return target.repeat(count);
    }
    case "replace": {
      const needle = assertPlainString(args[0], "replace");
      const replacement = assertPlainString(args[1], "replace");
      budget.assertStringLength(target.length + replacement.length);
      return target.replace(needle, () => replacement);
    }
    case "replaceAll": {
      const needle = assertPlainString(args[0], "replaceAll");
      const replacement = assertPlainString(args[1], "replaceAll");
      if (needle.length === 0) {
        const projected = target.length + (target.length + 1) * replacement.length;
        budget.assertStringLength(projected);
      } else {
        const parts = target.split(needle);
        const projected =
          target.length - (parts.length - 1) * needle.length + (parts.length - 1) * replacement.length;
        budget.assertStringLength(projected);
      }
      return target.replaceAll(needle, () => replacement);
    }
    case "slice":
      return target.slice(
        args[0] === undefined ? undefined : Number(args[0]),
        args[1] === undefined ? undefined : Number(args[1])
      );
    case "split": {
      const separator = args[0] === undefined ? undefined : assertPlainString(args[0], "split");
      const limit = args[1] === undefined ? undefined : Number(args[1]);
      const result = separator === undefined ? [target] : target.split(separator, limit);
      budget.assertArrayLength(result.length);
      return result;
    }
    case "startsWith":
      return target.startsWith(
        assertPlainString(args[0], "startsWith"),
        args[1] === undefined ? undefined : Number(args[1])
      );
    case "substring":
      return target.substring(
        Number(args[0]),
        args[1] === undefined ? undefined : Number(args[1])
      );
    case "toLowerCase":
      return target.toLowerCase();
    case "toUpperCase":
      return target.toUpperCase();
    case "trim":
      return target.trim();
    case "trimEnd":
      return target.trimEnd();
    case "trimStart":
      return target.trimStart();
    default:
      throw new PureParseError(
        `String method '${method}' is not allowed`,
        "DISALLOWED_CALL"
      );
  }
}

function callNumberMethod(target: number, method: string, args: unknown[]): unknown {
  if (method === "toFixed") {
    const digits = args[0] === undefined ? 0 : Math.floor(Number(args[0]));
    if (!Number.isFinite(digits) || digits < 0 || digits > 100) {
      throw new PureParseError("toFixed digits must be between 0 and 100", "INVALID_INPUT");
    }
    return target.toFixed(digits);
  }
  if (method === "toPrecision") {
    if (args[0] === undefined) {
      return target.toPrecision();
    }
    const precision = Math.floor(Number(args[0]));
    if (!Number.isFinite(precision) || precision < 1 || precision > 100) {
      throw new PureParseError("toPrecision argument must be between 1 and 100", "INVALID_INPUT");
    }
    return target.toPrecision(precision);
  }
  throw new PureParseError(
    `Number method '${method}' is not allowed`,
    "DISALLOWED_CALL"
  );
}
