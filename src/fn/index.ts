import { type Node, type Program, parse } from "acorn";
import {
  PureParseError,
  type PureParseErrorCode,
  type PureParseResult,
  runSafe,
  type SourceLocation,
} from "../errors";
import { isPureClosure, type Scope, STATIC_NAMESPACES } from "./builtins";
import { buildCacheKey, createPureFnCache, type LruAstCache } from "./cache";
import { createClosure, invokeClosure } from "./eval";
import { clonePureData, ExecutionBudget, type PureFnLimits, resolveLimits } from "./limits";
import { createFnStats, validateArrowFunction } from "./validate";

export interface PureFnOptions<Args extends unknown[] = unknown[], Result = unknown> {
  /** Override resource limits (DoS budgets) */
  limits?: Partial<PureFnLimits>;
  /** Allow non-deterministic Math.random() calls (default: false) */
  allowRandom?: boolean;
  /** Restrict accessible static namespaces to a subset of built-in namespaces */
  allowedNamespaces?: readonly string[];
  /** Allow NaN, Infinity, or -Infinity numbers in the returned value (default: false) */
  allowNonFinite?: boolean;
  /** Optional bounded LRU cache for parsed & validated ASTs */
  cache?: LruAstCache;
  /** Optional runtime validator for cloned arguments */
  validateArgs?: (args: unknown[]) => Args;
  /** Optional runtime validator for the computed result */
  validateResult?: (result: unknown) => Result;
}

export interface PureFnReport {
  params: string[];
  usedNamespaces: string[];
  usedMethods: string[];
  usesRandom: boolean;
  astDepth: number;
  nodeCount: number;
}

export interface CompiledPureFn<T extends (...args: never[]) => unknown> {
  readonly fn: T;
  readonly report: PureFnReport;
}

export type { LruAstCache, PureFnCacheOptions } from "./cache";
export type { PureFnLimits } from "./limits";
export { createPureFnCache, DEFAULT_PURE_FN_LIMITS };

import { DEFAULT_PURE_FN_LIMITS } from "./limits";

function resolveAllowedNamespaces(
  namespaces: readonly string[] | undefined,
): ReadonlySet<string> | undefined {
  if (namespaces === undefined) {
    return undefined;
  }
  const set = new Set<string>();
  for (const ns of namespaces) {
    if (typeof ns !== "string" || !STATIC_NAMESPACES.has(ns)) {
      throw new PureParseError(
        `Unknown namespace '${String(ns)}' in allowedNamespaces`,
        "UNSAFE_CONFIG",
      );
    }
    set.add(ns);
  }
  return set;
}

function assertFiniteNumbers(value: unknown): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new PureParseError(
        `Non-finite numeric result '${value}' is blocked. Set allowNonFinite: true to opt in`,
        "VALIDATION_ERROR",
      );
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertFiniteNumbers(item);
    }
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const propValue of Object.values(value)) {
      assertFiniteNumbers(propValue);
    }
  }
}

function parseAndValidate(
  code: string,
  options: {
    limits?: Partial<PureFnLimits>;
    allowRandom?: boolean;
    allowedNamespaces?: readonly string[];
    cache?: LruAstCache;
  },
  collectStats: boolean,
) {
  if (typeof code !== "string") {
    throw new PureParseError("Input code must be a string", "INVALID_INPUT");
  }

  const limits = resolveLimits(options.limits);
  const allowRandom = Boolean(options.allowRandom);
  const allowedNamespaces = resolveAllowedNamespaces(options.allowedNamespaces);

  if (code.length > limits.maxCodeLength) {
    throw new PureParseError(
      `Input code length ${code.length} exceeds limit (${limits.maxCodeLength})`,
      "INPUT_TOO_LARGE",
    );
  }

  const trimmed = code.trim();
  if (!trimmed) {
    throw new PureParseError("Input code cannot be empty", "SYNTAX_ERROR");
  }

  const cacheKey = options.cache
    ? buildCacheKey(trimmed, limits, allowRandom, collectStats, allowedNamespaces)
    : undefined;
  if (cacheKey && options.cache) {
    const cached = options.cache.get(cacheKey);
    if (cached) {
      return { arrowNode: cached.arrowNode, limits, allowRandom, stats: cached.stats };
    }
  }

  let program: Program;
  try {
    program = parse(trimmed, {
      ecmaVersion: 2022,
      sourceType: "script",
      locations: true,
    });
  } catch (err) {
    const parseErr = err as Error & { loc?: { line: number; column: number } };
    throw new PureParseError(`Syntax error: ${parseErr.message}`, "SYNTAX_ERROR", parseErr.loc);
  }

  if (program.body.length !== 1) {
    throw new PureParseError(
      "Input must contain exactly one arrow function expression",
      "SYNTAX_ERROR",
    );
  }

  const firstStmt = program.body[0] as Node & { expression?: Node };
  if (firstStmt.type !== "ExpressionStatement" || !firstStmt.expression) {
    throw new PureParseError(
      "Only synchronous arrow function expressions are allowed",
      "DISALLOWED_SYNTAX",
    );
  }

  const arrowNode = firstStmt.expression as Node & Record<string, unknown>;
  const rootScopes: Set<string>[] = [new Set<string>()];
  const stats = collectStats ? createFnStats() : undefined;
  validateArrowFunction(
    arrowNode,
    rootScopes,
    { limits, allowRandom, allowedNamespaces, stats, nodeCounter: { count: 0 } },
    0,
  );

  if (cacheKey && options.cache) {
    options.cache.set(cacheKey, { arrowNode, stats });
  }

  return { arrowNode, limits, allowRandom, stats };
}

function toFnReport(stats: ReturnType<typeof createFnStats>): PureFnReport {
  return {
    params: [...stats.params],
    usedNamespaces: Array.from(stats.usedNamespaces).sort(),
    usedMethods: Array.from(stats.usedMethods).sort(),
    usesRandom: stats.usesRandom,
    astDepth: stats.maxDepth,
    nodeCount: stats.nodeCount,
  };
}

function buildExecutable<T extends (...args: never[]) => unknown>(
  arrowNode: Node & Record<string, unknown>,
  limits: PureFnLimits,
  allowRandom: boolean,
  options: PureFnOptions<Parameters<T>, ReturnType<T>>,
): T {
  const rootEnv: Scope = { parent: null, bindings: new Map() };
  const closure = createClosure(arrowNode, rootEnv);

  const compiled = (...rawArgs: unknown[]): unknown => {
    const clonedArgs = rawArgs.map((arg) => clonePureData(arg, limits));
    const finalArgs = options.validateArgs
      ? (() => {
          try {
            return options.validateArgs(clonedArgs);
          } catch (err) {
            throw new PureParseError(
              `Argument validation failed: ${(err as Error).message}`,
              "VALIDATION_ERROR",
            );
          }
        })()
      : clonedArgs;

    const budget = new ExecutionBudget(limits);
    const result = invokeClosure(closure, finalArgs, { budget, allowRandom });
    budget.assertTimeout();

    if (isPureClosure(result)) {
      throw new PureParseError("Pure functions cannot return closures", "DISALLOWED_SYNTAX");
    }

    const isolatedResult = clonePureData(result, limits);
    if (!options.allowNonFinite) {
      assertFiniteNumbers(isolatedResult);
    }
    if (!options.validateResult) {
      return isolatedResult;
    }

    try {
      return options.validateResult(isolatedResult);
    } catch (err) {
      throw new PureParseError(
        `Result validation failed: ${(err as Error).message}`,
        "VALIDATION_ERROR",
      );
    }
  };

  return compiled as unknown as T;
}

export function pureInspectFn(
  code: string,
  options: Pick<PureFnOptions, "limits" | "allowRandom" | "allowedNamespaces" | "cache"> = {},
): PureFnReport {
  const { stats } = parseAndValidate(code, options, true);
  return toFnReport(stats!);
}

export function pureCompileFn<T extends (...args: never[]) => unknown>(
  code: string,
  options: PureFnOptions<Parameters<T>, ReturnType<T>> = {},
): CompiledPureFn<T> {
  const { arrowNode, limits, allowRandom, stats } = parseAndValidate(code, options, true);
  return {
    fn: buildExecutable<T>(arrowNode, limits, allowRandom, options),
    report: toFnReport(stats!),
  };
}

export function pureParseFn<T extends (...args: never[]) => unknown>(
  code: string,
  options: PureFnOptions<Parameters<T>, ReturnType<T>> = {},
): T {
  const { arrowNode, limits, allowRandom } = parseAndValidate(code, options, false);
  return buildExecutable<T>(arrowNode, limits, allowRandom, options);
}

export function safePureCompileFn<T extends (...args: never[]) => unknown>(
  code: string,
  options: PureFnOptions<Parameters<T>, ReturnType<T>> = {},
): PureParseResult<CompiledPureFn<T>> {
  return runSafe(() => pureCompileFn<T>(code, options));
}

export type { PureParseErrorCode, PureParseResult, SourceLocation };
export { PureParseError };

export function safePureParseFn<T extends (...args: never[]) => unknown>(
  code: string,
  options: PureFnOptions<Parameters<T>, ReturnType<T>> = {},
): PureParseResult<T> {
  return runSafe(() => pureParseFn<T>(code, options));
}
