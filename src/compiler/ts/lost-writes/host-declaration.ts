import { stringToToken } from 'typescript/ast/scanner';
import type { Declaration, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isPropertyDeclaration, isVariableDeclaration } from 'typescript/ast/is';
import type { BindingDecl, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { checkHostShareable } from '../bindings/host-shareable.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, writtenText } from '../written-context.js';
import { createTakenNames, isOwn } from './taken-names.js';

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

interface Suggested {
  readonly variable: string;
  readonly written: string;
  readonly type: ShaderType;
  readonly declaration: Declaration;
}

const holdsStruct = (type: ShaderType): boolean =>
  type.kind === 'array' ? holdsStruct(type.elem) : type.kind === 'struct';

const isOneFile = (sourceFile: SourceFile): boolean => sourceFile.statements.every(isOwn);

function spelledIn({ type, declaration }: Suggested, sourceFile: SourceFile): string | undefined {
  if (!holdsStruct(type) || isOneFile(sourceFile)) return authorTypeText(type);
  const annotation =
    isVariableDeclaration(declaration) || isPropertyDeclaration(declaration)
      ? declaration.type
      : undefined;
  const text = annotation === undefined ? undefined : writtenText(annotation);
  return text === undefined || /\/[/*]/.test(text) ? undefined : text.replace(/\s+/g, ' ');
}

export function hostDeclarations(
  sourceFile: SourceFile,
  structs: Structs,
  emitted: Iterable<string>,
): (suggested: Suggested) => string | undefined {
  const names = createTakenNames(sourceFile, emitted);
  return (suggested) => {
    const { variable, written, type, declaration } = suggested;
    const name = written.slice(written.lastIndexOf('.') + 1).replace(/^#/, '');
    const author = spelledIn(suggested, sourceFile);
    const spelled = author?.replace(/^bool$/, 'u32').replace(/^vec([234])b$/, 'vec$1u');
    if (spelled === undefined || /[|{]|=>/.test(spelled) || isReservedWord(name)) return undefined;
    if (type.kind === 'array') {
      if (type.sizeOverride !== undefined || !isStorageElement(type.elem, structs))
        return undefined;
    } else {
      if (!isArrayFree(type, structs)) return undefined;
      const refused: TsCompilerDiagnostic[] = [];
      if (spelled === author)
        checkHostShareable(
          { name, type, space: 'uniform' } as BindingDecl,
          structs,
          sourceFile,
          declaration,
          refused,
        );
      if (refused.length > 0) return undefined;
    }
    if (written !== name && !names.take(name, variable)) return undefined;
    return `${name}: ${type.kind === 'array' ? 'storage' : 'uniform'}<${spelled}>`;
  };
}

function isReservedWord(name: string): boolean {
  const kind = stringToToken(name);
  return (
    name === 'eval' ||
    name === 'arguments' ||
    name === 'undefined' ||
    name === 'globalThis' ||
    (kind !== undefined &&
      kind >= SyntaxKind.FirstReservedWord &&
      kind <= SyntaxKind.LastFutureReservedWord)
  );
}
