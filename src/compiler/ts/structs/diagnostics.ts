import type { ts } from '../api/index.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';

export function classDiag(sf: ts.SourceFile, node: ts.Node, message: string): TsCompilerDiagnostic {
  return makeDiagnostic(sf, node, message, TS_CODES.CLASS_MEMBER);
}

export function diag(sf: ts.SourceFile, node: ts.Node, message: string): TsCompilerDiagnostic {
  return makeDiagnostic(sf, node, message, TS_CODES.STRUCT_FIELD);
}
