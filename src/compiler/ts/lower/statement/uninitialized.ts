import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { absentOf, optionalAbsence, optionalInner } from '../../optional.js';
import { withSpan } from '../../span.js';
import { absentUnion } from '../../union/coerce.js';
import { pushDiag } from '../push-diag.js';
import { defineLocal } from './define-local.js';

export function lowerUninitialized(
  decl: VariableDeclaration,
  name: string,
  written: string,
  annotated: ShaderType | undefined,
  isConst: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: Node,
): Stmt | undefined {
  if (isConst) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      `"const ${name}" requires an initializer.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (!annotated) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      `"${written} ${name}" without an initializer needs a type annotation, e.g. let ` +
        `${name}: f32;`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const bound = defineLocal(name, annotated, true, undefined, decl, sourceFile, scope, diagnostics);
  if (!bound) return undefined;
  const absentUnionInit = absentUnion(annotated, 'undefined', (n) => scope.structByName(n));
  if (absentUnionInit !== undefined) {
    return withSpan(
      { s: 'var', name: irNameOf(bound), type: annotated, init: absentUnionInit } as Stmt,
      sourceFile,
      spanNode,
    );
  }
  const absentInner = optionalInner(annotated);
  if (absentInner !== undefined && (optionalAbsence(annotated)! & 1) !== 0) {
    return withSpan(
      {
        s: 'var',
        name: irNameOf(bound),
        type: annotated,
        init: absentOf(annotated, absentInner, (n) => scope.structByName(n)),
      } as Stmt,
      sourceFile,
      spanNode,
    );
  }
  return withSpan(
    { s: 'var', name: irNameOf(bound), type: annotated } as Stmt,
    sourceFile,
    spanNode,
  );
}
