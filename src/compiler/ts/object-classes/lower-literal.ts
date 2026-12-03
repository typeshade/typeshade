import ts from 'typescript';
import type { Expr, StructField } from '../../../core/ir/nodes.js';
import { structT } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { capturesOfLiteral, writtenAfter } from './captures.js';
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
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        'A getter or a setter in an object literal with a method is not supported yet ' +
          '(change 0166, deviation D-3). Write it as a method.',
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
  if (captured.calledLocalFunction !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'A method of an object literal that calls a function declared inside the enclosing ' +
        'function is not supported yet (change 0166, deviation D-1). Declare the function ' +
        'at the top of the module.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const captures: LiteralCapture[] = [];
  for (const c of captured.locals) {
    const again = writtenAfter(c.decl, node);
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
    captures.push({ field, name: c.name });
  }
  const name = literalClassName(node);
  wantLiteralClass(sourceFile, node, { name, fields, captures });
  return { op: 'construct', type: structT(name), args };
}
