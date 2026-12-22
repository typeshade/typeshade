import type { Node } from 'typescript/ast';
import { rangeForSpan } from '../positions.js';
import { AMBIENT_LIB_URI } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeLocation } from '../types.js';

export function isInAmbientLibrary(view: ProgramView, node: Node): boolean {
  return view.paths.uriOf(node.getSourceFile().fileName) === AMBIENT_LIB_URI;
}

export function locationOfNode(view: ProgramView, node: Node): TypeshadeLocation | undefined {
  const sourceFile = node.getSourceFile();
  const programUri = view.paths.uriOf(sourceFile.fileName);
  const uri = programUri === AMBIENT_LIB_URI ? view.ambientLibUri : programUri;
  if (uri === undefined) return undefined;
  const start = node.getStart(sourceFile);
  return { uri, range: rangeForSpan(sourceFile.text, { start, length: node.getEnd() - start }) };
}
