import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, PrivateIdentifier, SourceFile } from 'typescript/ast';
import { isNewExpression } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import { classOfStruct, type LoweringScope } from '../../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { dispatchOr } from '../../tagged/dispatch.js';
import { hierarchyOf } from '../../tagged/hierarchy.js';
import { isTaggedBase } from '../../tagged/state.js';
import { memberFunctionOf } from '../class-access/checks.js';
import { unparen, type ClassFunction } from './model.js';

const ownClassOnly = (object: Expression): boolean => {
  const bare = unparen(object);
  return bare.kind === SyntaxKind.ThisKeyword || isNewExpression(bare);
};

export function methodAtRunTime(
  found: { readonly cf: ClassFunction; readonly decl: FuncDecl },
  object: Expression,
  type: string,
  call: Expression,
  at: Identifier | PrivateIdentifier,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  given?: number,
): FuncDecl | undefined {
  const member = at.text;
  const copied =
    isTaggedBase(sourceFile, type) &&
    hierarchyOf(type, scope.classOrigins()).some(
      (cls) => memberFunctionOf(cls, member, 'method', scope)?.cf.takesFunctions !== undefined,
    );
  if (!copied)
    return dispatchOr(type, member, found.decl, call, sourceFile, scope, diagnostics, given);
  if (ownClassOnly(object)) return found.decl;
  const written = classOfStruct(type).written;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      at,
      `"${written}.${member}" is compiled once for each set of types or functions its calls give ` +
        `it, in "${written}" or in a class below it, and an object typed "${written}" can be one ` +
        `of several classes, known only at run time. This is not supported yet: call it on an ` +
        `object typed as a class that nothing extends (Rule 8.9).`,
      TS_CODES.UNSUPPORTED,
    ),
  );
  return undefined;
}
