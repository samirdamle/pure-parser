import { PureParseError, type SourceLocation } from "../errors";

export interface PureFnLimits {
  /** Maximum input source length in UTF-16 code units (default: 10_000) */
  maxCodeLength: number;
  /** Maximum AST nesting depth (default: 64) */
  maxAstDepth: number;
  /** Maximum validated AST nodes (default: 1_000) */
  maxNodes: number;
  /** Maximum AST evaluation steps per invocation (default: 10_000) */
  maxSteps: number;
  /** Maximum wall-clock execution time in milliseconds per invocation (default: 50) */
  maxTimeoutMs: number;
  /** Maximum nested callback invocation depth (default: 16) */
  maxCallDepth: number;
  /** Maximum array length created or processed (default: 10_000) */
  maxArrayLength: number;
  /** Maximum string length created or processed (default: 50_000) */
  maxStringLength: number;
  /** Maximum own enumerable keys on an object (default: 1_000) */
  maxObjectKeys: number;
}

export const DEFAULT_PURE_FN_LIMITS: Readonly<PureFnLimits> = {
  maxCodeLength: 10_000,
  maxAstDepth: 64,
  maxNodes: 1_000,
  maxSteps: 10_000,
  maxTimeoutMs: 50,
  maxCallDepth: 16,
  maxArrayLength: 10_000,
  maxStringLength: 50_000,
  maxObjectKeys: 1_000,
};

export const BLOCKED_PROPS: ReadonlySet<string> = new Set([
  "__proto__",
  "prototype",
  "constructor",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

export function resolveLimits(partial?: Partial<PureFnLimits>): PureFnLimits {
  const limits: PureFnLimits = {
    maxCodeLength: partial?.maxCodeLength ?? DEFAULT_PURE_FN_LIMITS.maxCodeLength,
    maxAstDepth: partial?.maxAstDepth ?? DEFAULT_PURE_FN_LIMITS.maxAstDepth,
    maxNodes: partial?.maxNodes ?? DEFAULT_PURE_FN_LIMITS.maxNodes,
    maxSteps: partial?.maxSteps ?? DEFAULT_PURE_FN_LIMITS.maxSteps,
    maxTimeoutMs: partial?.maxTimeoutMs ?? DEFAULT_PURE_FN_LIMITS.maxTimeoutMs,
    maxCallDepth: partial?.maxCallDepth ?? DEFAULT_PURE_FN_LIMITS.maxCallDepth,
    maxArrayLength: partial?.maxArrayLength ?? DEFAULT_PURE_FN_LIMITS.maxArrayLength,
    maxStringLength: partial?.maxStringLength ?? DEFAULT_PURE_FN_LIMITS.maxStringLength,
    maxObjectKeys: partial?.maxObjectKeys ?? DEFAULT_PURE_FN_LIMITS.maxObjectKeys,
  };

  for (const [name, value] of Object.entries(limits)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      throw new PureParseError(`Limit '${name}' must be a positive integer`, "UNSAFE_CONFIG");
    }
  }

  return limits;
}

export function assertSafeKey(key: string, loc?: SourceLocation): void {
  if (BLOCKED_PROPS.has(key)) {
    throw new PureParseError(`Access to property '${key}' is blocked`, "DISALLOWED_PROPERTY", loc);
  }
}

export function defineSafeProp(target: Record<string, unknown>, key: string, value: unknown): void {
  assertSafeKey(key);
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export class ExecutionBudget {
  private steps = 0;
  private callDepth = 0;
  private readonly startedAt = Date.now();

  constructor(readonly limits: PureFnLimits) {}

  assertTimeout(): void {
    if (Date.now() - this.startedAt > this.limits.maxTimeoutMs) {
      throw new PureParseError(
        `Execution exceeded timeout limit (${this.limits.maxTimeoutMs}ms)`,
        "RESOURCE_LIMIT",
      );
    }
  }

  consumeStep(): void {
    this.steps += 1;
    if (this.steps > this.limits.maxSteps) {
      throw new PureParseError(
        `Execution exceeded step budget (${this.limits.maxSteps})`,
        "RESOURCE_LIMIT",
      );
    }
    this.assertTimeout();
  }

  enterCall(): void {
    this.callDepth += 1;
    if (this.callDepth > this.limits.maxCallDepth) {
      throw new PureParseError(
        `Execution exceeded call depth limit (${this.limits.maxCallDepth})`,
        "RESOURCE_LIMIT",
      );
    }
  }

  exitCall(): void {
    this.callDepth -= 1;
  }

  assertArrayLength(length: number): void {
    if (length > this.limits.maxArrayLength) {
      throw new PureParseError(
        `Array length ${length} exceeds limit (${this.limits.maxArrayLength})`,
        "RESOURCE_LIMIT",
      );
    }
  }

  assertStringLength(length: number): void {
    if (length > this.limits.maxStringLength) {
      throw new PureParseError(
        `String length ${length} exceeds limit (${this.limits.maxStringLength})`,
        "RESOURCE_LIMIT",
      );
    }
  }

  assertObjectKeys(count: number): void {
    if (count > this.limits.maxObjectKeys) {
      throw new PureParseError(
        `Object key count ${count} exceeds limit (${this.limits.maxObjectKeys})`,
        "RESOURCE_LIMIT",
      );
    }
  }
}

export function clonePureData(
  value: unknown,
  limits: PureFnLimits,
  seen: WeakSet<object> = new WeakSet(),
  depth = 0,
): unknown {
  if (depth > limits.maxAstDepth) {
    throw new PureParseError(
      `Data nesting depth exceeds limit (${limits.maxAstDepth})`,
      "RESOURCE_LIMIT",
    );
  }

  if (
    value === null ||
    value === undefined ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return value;
  }

  if (typeof value === "string") {
    if (value.length > limits.maxStringLength) {
      throw new PureParseError(
        `String length ${value.length} exceeds limit (${limits.maxStringLength})`,
        "RESOURCE_LIMIT",
      );
    }
    return value;
  }

  if (typeof value !== "object") {
    throw new PureParseError(
      `Unsupported value type '${typeof value}'. Only plain data values are allowed`,
      "INVALID_INPUT",
    );
  }

  if (seen.has(value)) {
    throw new PureParseError(
      "Circular references are not allowed in pure function inputs or outputs",
      "INVALID_INPUT",
    );
  }

  if (Array.isArray(value)) {
    if (value.length > limits.maxArrayLength) {
      throw new PureParseError(
        `Array length ${value.length} exceeds limit (${limits.maxArrayLength})`,
        "RESOURCE_LIMIT",
      );
    }
    seen.add(value);
    const out: unknown[] = new Array(value.length);
    for (let i = 0; i < value.length; i += 1) {
      out[i] = clonePureData(value[i], limits, seen, depth + 1);
    }
    seen.delete(value);
    return out;
  }

  if (!isPlainObject(value)) {
    throw new PureParseError(
      "Only plain objects and arrays are allowed as pure function data",
      "INVALID_INPUT",
    );
  }

  const keys = Object.keys(value);
  if (keys.length > limits.maxObjectKeys) {
    throw new PureParseError(
      `Object key count ${keys.length} exceeds limit (${limits.maxObjectKeys})`,
      "RESOURCE_LIMIT",
    );
  }

  seen.add(value);
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    assertSafeKey(key);
    defineSafeProp(out, key, clonePureData(value[key], limits, seen, depth + 1));
  }
  seen.delete(value);
  return out;
}
