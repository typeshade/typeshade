import ts from 'typescript';
import { TS_CODES } from '../../codes.js';
import { classOfStruct } from '../../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { isTaggedBase } from '../../tagged/state.js';
import { unparen, type ClassFunction } from './model.js';

export function refuseRunTimeCopy(
  cf: ClassFunction,
  object: ts.Expression,
  type: string,
  at: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (cf.takesFunctions === undefined || !isTaggedBase(sourceFile, type)) return false;
  if (unparen(object).kind === ts.SyntaxKind.ThisKeyword) return false;
  const shown = `${classOfStruct(type).written}.${cf.member ?? ''}`;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      at,
      `"${shown}" is compiled once for each set of types or functions its calls give it, and the ` +
        `class of this object is known only at run time, which is not supported yet: call it on a ` +
        `value typed as its own class (Rule 8.9).`,
      TS_CODES.UNSUPPORTED,
    ),
  );
  return true;
}
