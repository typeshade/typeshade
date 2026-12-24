import type { Block, ParameterDeclaration, SourceFile } from 'typescript/ast';
import { isArrowFunction, isBlock, isIdentifier } from 'typescript/ast/is';
import type { FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { asOneUnit } from '../../sequence/moved.js';
import { withSpan } from '../../span.js';
import type { FunctionNode } from '../function-signature/workgroup.js';
import { lowerStatements } from '../statement.js';
import { lowerParameterPattern } from '../statement/binding-pattern.js';
import { lowerConciseBody } from './concise-body.js';

function lowerPatterns(
  declared: readonly (ParameterDeclaration | undefined)[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const out: Stmt[] = [];
  for (const param of declared) {
    if (param === undefined || isIdentifier(param.name)) continue;
    const bound = scope.bindingOfDeclaration(param);
    if (bound === undefined) continue;
    const pattern = param.name;
    const base = { op: 'param', name: irNameOf(bound), type: bound.type } as const;
    const mark = scope.hoistMark();
    const list = scope.withHoisting(true, () =>
      lowerParameterPattern(pattern, param, base, sourceFile, scope, diagnostics),
    );
    const held = scope.takeHoisted(mark);
    for (const s of held) withSpan(s, sourceFile, param);
    out.push(...(held.length > 0 ? asOneUnit(held, list ?? []) : (list ?? [])));
  }
  return out;
}

export function lowerBody(
  node: FunctionNode,
  stub: FuncDecl,
  declared: readonly (ParameterDeclaration | undefined)[],
  infers: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const opening = lowerPatterns(declared, sourceFile, scope, diagnostics);
  const body =
    isArrowFunction(node) && !isBlock(node.body)
      ? lowerConciseBody(node, stub, infers, sourceFile, scope, diagnostics)
      : lowerStatements((node.body as Block).statements, sourceFile, scope, diagnostics);
  return opening.length === 0 ? body : [...opening, ...body];
}
