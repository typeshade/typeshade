import ts from 'typescript';
import type { Expr, StructField } from '../../../core/ir/nodes.js';
import { isChosenBinding } from '../chosen-f32/origin.js';
import { untypedOrigin } from '../chosen-f32/declared.js';
import { structT, u32T } from '../../../core/ir/types.js';
import { irNameOf, type LoweringScope } from '../context.js';
import { cellOwnBinding } from '../function-values/captured.js';
import {
  cellIndexName,
  isCelled,
  noteCelled,
  wantCell,
} from '../function-values/cells/registry.js';
import { functionAround } from '../lower/closures.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { capturesOfLiteral, writesOf, writtenAfter } from './captures.js';
import { literalClassName, wantLiteralClass, type LiteralCapture } from './registry.js';

interface LiteralField {
  readonly name: string;
  readonly value: ts.Expression;
}

function fieldsOf(
  node: ts.ObjectLiteralExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): LiteralField[] | undefined {
  const out: LiteralField[] = [];
  for (const prop of node.properties) {
    if (ts.isMethodDeclaration(prop)) {
      if (
        ts.isIdentifier(prop.name) &&
        prop.asteriskToken === undefined &&
        !prop.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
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
    if (ts.isGetAccessorDeclaration(prop) || ts.isSetAccessorDeclaration(prop)) {
      if (ts.isIdentifier(prop.name)) continue;
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        'Object literals must use identifier fields, e.g. { pos: vec4(...) }.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (ts.isShorthandPropertyAssignment(prop) && prop.objectAssignmentInitializer === undefined) {
      out.push({ name: prop.name.text, value: prop.name });
      continue;
    }
    if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name)) {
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

function declaredConst(decl: ts.Node): boolean {
  return (
    ts.isVariableDeclaration(decl) && (ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) !== 0
  );
}

export function lowerLiteralClass(
  node: ts.ObjectLiteralExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const given = fieldsOf(node, sourceFile, diagnostics);
  if (given === undefined) return undefined;
  const fields: StructField[] = [];
  const args: Expr[] = [];
  const chosenF32 = new Set<string>();
  for (const f of given) {
    const expr = scope.lower.expression(f.value, sourceFile, scope, diagnostics);
    if (expr === undefined) return undefined;
    fields.push({ name: f.name, type: expr.type });
    if (untypedOrigin(expr, f.value, scope) === 'chosen') chosenF32.add(f.name);
    args.push(expr);
  }
  const captured = capturesOfLiteral(node);
  const captures: LiteralCapture[] = [];
  for (const c of captured.locals) {
    const again =
      writtenAfter(c.decl, node) ??
      writesOf(c.decl).find((w) => functionAround(w) !== functionAround(c.decl));
    const own = again === undefined ? undefined : cellOwnBinding(c.decl, scope);
    if (own !== undefined) {
      if (!isCelled(sourceFile, c.decl)) {
        wantCell(sourceFile, c.decl);
        return undefined;
      }
      const irName = irNameOf(own);
      noteCelled(scope.owner()!.name, { irName, type: own.type, site: c.decl });
      const field = `captured_${c.name}`;
      fields.push({ name: field, type: u32T });
      if (isChosenBinding(own)) chosenF32.add(field);
      args.push({ op: 'varref', type: u32T, name: cellIndexName(irName) });
      captures.push({
        field,
        name: c.name,
        decl: c.decl,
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
    if (untypedOrigin(expr, c.use, scope) === 'chosen') chosenF32.add(field);
    args.push(expr);
    captures.push({ field, name: c.name, decl: c.decl });
  }
  const name = literalClassName(node);
  wantLiteralClass(sourceFile, node, {
    name,
    fields,
    captures,
    chosenF32,
    localFunctions: scope.localFunctions(),
  });
  return { op: 'construct', type: structT(name), args };
}
