import type { SourceFile } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { runtimeBuildRefusal } from './reached.js';

export const runtimeBuildDiagnostic = (
  sourceFile: SourceFile,
  names: readonly string[],
): TsCompilerDiagnostic =>
  makeDiagnostic(sourceFile, undefined, runtimeBuildRefusal(names), TS_CODES.UNSUPPORTED);
