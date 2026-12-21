import { ts } from './api/index.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import { hasNoWrittenType } from './abstract-const.js';
import { f32T } from '../../core/ir/types.js';
import { isIntegerLiteralTree } from './lit-coerce.js';
import { initializerType } from './initializer-type.js';
import { decidedType } from './use-inference.js';
import { authorTypeText } from './written-context.js';

export interface MixinApplication {
  readonly bases: readonly string[];
  readonly bodies: readonly ts.ClassExpression[];
}

const diag = (sourceFile: ts.SourceFile, node: ts.Node, message: string): TsCompilerDiagnostic =>
  makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED);

function mixinFunction(
  callee: ts.Expression,
  sourceFile: ts.SourceFile,
): ts.FunctionDeclaration | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  for (const stmt of sourceFile.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name?.text === callee.text && stmt.body) return stmt;
  }
  return undefined;
}

export function returnedClass(fn: ts.FunctionDeclaration): ts.ClassExpression | undefined {
  const statements = fn.body?.statements ?? [];
  if (statements.length !== 1) return undefined;
  const only = statements[0];
  if (only === undefined || !ts.isReturnStatement(only) || !only.expression) return undefined;
  return unwrapClass(only.expression);
}

function extendsName(node: ts.ClassExpression): ts.Identifier | undefined {
  for (const h of node.heritageClauses ?? []) {
    if (h.token !== ts.SyntaxKind.ExtendsKeyword) continue;
    const first = h.types[0]?.expression;
    if (first !== undefined && ts.isIdentifier(first)) return first;
  }
  return undefined;
}

function constBoundCall(
  name: ts.Identifier,
  sourceFile: ts.SourceFile,
): ts.CallExpression | undefined {
  for (const stmt of sourceFile.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== name.text) continue;
      if (decl.initializer && ts.isCallExpression(decl.initializer)) return decl.initializer;
    }
  }
  return undefined;
}

export function isMixinDeclaration(fn: ts.FunctionDeclaration): boolean {
  if (fn.body === undefined) return false;
  for (const stmt of fn.body.statements) {
    if (!ts.isReturnStatement(stmt) || !stmt.expression) continue;
    if (unwrapClass(stmt.expression) !== undefined) return true;
  }
  return false;
}

function unwrapClass(node: ts.Expression): ts.ClassExpression | undefined {
  if (ts.isClassExpression(node)) return node;
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) {
    return unwrapClass(node.expression);
  }
  return undefined;
}

export function isMixinApplication(
  decl: ts.VariableDeclaration,
  sourceFile: ts.SourceFile,
): boolean {
  const init = decl.initializer;
  if (init === undefined || !ts.isCallExpression(init)) return false;
  const fn = mixinFunction(init.expression, sourceFile);
  return fn !== undefined && isMixinDeclaration(fn);
}

export function isMixinHeritage(expression: ts.Expression, sourceFile: ts.SourceFile): boolean {
  if (ts.isCallExpression(expression)) return true;
  return ts.isIdentifier(expression) && constBoundCall(expression, sourceFile) !== undefined;
}

export function mixinAppliedBy(
  cls: ts.ClassLikeDeclaration,
  sourceFile: ts.SourceFile,
): string | undefined {
  const fn = ts.findAncestor(cls, ts.isFunctionDeclaration);
  if (fn?.name === undefined || returnedClass(fn) !== cls) return undefined;
  const mixin = fn.name.text;
  const seen = new Set<ts.Node>();
  const applies = (e: ts.Expression): boolean => {
    if (seen.has(e)) return false;
    seen.add(e);
    if (ts.isIdentifier(e)) {
      const bound = constBoundCall(e, sourceFile);
      return bound !== undefined && applies(bound);
    }
    if (!ts.isCallExpression(e)) return false;
    return (
      (ts.isIdentifier(e.expression) && e.expression.text === mixin) || e.arguments.some(applies)
    );
  };
  for (const stmt of sourceFile.statements) {
    if (!ts.isClassDeclaration(stmt) || stmt.name === undefined) continue;
    const base = stmt.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
      ?.types[0]?.expression;
    if (base !== undefined && applies(base)) return stmt.name.text;
  }
  return undefined;
}

export function applyMixins(
  owner: string,
  expression: ts.Expression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  seen: ReadonlySet<string> = new Set(),
): MixinApplication | undefined {
  if (ts.isIdentifier(expression)) {
    const bound = constBoundCall(expression, sourceFile);
    if (bound !== undefined) return applyMixins(owner, bound, sourceFile, diagnostics, seen);
    return { bases: [expression.text], bodies: [] };
  }
  if (!ts.isCallExpression(expression)) {
    diagnostics.push(
      diag(
        sourceFile,
        expression,
        `"${owner}" extends an expression this file cannot run when it is compiled. A base is ` +
          `a declared class, or a mixin: a call to a function of this file whose body is one ` +
          `"return class … { … }".`,
      ),
    );
    return undefined;
  }
  const callee = expression.expression;
  const shown = callee.getText(sourceFile);
  const fn = mixinFunction(callee, sourceFile);
  if (fn === undefined) {
    diagnostics.push(
      diag(
        sourceFile,
        expression,
        `"${owner}" extends "${shown}(…)", and this file declares no function "${shown}". A ` +
          `mixin is a function of this file, since its class expression is read where it is ` +
          `written.`,
      ),
    );
    return undefined;
  }
  const name = fn.name?.text ?? shown;
  if (seen.has(name)) {
    diagnostics.push(
      diag(
        sourceFile,
        expression,
        `Mixin "${name}" is applied to itself, so it has no members to give. A mixin chain ` +
          `has to end at a declared class or at nothing.`,
      ),
    );
    return undefined;
  }
  const body = returnedClass(fn);
  if (body === undefined) {
    diagnostics.push(
      diag(
        sourceFile,
        fn.name ?? fn,
        `"${name}" is applied as a mixin by "${owner}", so its body has to be one ` +
          `"return class … { … }". There is no run time here for anything else in it to ` +
          `happen in.`,
      ),
    );
    return undefined;
  }
  if (expression.arguments.length > 1) {
    diagnostics.push(
      diag(
        sourceFile,
        expression.arguments[1] ?? expression,
        `"${name}(…)" takes the one base its class expression extends, and got ` +
          `${String(expression.arguments.length)} arguments.`,
      ),
    );
    return undefined;
  }
  const extended = extendsName(body);
  const parameter = fn.parameters[0];
  const parameterName =
    parameter !== undefined && ts.isIdentifier(parameter.name) ? parameter.name.text : undefined;
  const argument = expression.arguments[0];
  const next = new Set([...seen, name]);
  if (extended !== undefined && extended.text === parameterName) {
    if (argument === undefined) {
      diagnostics.push(
        diag(
          sourceFile,
          expression,
          `"${name}(…)" extends its parameter "${parameterName}", so it needs the base to ` +
            `extend; "${owner}" passes none.`,
        ),
      );
      return undefined;
    }
    const inner = applyMixins(owner, argument, sourceFile, diagnostics, next);
    if (inner === undefined) return undefined;
    return { bases: inner.bases, bodies: [...inner.bodies, body] };
  }
  if (argument !== undefined) {
    diagnostics.push(
      diag(
        sourceFile,
        argument,
        `"${name}(…)" was given a base, and the class it returns extends ` +
          `${extended === undefined ? 'nothing' : `"${extended.text}"`}, so the base would go ` +
          `nowhere. Write "class ${extended === undefined ? 'X' : extended.text} extends ` +
          `${parameterName ?? 'Base'}" in "${name}", or drop the argument.`,
      ),
    );
    return undefined;
  }
  return { bases: extended === undefined ? [] : [extended.text], bodies: [body] };
}

export function mixinShown(body: ts.Node): string {
  return `${ts.findAncestor(body, ts.isFunctionDeclaration)?.name?.text ?? 'mixin'}(…)`;
}

const isAccessorHalf = (member: ts.ClassElement): member is ts.AccessorDeclaration =>
  ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member);

function memberKey(member: ts.ClassElement): string | undefined {
  if (ts.isConstructorDeclaration(member)) return 'constructor';
  if (member.name !== undefined && ts.isIdentifier(member.name)) return member.name.text;
  return undefined;
}

function writtenType(member: ts.ClassElement, sourceFile: ts.SourceFile): string | undefined {
  if (!ts.isPropertyDeclaration(member)) return undefined;
  if (!hasNoWrittenType(member, sourceFile)) return member.type!.getText(sourceFile);
  if (member.initializer === undefined) return '';
  const named = isIntegerLiteralTree(member.initializer)
    ? (decidedType(sourceFile, member) ?? f32T)
    : initializerType(member.initializer, sourceFile);
  return named === undefined ? undefined : authorTypeText(named);
}

export function mixedMembers(
  bodies: readonly ts.ClassExpression[],
  own: ts.NodeArray<ts.ClassElement>,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  owner: string,
): readonly ts.ClassElement[] {
  if (bodies.length === 0) return own;
  const winner = new Map<string, ts.ClassElement>();
  for (const member of own) {
    const key = memberKey(member);
    if (key !== undefined) winner.set(key, member);
  }
  const kept: ts.ClassElement[][] = bodies.map(() => []);
  for (let i = bodies.length - 1; i >= 0; i--) {
    for (const member of bodies[i]!.members) {
      const key = memberKey(member);
      if (key === undefined) {
        kept[i]!.push(member);
        continue;
      }
      const held = winner.get(key);
      if (held !== undefined && isAccessorHalf(held) && isAccessorHalf(member)) {
        if (held.parent === member.parent) kept[i]!.push(member);
        continue;
      }
      if (held !== undefined) {
        const a = writtenType(held, sourceFile);
        const b = writtenType(member, sourceFile);
        if (a !== undefined && b !== undefined && a !== b) {
          diagnostics.push(
            diag(
              sourceFile,
              member,
              `"${owner}" gets the field "${key}" twice through its mixins, written "${b}" in ` +
                `one and "${a}" in another. One of them decides the layout, and picking either ` +
                `silently would change what the other's code reads. Give them one type, or ` +
                `two names.`,
            ),
          );
        }
        continue;
      }
      winner.set(key, member);
      kept[i]!.push(member);
    }
  }
  return [...kept.flat(), ...own];
}
