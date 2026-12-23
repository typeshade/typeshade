import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import { getCombinedNodeFlags } from 'typescript/ast/utils';
import {
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAssignment,
  isSetAccessorDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Expr, StructField } from '../../../core/ir/nodes.js';
import { structT, u32T } from '../../../core/ir/types.js';
import { irNameOf, type LoweringScope } from '../context.js';
import { valueFactsOf, type ValueFacts } from '../binding-model.js';
import { cellOwnBinding } from '../function-values/captured.js';
import { LITERAL_METHOD, noteHolder } from '../function-values/cells/requests.js';
import { cellIndexName } from '../function-values/cells/index-names.js';
import { isCelled, noteCelled, wantCell } from '../function-values/cells/registry.js';
import { functionAround } from '../lower/closures.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { capturesOfLiteral, writesOf, writtenAfter } from './captures.js';
import { heldForMethod } from './held-for-method.js';
import { literalClassName, wantLiteralClass, type LiteralCapture } from './registry.js';
import { isShorthandProperty } from '../syntax/shorthand-property.js';

interface LiteralField {
  readonly name: string;
  readonly value: Expression;
}

function fieldsOf(
  node: ObjectLiteralExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): LiteralField[] | undefined {
  const out: LiteralField[] = [];
  for (const prop of node.properties) {
    if (isMethodDeclaration(prop)) {
      if (
        isIdentifier(prop.name) &&
        prop.asteriskToken === undefined &&
        !prop.modifiers?.some((m) => m.kind === SyntaxKind.AsyncKeyword)
      )
        continue;
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        'Object literals must use identifier fields, e.g. { pos: vec4(...) }.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (isGetAccessorDeclaration(prop) || isSetAccessorDeclaration(prop)) {
      if (isIdentifier(prop.name)) continue;
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        'Object literals must use identifier fields, e.g. { pos: vec4(...) }.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (isShorthandProperty(prop) && prop.objectAssignmentInitializer === undefined) {
      out.push({ name: prop.name.text, value: prop.name });
      continue;
    }
    if (isPropertyAssignment(prop) && isIdentifier(prop.name)) {
      out.push({ name: prop.name.text, value: prop.initializer });
      continue;
    }
    pushDiag(
      diagnostics,
      sourceFile,
      prop,
      'An object literal with a method holds identifier fields and methods, e.g. ' +
        '{ r: 1., area() { return this.r; } }.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  return out;
}

function declaredConst(decl: Node): boolean {
  return isVariableDeclaration(decl) && (getCombinedNodeFlags(decl) & NodeFlags.Const) !== 0;
}

function factsAt(decl: Node, scope: LoweringScope): ValueFacts {
  const binding = scope.bindingOfDeclaration(decl);
  return binding === undefined ? {} : valueFactsOf(binding);
}

export function lowerLiteralClass(
  node: ObjectLiteralExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const given = fieldsOf(node, sourceFile, diagnostics);
  if (given === undefined) return undefined;
  const fields: StructField[] = [];
  const args: Expr[] = [];
  for (const f of given) {
    const expr = scope.lower.expression(f.value, sourceFile, scope, diagnostics);
    if (expr === undefined) return undefined;
    fields.push({ name: f.name, type: expr.type });
    args.push(expr);
  }
  const captured = capturesOfLiteral(node);
  const captures: LiteralCapture[] = [];
  for (const c of captured.locals) {
    const again =
      writtenAfter(c.decl, node) ??
      writesOf(c.decl).find((w) => functionAround(w) !== functionAround(c.decl));
    const held = heldForMethod(
      c.decl,
      again !== undefined,
      literalClassName(node),
      sourceFile,
      scope,
    );
    if (held !== undefined) {
      const field = `captured_${c.name}`;
      fields.push({ name: field, type: held.value.type });
      args.push(held.value);
      captures.push({
        field,
        name: c.name,
        decl: c.decl,
        facts: factsAt(c.decl, scope),
        ...(held.cell !== undefined ? { cell: held.cell } : { copyOfShared: true }),
      });
      continue;
    }
    const own = again === undefined ? undefined : cellOwnBinding(c.decl, scope);
    if (own !== undefined) {
      if (!isCelled(sourceFile, c.decl)) {
        wantCell(sourceFile, c.decl);
        return undefined;
      }
      const irName = irNameOf(own);
      noteHolder(c.decl, LITERAL_METHOD);
      noteCelled(scope.owner()!.name, { irName, type: own.type, site: c.decl });
      const field = `captured_${c.name}`;
      fields.push({ name: field, type: u32T });
      args.push({ op: 'varref', type: u32T, name: cellIndexName(irName) });
      captures.push({
        field,
        name: c.name,
        decl: c.decl,
        facts: valueFactsOf(own),
        cell: own.type,
        ...(declaredConst(c.decl)
          ? { cellOfConst: { writableThrough: own.toVar !== undefined } }
          : {}),
      });
      continue;
    }
    if (again !== undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        c.use,
        `"${c.name}" is read by a method of an object literal, and it is written after the ` +
          `literal exists. A method keeps the value "${c.name}" had when the literal was ` +
          `built, and a variable that changes later is not supported yet (change 0166, ` +
          `deviation D-1).`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    const expr = scope.lower.expression(c.use, sourceFile, scope, diagnostics);
    if (expr === undefined) return undefined;
    const field = `captured_${c.name}`;
    fields.push({ name: field, type: expr.type });
    args.push(expr);
    captures.push({ field, name: c.name, decl: c.decl, facts: factsAt(c.decl, scope) });
  }
  const name = literalClassName(node);
  wantLiteralClass(sourceFile, node, {
    name,
    fields,
    captures,
    localFunctions: scope.localFunctions(),
  });
  return { op: 'construct', type: structT(name), args };
}
