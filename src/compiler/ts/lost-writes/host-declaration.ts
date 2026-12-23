import { stringToToken } from 'typescript/ast/scanner';
import type { Node, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import type { BindingDecl, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { checkHostShareable } from '../bindings/host-shareable.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../written-context.js';

export type Structs = ReadonlyMap<string, StructDecl>;

const isLane = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && ['f32', 'i32', 'u32'].includes(t.scalar)) ||
  (t.kind === 'vec' && ['f32', 'i32', 'u32'].includes(t.elem));

const isStorageElement = (t: ShaderType, structs: Structs): boolean =>
  isLane(t) ||
  (t.kind === 'struct' &&
    structs
      .get(t.name)
      ?.fields.every(
        (f) =>
          isLane(f.type) &&
          (f.type.kind === 'scalar' || (f.type.kind === 'vec' && f.type.elem === 'f32')),
      ) === true);

const isArrayFree = (t: ShaderType, structs: Structs): boolean =>
  t.kind !== 'array' &&
  (t.kind !== 'struct' ||
    structs.get(t.name)?.fields.every((f) => isArrayFree(f.type, structs)) === true);

export function hostDeclaration(
  written: string,
  type: ShaderType,
  structs: Structs,
  sourceFile: SourceFile,
  node: Node,
): string | undefined {
  const name = written.slice(written.lastIndexOf('.') + 1).replace(/^#/, '');
  const author = authorTypeText(type);
  const spelled = author.replace(/^bool$/, 'u32').replace(/^vec([234])b$/, 'vec$1u');
  if (/[|{]|=>/.test(spelled) || isReservedWord(name)) return undefined;
  if (type.kind === 'array') {
    const taken = type.sizeOverride === undefined && isStorageElement(type.elem, structs);
    return taken ? `${name}: storage<${spelled}>` : undefined;
  }
  if (!isArrayFree(type, structs)) return undefined;
  const refused: TsCompilerDiagnostic[] = [];
  if (spelled === author)
    checkHostShareable(
      { name, type, space: 'uniform' } as BindingDecl,
      structs,
      sourceFile,
      node,
      refused,
    );
  return refused.length === 0 ? `${name}: uniform<${spelled}>` : undefined;
}

function isReservedWord(name: string): boolean {
  const kind = stringToToken(name);
  return (
    name === 'eval' ||
    name === 'arguments' ||
    (kind !== undefined &&
      kind >= SyntaxKind.FirstReservedWord &&
      kind <= SyntaxKind.LastFutureReservedWord)
  );
}
