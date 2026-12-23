import { getNameOfDeclaration, type Node, type SourceFile } from 'typescript/ast';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';
import { isPickName, receiverNodeOf, type PickName } from '../swizzle/pick-names.js';
import { pickPartsAt, pickPartsOf } from '../swizzle/swizzle-picks.js';
import { vectorDeclarationOf } from '../swizzle/vector-declarations.js';

export interface PickReferences {
  readonly definitionName: Node | undefined;
  readonly uses: readonly PickName[];
}

function pickNamesIn(sourceFile: SourceFile, text: string): PickName[] {
  const names: PickName[] = [];
  const visit = (node: Node): void => {
    if (isPickName(node) && node.text === text && receiverNodeOf(node) !== undefined)
      names.push(node);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return names;
}

function namesInProgram(view: ProgramView, text: string): PickName[] {
  return [...view.plan.files].flatMap(([path, content]) => {
    if (path === AMBIENT_PROGRAM_PATH || !content.includes(text)) return [];
    const sourceFile = view.program.getSourceFile(path);
    return sourceFile === undefined ? [] : pickNamesIn(sourceFile, text);
  });
}

export function pickReferencesAt(view: ProgramView, token: Node): readonly PickReferences[] {
  const vectors = new Set(pickPartsAt(view, token).flatMap(({ vector }) => vector ?? []));
  if (vectors.size === 0 || !isPickName(token)) return [];
  const names = namesInProgram(view, token.text);
  const parts = pickPartsOf(view, names);
  return [...vectors].map((vector) => {
    const declaration = vectorDeclarationOf(view, vector);
    return {
      definitionName: declaration && (getNameOfDeclaration(declaration) ?? declaration),
      uses: names.filter((_, index) =>
        parts[index]!.some((p) => p.vector === vector && p.property.declarations.length === 0),
      ),
    };
  });
}
