import ts from 'typescript';
import type { Expr, StructField } from '../../../core/ir/nodes.js';
import { structT, u32T } from '../../../core/ir/types.js';
import { irNameOf, type Binding, type LoweringScope } from '../context.js';
import { valueFactsOf } from '../binding-model.js';
import { cellOwnBinding } from '../function-values/captured.js';
import {
  cellIndexName,
  isCelled,
  noteCelled,
  wantCell,
} from '../function-values/cells/registry.js';
import { functionAround } from '../lower/closures.js';
import { heldThis, isOnlyClassOf, staysInFunction, thisValue } from './captured-this.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import {
  capturesOfLiteral,
  declaredAfter,
  writesOf,
  writtenAfter,
  type CapturedLocal,
} from './captures.js';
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

function refuseLaterDeclaration(
  c: CapturedLocal,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(
    diagnostics,
    sourceFile,
    c.use,
    `"${c.name}" is read by a method of an object literal, and it is declared after the ` +
      `literal. A method keeps the value "${c.name}" had when the literal was built, and a ` +
      `variable that is declared later is not supported yet (change 0166, deviation D-1). ` +
      `Declare "${c.name}" above the literal.`,
    TS_CODES.UNSUPPORTED,
  );
}

const HELD_THIS_PROBLEM = {
  written: 'The literal holds a copy of that object, and the method around the literal writes it.',
  outside:
    'The literal holds a copy of that object, and it is used outside the function that builds it.',
  inherited: 'The method around the literal belongs to more than one class.',
} as const;

function refuseHeldThis(
  c: CapturedLocal,
  problem: keyof typeof HELD_THIS_PROBLEM,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(
    diagnostics,
    sourceFile,
    c.use,
    `A method of an object literal calls a function that reads this "this". ` +
      `${HELD_THIS_PROBLEM[problem]} That is not supported yet (change 0166, deviation D-11).`,
    TS_CODES.UNSUPPORTED,
  );
}

function heldThisProblem(
  held: Binding | undefined,
  owner: ts.Node,
  literal: ts.ObjectLiteralExpression,
  scope: LoweringScope,
): keyof typeof HELD_THIS_PROBLEM | undefined {
  if (held?.mutable === true) return 'written';
  if (held === undefined || !isOnlyClassOf(held, owner, scope)) return 'inherited';
  return staysInFunction(literal) ? undefined : 'outside';
}

function capturedValue(
  c: CapturedLocal,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const held = scope.bindingOfDeclaration(c.decl);
  return held === undefined || scope.resolve(c.name) === held
    ? scope.lower.expression(c.use, sourceFile, scope, diagnostics)
    : { op: held.kind === 'param' ? 'param' : 'varref', type: held.type, name: irNameOf(held) };
}

function freeField(name: string, taken: Set<string>): string {
  const base = `captured_${name}`;
  let field = base;
  for (let n = 1; taken.has(field); n++) field = `${base}_${String(n)}`;
  taken.add(field);
  return field;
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
  for (const f of given) {
    const expr = scope.lower.expression(f.value, sourceFile, scope, diagnostics);
    if (expr === undefined) return undefined;
    fields.push({ name: f.name, type: expr.type });
    args.push(expr);
  }
  const captured = capturesOfLiteral(node);
  const taken = new Set(
    node.properties.flatMap((p) => (p.name ? [p.name.getText(sourceFile)] : [])),
  );
  const captures: LiteralCapture[] = [];
  for (const c of captured.locals) {
    if (c.owns === 'this') {
      const held = heldThis(c.decl, scope);
      const problem = heldThisProblem(held, c.decl, node, scope);
      if (held === undefined || problem !== undefined) {
        refuseHeldThis(c, problem ?? 'inherited', sourceFile, diagnostics);
        return undefined;
      }
      const field = freeField(c.name, taken);
      fields.push({ name: field, type: held.type });
      args.push(thisValue(held));
      captures.push({ field, name: 'outer_this', decl: c.decl, facts: {} });
      continue;
    }
    if (scope.bindingOfDeclaration(c.decl) === undefined && declaredAfter(c.decl, node)) {
      refuseLaterDeclaration(c, sourceFile, diagnostics);
      return undefined;
    }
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
      const field = freeField(c.name, taken);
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
    const expr = capturedValue(c, sourceFile, scope, diagnostics);
    if (expr === undefined) return undefined;
    const field = freeField(c.name, taken);
    fields.push({ name: field, type: expr.type });
    args.push(expr);
    const held = scope.bindingOfDeclaration(c.decl);
    captures.push({
      field,
      name: c.name,
      decl: c.decl,
      facts: held === undefined ? {} : valueFactsOf(held),
    });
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
