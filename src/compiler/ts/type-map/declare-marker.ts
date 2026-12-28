import type { Node, SourceFile } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';

const TEXTS = {
  group:
    'group<G, T> marks a binding of a declare statement. It is not a type of a local variable, ' +
    'a parameter or a field.',
  extern:
    "extern<T> marks a global of the host's text in a declare const statement. It is not a type " +
    'of a local variable, a parameter, a result or a field.',
} as const;

export const declareMarkerRefusal = (
  name: keyof typeof TEXTS,
  sourceFile: SourceFile,
  node: Node,
): TsCompilerDiagnostic => makeDiagnostic(sourceFile, node, TEXTS[name], TS_CODES.UNKNOWN_TYPE);
