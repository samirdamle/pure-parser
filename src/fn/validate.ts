import type { Node } from "acorn";
import { PureParseError, type SourceLocation } from "../errors";
import {
  ALL_ALLOWED_INSTANCE_METHODS,
  CALLABLE_GLOBALS,
  isAllowedStaticMethod,
  isAllowedStaticProperty,
  STATIC_NAMESPACES,
} from "./builtins";
import { assertSafeKey, type PureFnLimits } from "./limits";

type AnyNode = Node & Record<string, unknown>;

const ALLOWED_BINARY_OPS = new Set([
  "+",
  "-",
  "*",
  "/",
  "%",
  "**",
  "==",
  "!=",
  "===",
  "!==",
  "<",
  "<=",
  ">",
  ">=",
  "<<",
  ">>",
  ">>>",
  "&",
  "|",
  "^",
]);

const ALLOWED_LOGICAL_OPS = new Set(["&&", "||", "??"]);
const ALLOWED_UNARY_OPS = new Set(["!", "-", "+", "typeof", "void"]);

export interface MutableFnStats {
  params: string[];
  usedNamespaces: Set<string>;
  usedMethods: Set<string>;
  usesRandom: boolean;
  maxDepth: number;
  nodeCount: number;
}

export interface ValidateOptions {
  limits: PureFnLimits;
  allowRandom: boolean;
  allowedNamespaces?: ReadonlySet<string>;
  stats?: MutableFnStats;
  nodeCounter?: { count: number };
}

function assertNamespaceAllowed(ns: string, options: ValidateOptions, loc?: SourceLocation): void {
  if (options.allowedNamespaces && !options.allowedNamespaces.has(ns)) {
    throw new PureParseError(
      `Namespace '${ns}' is not allowed by allowedNamespaces`,
      "DISALLOWED_GLOBAL",
      loc,
    );
  }
}

export function createFnStats(): MutableFnStats {
  return {
    params: [],
    usedNamespaces: new Set<string>(),
    usedMethods: new Set<string>(),
    usesRandom: false,
    maxDepth: 0,
    nodeCount: 0,
  };
}

function getLoc(node: AnyNode): SourceLocation | undefined {
  const loc = node.loc as { start?: { line: number; column: number } } | undefined;
  return loc?.start ? { line: loc.start.line, column: loc.start.column } : undefined;
}

function asNode(value: unknown): AnyNode {
  return value as AnyNode;
}

function asNodeArray(value: unknown): AnyNode[] {
  return value as AnyNode[];
}

function recordNode(depth: number, options: ValidateOptions, loc?: SourceLocation): void {
  if (depth > options.limits.maxAstDepth) {
    throw new PureParseError(
      `AST depth exceeds limit (${options.limits.maxAstDepth})`,
      "RESOURCE_LIMIT",
      loc,
    );
  }
  if (options.nodeCounter) {
    options.nodeCounter.count += 1;
    if (options.nodeCounter.count > options.limits.maxNodes) {
      throw new PureParseError(
        `AST node count exceeds limit (${options.limits.maxNodes})`,
        "RESOURCE_LIMIT",
        loc,
      );
    }
  }
  if (options.stats) {
    options.stats.nodeCount += 1;
    if (depth > options.stats.maxDepth) {
      options.stats.maxDepth = depth;
    }
  }
}

function isBound(scopes: Set<string>[], name: string): boolean {
  for (let i = scopes.length - 1; i >= 0; i -= 1) {
    if (scopes[i]?.has(name)) {
      return true;
    }
  }
  return false;
}

function declareBinding(
  scopes: Set<string>[],
  name: string,
  loc?: SourceLocation,
  collectParam = false,
  options?: ValidateOptions,
): void {
  if (STATIC_NAMESPACES.has(name)) {
    throw new PureParseError(
      `Cannot shadow built-in namespace '${name}'`,
      "DISALLOWED_IDENTIFIER",
      loc,
    );
  }
  assertSafeKey(name, loc);
  const current = scopes[scopes.length - 1]!;
  if (current.has(name)) {
    throw new PureParseError(
      `Identifier '${name}' is already declared in this scope`,
      "SYNTAX_ERROR",
      loc,
    );
  }
  current.add(name);
  if (collectParam && options?.stats) {
    options.stats.params.push(name);
  }
}

function validatePattern(
  pattern: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number,
  collectParam = false,
): void {
  const loc = getLoc(pattern);
  recordNode(depth, options, loc);

  switch (pattern.type) {
    case "Identifier":
      declareBinding(scopes, String(pattern.name), loc, collectParam, options);
      return;
    case "AssignmentPattern":
      validateExpression(asNode(pattern.right), scopes, options, depth + 1);
      validatePattern(asNode(pattern.left), scopes, options, depth + 1, collectParam);
      return;
    case "RestElement":
      validatePattern(asNode(pattern.argument), scopes, options, depth + 1, collectParam);
      return;
    case "ObjectPattern": {
      const properties = asNodeArray(pattern.properties);
      if (properties.length > options.limits.maxObjectKeys) {
        throw new PureParseError(
          `Destructured object exceeds key limit (${options.limits.maxObjectKeys})`,
          "RESOURCE_LIMIT",
          loc,
        );
      }
      for (let i = 0; i < properties.length; i += 1) {
        const prop = properties[i]!;
        if (prop.type === "RestElement") {
          if (i !== properties.length - 1) {
            throw new PureParseError(
              "Rest element must be the last property in object destructuring",
              "SYNTAX_ERROR",
              getLoc(prop),
            );
          }
          validatePattern(asNode(prop.argument), scopes, options, depth + 1, collectParam);
          continue;
        }
        if (prop.type !== "Property") {
          throw new PureParseError(
            `Disallowed object pattern syntax: ${prop.type}`,
            "DISALLOWED_SYNTAX",
            getLoc(prop),
          );
        }
        if (prop.computed) {
          throw new PureParseError(
            "Computed destructuring keys are blocked",
            "DISALLOWED_PROPERTY",
            getLoc(prop),
          );
        }
        const keyNode = asNode(prop.key);
        const keyName = extractStaticKey(keyNode);
        assertSafeKey(keyName, getLoc(keyNode));
        validatePattern(asNode(prop.value), scopes, options, depth + 1, collectParam);
      }
      return;
    }
    case "ArrayPattern": {
      const elements = asNodeArray(pattern.elements);
      if (elements.length > options.limits.maxArrayLength) {
        throw new PureParseError(
          `Destructured array exceeds length limit (${options.limits.maxArrayLength})`,
          "RESOURCE_LIMIT",
          loc,
        );
      }
      for (let i = 0; i < elements.length; i += 1) {
        const element = elements[i];
        if (element === null || element === undefined) {
          continue;
        }
        if (element.type === "RestElement" && i !== elements.length - 1) {
          throw new PureParseError(
            "Rest element must be the last item in array destructuring",
            "SYNTAX_ERROR",
            getLoc(element),
          );
        }
        validatePattern(element, scopes, options, depth + 1, collectParam);
      }
      return;
    }
    default:
      throw new PureParseError(
        `Disallowed pattern syntax: ${pattern.type}`,
        "DISALLOWED_SYNTAX",
        loc,
      );
  }
}

export function extractStaticKey(keyNode: AnyNode): string {
  if (keyNode.type === "Identifier") {
    return String(keyNode.name);
  }
  if (keyNode.type === "Literal") {
    if (typeof keyNode.value === "string" || typeof keyNode.value === "number") {
      return String(keyNode.value);
    }
  }
  throw new PureParseError(
    "Only string, number, or identifier property keys are allowed",
    "DISALLOWED_PROPERTY",
    getLoc(keyNode),
  );
}

function validateBlock(
  block: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number,
): void {
  const loc = getLoc(block);
  recordNode(depth, options, loc);

  scopes.push(new Set<string>());
  for (const stmt of asNodeArray(block.body)) {
    validateStatement(stmt, scopes, options, depth + 1);
  }
  scopes.pop();
}

function validateStatement(
  stmt: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number,
): void {
  const loc = getLoc(stmt);
  recordNode(depth, options, loc);

  switch (stmt.type) {
    case "VariableDeclaration": {
      if (stmt.kind !== "const") {
        throw new PureParseError(
          `Only 'const' declarations are allowed (got '${String(stmt.kind)}')`,
          "DISALLOWED_SYNTAX",
          loc,
        );
      }
      for (const decl of asNodeArray(stmt.declarations)) {
        if (!decl.init) {
          throw new PureParseError(
            "Variable declarations must have an initializer",
            "SYNTAX_ERROR",
            getLoc(decl),
          );
        }
        validateExpression(asNode(decl.init), scopes, options, depth + 1);
        validatePattern(asNode(decl.id), scopes, options, depth + 1);
      }
      return;
    }
    case "ReturnStatement": {
      if (stmt.argument) {
        validateExpression(asNode(stmt.argument), scopes, options, depth + 1);
      }
      return;
    }
    case "BlockStatement":
      validateBlock(stmt, scopes, options, depth + 1);
      return;
    default:
      throw new PureParseError(
        `Disallowed statement syntax: ${stmt.type}`,
        "DISALLOWED_SYNTAX",
        loc,
      );
  }
}

export function validateArrowFunction(
  node: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number,
): void {
  const loc = getLoc(node);
  recordNode(depth, options, loc);

  if (node.type !== "ArrowFunctionExpression" || node.async || node.generator) {
    throw new PureParseError(
      "Only synchronous arrow functions are allowed",
      "DISALLOWED_SYNTAX",
      loc,
    );
  }

  const isTopLevel = depth === 0;
  const params = asNodeArray(node.params);
  scopes.push(new Set<string>());
  for (let i = 0; i < params.length; i += 1) {
    const param = params[i]!;
    if (param.type === "RestElement" && i !== params.length - 1) {
      throw new PureParseError(
        "Rest parameter must be the last parameter",
        "SYNTAX_ERROR",
        getLoc(param),
      );
    }
    validatePattern(param, scopes, options, depth + 1, isTopLevel);
  }

  const body = asNode(node.body);
  if (body.type === "BlockStatement") {
    validateBlock(body, scopes, options, depth + 1);
  } else {
    validateExpression(body, scopes, options, depth + 1);
  }
  scopes.pop();
}

function validateCall(
  node: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number,
): void {
  const loc = getLoc(node);
  const callee = asNode(node.callee);

  if (callee.type === "Identifier") {
    const name = String(callee.name);
    if (!CALLABLE_GLOBALS.has(name)) {
      throw new PureParseError(`Calling '${name}' directly is not allowed`, "DISALLOWED_CALL", loc);
    }
    assertNamespaceAllowed(name, options, loc);
    options.stats?.usedNamespaces.add(name);
    options.stats?.usedMethods.add(name);
  } else if (callee.type === "MemberExpression") {
    if (callee.computed) {
      throw new PureParseError(
        "Computed method calls are blocked",
        "DISALLOWED_CALL",
        getLoc(callee),
      );
    }
    const prop = asNode(callee.property);
    if (prop.type !== "Identifier") {
      throw new PureParseError("Invalid method call target", "DISALLOWED_CALL", getLoc(prop));
    }
    const methodName = String(prop.name);
    assertSafeKey(methodName, getLoc(prop));

    const obj = asNode(callee.object);
    if (obj.type === "Identifier" && STATIC_NAMESPACES.has(String(obj.name))) {
      const ns = String(obj.name);
      assertNamespaceAllowed(ns, options, loc);
      if (!isAllowedStaticMethod(ns, methodName, options.allowRandom)) {
        throw new PureParseError(
          `Call to '${ns}.${methodName}' is blocked`,
          "DISALLOWED_CALL",
          loc,
        );
      }
      options.stats?.usedNamespaces.add(ns);
      options.stats?.usedMethods.add(`${ns}.${methodName}`);
      if (ns === "Math" && methodName === "random" && options.stats) {
        options.stats.usesRandom = true;
      }
    } else {
      if (!ALL_ALLOWED_INSTANCE_METHODS.has(methodName)) {
        throw new PureParseError(
          `Method '.${methodName}()' is not allowed`,
          "DISALLOWED_CALL",
          loc,
        );
      }
      options.stats?.usedMethods.add(`.${methodName}`);
      validateExpression(obj, scopes, options, depth + 1);
    }
  } else {
    throw new PureParseError(
      "Only allowlisted static and instance method calls are allowed",
      "DISALLOWED_CALL",
      loc,
    );
  }

  for (const arg of asNodeArray(node.arguments)) {
    if (arg.type === "SpreadElement") {
      validateExpression(asNode(arg.argument), scopes, options, depth + 1);
    } else {
      validateExpression(arg, scopes, options, depth + 1);
    }
  }
}

function validateExpression(
  node: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number,
): void {
  const loc = getLoc(node);
  recordNode(depth, options, loc);

  switch (node.type) {
    case "Literal": {
      if ("regex" in node && node.regex) {
        throw new PureParseError(
          "Regular expression literals are blocked to prevent ReDoS",
          "DISALLOWED_SYNTAX",
          loc,
        );
      }
      if ("bigint" in node && node.bigint) {
        throw new PureParseError("BigInt literals are not supported", "DISALLOWED_SYNTAX", loc);
      }
      return;
    }
    case "Identifier": {
      const name = String(node.name);
      if (name === "undefined") {
        return;
      }
      if (STATIC_NAMESPACES.has(name)) {
        throw new PureParseError(
          `Namespace '${name}' can only be used in static calls or constant access`,
          "DISALLOWED_GLOBAL",
          loc,
        );
      }
      assertSafeKey(name, loc);
      if (!isBound(scopes, name)) {
        throw new PureParseError(
          `Reference to unbound identifier '${name}' is blocked`,
          "DISALLOWED_IDENTIFIER",
          loc,
        );
      }
      return;
    }
    case "ArrowFunctionExpression":
      validateArrowFunction(node, scopes, options, depth + 1);
      return;
    case "BinaryExpression": {
      const op = String(node.operator);
      if (!ALLOWED_BINARY_OPS.has(op)) {
        throw new PureParseError(`Operator '${op}' is not allowed`, "DISALLOWED_SYNTAX", loc);
      }
      validateExpression(asNode(node.left), scopes, options, depth + 1);
      validateExpression(asNode(node.right), scopes, options, depth + 1);
      return;
    }
    case "LogicalExpression": {
      const op = String(node.operator);
      if (!ALLOWED_LOGICAL_OPS.has(op)) {
        throw new PureParseError(
          `Logical operator '${op}' is not allowed`,
          "DISALLOWED_SYNTAX",
          loc,
        );
      }
      validateExpression(asNode(node.left), scopes, options, depth + 1);
      validateExpression(asNode(node.right), scopes, options, depth + 1);
      return;
    }
    case "UnaryExpression": {
      const op = String(node.operator);
      if (!ALLOWED_UNARY_OPS.has(op)) {
        throw new PureParseError(`Unary operator '${op}' is not allowed`, "DISALLOWED_SYNTAX", loc);
      }
      validateExpression(asNode(node.argument), scopes, options, depth + 1);
      return;
    }
    case "ConditionalExpression":
      validateExpression(asNode(node.test), scopes, options, depth + 1);
      validateExpression(asNode(node.consequent), scopes, options, depth + 1);
      validateExpression(asNode(node.alternate), scopes, options, depth + 1);
      return;
    case "ChainExpression":
      validateExpression(asNode(node.expression), scopes, options, depth + 1);
      return;
    case "MemberExpression": {
      const obj = asNode(node.object);
      const prop = asNode(node.property);

      if (obj.type === "Identifier" && STATIC_NAMESPACES.has(String(obj.name))) {
        const ns = String(obj.name);
        assertNamespaceAllowed(ns, options, loc);
        if (node.computed || prop.type !== "Identifier") {
          throw new PureParseError(
            `Computed access on namespace '${ns}' is blocked`,
            "DISALLOWED_PROPERTY",
            loc,
          );
        }
        const propName = String(prop.name);
        if (!isAllowedStaticProperty(ns, propName)) {
          throw new PureParseError(
            `Access to '${ns}.${propName}' is blocked`,
            "DISALLOWED_PROPERTY",
            loc,
          );
        }
        options.stats?.usedNamespaces.add(ns);
        return;
      }

      validateExpression(obj, scopes, options, depth + 1);
      if (node.computed) {
        if (
          prop.type === "Literal" &&
          (typeof prop.value === "string" || typeof prop.value === "number")
        ) {
          assertSafeKey(String(prop.value), getLoc(prop));
        }
        validateExpression(prop, scopes, options, depth + 1);
      } else {
        if (prop.type !== "Identifier") {
          throw new PureParseError(
            "Invalid member property access",
            "DISALLOWED_PROPERTY",
            getLoc(prop),
          );
        }
        assertSafeKey(String(prop.name), getLoc(prop));
      }
      return;
    }
    case "ArrayExpression": {
      const elements = asNodeArray(node.elements);
      if (elements.length > options.limits.maxArrayLength) {
        throw new PureParseError(
          `Array literal exceeds length limit (${options.limits.maxArrayLength})`,
          "RESOURCE_LIMIT",
          loc,
        );
      }
      for (const el of elements) {
        if (el === null) {
          throw new PureParseError(
            "Sparse array literals are not allowed",
            "DISALLOWED_SYNTAX",
            loc,
          );
        }
        if (el.type === "SpreadElement") {
          validateExpression(asNode(el.argument), scopes, options, depth + 1);
        } else {
          validateExpression(el, scopes, options, depth + 1);
        }
      }
      return;
    }
    case "ObjectExpression": {
      const properties = asNodeArray(node.properties);
      if (properties.length > options.limits.maxObjectKeys) {
        throw new PureParseError(
          `Object literal exceeds key limit (${options.limits.maxObjectKeys})`,
          "RESOURCE_LIMIT",
          loc,
        );
      }
      for (const prop of properties) {
        if (prop.type === "SpreadElement") {
          validateExpression(asNode(prop.argument), scopes, options, depth + 1);
          continue;
        }
        if (prop.type !== "Property" || prop.kind !== "init" || prop.method) {
          throw new PureParseError(
            "Getters, setters, and object methods are blocked",
            "DISALLOWED_SYNTAX",
            getLoc(prop),
          );
        }
        if (prop.computed) {
          throw new PureParseError(
            "Computed object keys are blocked",
            "DISALLOWED_PROPERTY",
            getLoc(prop),
          );
        }
        const keyNode = asNode(prop.key);
        const keyName = extractStaticKey(keyNode);
        assertSafeKey(keyName, getLoc(keyNode));
        validateExpression(asNode(prop.value), scopes, options, depth + 1);
      }
      return;
    }
    case "TemplateLiteral": {
      for (const expr of asNodeArray(node.expressions)) {
        validateExpression(expr, scopes, options, depth + 1);
      }
      return;
    }
    case "CallExpression":
      validateCall(node, scopes, options, depth);
      return;
    default:
      throw new PureParseError(`Disallowed syntax: ${node.type}`, "DISALLOWED_SYNTAX", loc);
  }
}
