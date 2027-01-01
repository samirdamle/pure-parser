import type { Node } from "acorn";
import { PureParseError } from "../errors";
import type { PureFnLimits } from "./limits";
import type { MutableFnStats } from "./validate";

export interface CachedAstEntry {
  readonly arrowNode: Node & Record<string, unknown>;
  readonly stats?: MutableFnStats;
}

export interface PureFnCacheOptions {
  /** Maximum number of parsed AST entries retained in memory (default: 128) */
  maxEntries?: number;
}

const DEFAULT_CACHE_SIZE = 128;

export function buildCacheKey(
  code: string,
  limits: PureFnLimits,
  allowRandom: boolean,
  collectStats: boolean,
  allowedNamespaces?: ReadonlySet<string>,
): string {
  const nsKey = allowedNamespaces ? Array.from(allowedNamespaces).sort().join(",") : "*";
  return [
    allowRandom ? "1" : "0",
    collectStats ? "1" : "0",
    nsKey,
    limits.maxCodeLength,
    limits.maxAstDepth,
    limits.maxNodes,
    limits.maxSteps,
    limits.maxTimeoutMs,
    limits.maxCallDepth,
    limits.maxArrayLength,
    limits.maxStringLength,
    limits.maxObjectKeys,
    code,
  ].join("\0");
}

export class LruAstCache {
  private readonly entries = new Map<string, CachedAstEntry>();
  readonly maxEntries: number;

  constructor(maxEntries: number = DEFAULT_CACHE_SIZE) {
    if (typeof maxEntries !== "number" || !Number.isInteger(maxEntries) || maxEntries <= 0) {
      throw new PureParseError("Cache 'maxEntries' must be a positive integer", "UNSAFE_CONFIG");
    }
    this.maxEntries = maxEntries;
  }

  get(key: string): CachedAstEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      return undefined;
    }
    // Refresh recency order
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set(key: string, value: CachedAstEntry): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, value);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

export function createPureFnCache(options: PureFnCacheOptions = {}): LruAstCache {
  return new LruAstCache(options.maxEntries);
}
