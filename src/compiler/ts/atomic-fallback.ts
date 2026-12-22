import type { SourceFile } from 'typescript/ast';
import { makeDiagnostic, type TsCompilerDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';

export const atomicFallbackNotSupported = (
  sourceFile: SourceFile,
  why: string,
): TsCompilerDiagnostic =>
  makeDiagnostic(sourceFile, undefined, `atomicFallback: ${why}`, TS_CODES.UNSUPPORTED);
