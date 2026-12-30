export type PureParseErrorCode =
  | "INVALID_INPUT"
  | "INPUT_TOO_LARGE"
  | "SYNTAX_ERROR"
  | "DISALLOWED_SYNTAX"
  | "DISALLOWED_IDENTIFIER"
  | "DISALLOWED_PROPERTY"
  | "DISALLOWED_CALL"
  | "DISALLOWED_GLOBAL"
  | "RESOURCE_LIMIT"
  | "VALIDATION_ERROR"
  | "UNSAFE_CONFIG"
  | "UNSAFE_HTML"
  | "UNSAFE_CSS";

export interface SourceLocation {
  line: number;
  column: number;
}

export class PureParseError extends Error {
  readonly code: PureParseErrorCode;
  readonly loc?: SourceLocation;

  constructor(
    message: string,
    code: PureParseErrorCode = "DISALLOWED_SYNTAX",
    loc?: SourceLocation,
  ) {
    super(message);
    this.name = "PureParseError";
    this.code = code;
    this.loc = loc;
  }
}

export type PureParseResult<T> = { ok: true; value: T } | { ok: false; error: PureParseError };

export function runSafe<T>(fn: () => T): PureParseResult<T> {
  try {
    return { ok: true, value: fn() };
  } catch (err) {
    if (err instanceof PureParseError) {
      return { ok: false, error: err };
    }
    throw err;
  }
}
