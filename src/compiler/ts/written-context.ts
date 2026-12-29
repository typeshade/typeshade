import { unionAbsence, unionMembers } from './union/registry.js';
import { functionValueSignature } from './function-values/registry.js';
import { keysOf, keyTypeText, recordKeyText, recordOf } from './key-types.js';
import type { ClassDeclaration, Identifier, Node, SourceFile } from 'typescript/ast';
import { isIdentifier, isModuleDeclaration, isSourceFile } from 'typescript/ast/is';
import type { SourceSpan } from '../../core/ir/span.js';
import type { ShaderType } from '../../core/ir/types.js';
import { STORAGE_TEXTURE_NAME } from '../../core/ir/types/storage-texture-name.js';
import { shownShape } from './type-map/shapes.js';
import { CAS_RESULT_STRUCTS } from '../../core/ir/types.js';
import { logicalTypeKey as typeKey, optionalInner, optionalAbsence } from './optional.js';
import { authorTypeName, SCALAR_AND_VEC_MAP } from './type-map/scalar-names.js';
import type { Read } from './link/plain/sentences.js';

interface WrittenStruct {
  readonly name: string;
  readonly args: readonly ShaderType[];
  readonly base: string;
}

let WRITTEN_STRUCTS: ReadonlyMap<string, WrittenStruct> | undefined;

export function withWrittenStructs<R>(f: () => R): R {
  const saved = WRITTEN_STRUCTS;
  WRITTEN_STRUCTS = undefined;
  try {
    return f();
  } finally {
    WRITTEN_STRUCTS = saved;
  }
}

export interface LinkedOrigin {
  readonly sourceFile: SourceFile;
  readonly files: readonly string[];
  readonly written: (
    start: number,
    end: number,
  ) => { readonly file: string; readonly text: string } | undefined;
  readonly line: (start: number) => number | undefined;
  readonly placed: (name: string) => Read | undefined;
  readonly positions: (name: string) => number | undefined;
  readonly unbound: (start: number, end: number) => boolean;
}

let LINKED_ORIGIN: LinkedOrigin | undefined;

export function withLinkedOrigin<R>(origin: LinkedOrigin, f: () => R): R {
  const saved = LINKED_ORIGIN;
  LINKED_ORIGIN = origin;
  try {
    return f();
  } finally {
    LINKED_ORIGIN = saved;
  }
}

export const isLinkedSource = (sf: SourceFile): boolean => LINKED_ORIGIN?.sourceFile === sf;

export const joinsFiles = (sf: SourceFile): boolean =>
  LINKED_ORIGIN?.sourceFile === sf && LINKED_ORIGIN.files.length > 1;

export function placedReadOf(sf: SourceFile, name: string): Read | undefined {
  return LINKED_ORIGIN?.sourceFile === sf ? LINKED_ORIGIN.placed(name) : undefined;
}

export function positionsTaken(sf: SourceFile, name: string): number | undefined {
  return LINKED_ORIGIN?.sourceFile === sf ? LINKED_ORIGIN.positions(name) : undefined;
}

export function isUnboundName(id: Identifier): boolean {
  const sf = id.getSourceFile();
  return LINKED_ORIGIN?.sourceFile === sf && LINKED_ORIGIN.unbound(id.getStart(sf), id.getEnd());
}

export function writtenName(id: Identifier): string {
  const sf = id.getSourceFile();
  if (LINKED_ORIGIN?.sourceFile !== sf) return id.text;
  return LINKED_ORIGIN.written(id.getStart(sf), id.getEnd())?.text ?? id.text;
}

export function writtenText(node: Node): string {
  const sf = node.getSourceFile();
  if (LINKED_ORIGIN?.sourceFile !== sf) return node.getText(sf);
  return LINKED_ORIGIN.written(node.getStart(sf), node.getEnd())?.text ?? node.getText(sf);
}

export function writtenRange(sf: SourceFile, start: number, end: number): string {
  if (LINKED_ORIGIN?.sourceFile !== sf) return sf.text.slice(start, end);
  return LINKED_ORIGIN.written(start, end)?.text ?? sf.text.slice(start, end);
}

export function declaringFileOf(node: Node): string {
  const sf = node.getSourceFile();
  if (LINKED_ORIGIN?.sourceFile !== sf) return sf.fileName;
  return LINKED_ORIGIN.written(node.getStart(sf), node.getEnd())?.file ?? sf.fileName;
}

export function sameFile(a: Node, b: Node): boolean {
  const sf = a.getSourceFile();
  if (b.getSourceFile() !== sf) return false;
  const origin = LINKED_ORIGIN;
  if (origin?.sourceFile !== sf) return true;
  const fileOf = (n: Node): string | undefined =>
    origin.written(n.getStart(sf), n.getStart(sf))?.file;
  return fileOf(a) === fileOf(b);
}

export function programFileOf(node: Node): number {
  const sf = node.getSourceFile();
  const origin = LINKED_ORIGIN;
  if (origin?.sourceFile !== sf) return 0;
  const file = origin.written(node.getStart(sf), node.getStart(sf))?.file;
  const at = file === undefined ? -1 : origin.files.indexOf(file);
  return at < 0 ? 0 : at;
}

export interface StructOrigin {
  readonly decl: { readonly name: string };
  readonly classNode?: ClassDeclaration;
  readonly binding?: ReadonlyMap<string, ShaderType>;
}

const sentenceName = (id: Identifier): string => {
  const written = writtenName(id);
  return Object.hasOwn(SCALAR_AND_VEC_MAP, written) ? id.text : written;
};

export function useWrittenStructs(structs: readonly StructOrigin[]): void {
  const written = new Map<string, WrittenStruct>();
  for (const s of structs) {
    const node = s.classNode;
    if (node?.name === undefined) continue;
    const path = [node.name.text];
    const shown = [sentenceName(node.name)];
    for (let at: Node = node.parent; !isSourceFile(at); at = at.parent) {
      if (isModuleDeclaration(at)) {
        path.unshift(at.name.text);
        shown.unshift(isIdentifier(at.name) ? writtenName(at.name) : at.name.text);
      }
    }
    const args = (node.typeParameters ?? []).flatMap((p) => s.binding?.get(p.name.text) ?? []);
    const name = shown.join('.');
    if (name !== s.decl.name || args.length > 0) {
      written.set(s.decl.name, { name, args, base: path.join('_') });
    }
  }
  WRITTEN_STRUCTS = written;
}

export function classOfStruct(name: string): {
  readonly written: string;
  readonly base: string;
  readonly inNamespace: boolean;
} {
  const w = WRITTEN_STRUCTS?.get(name);
  if (w === undefined) return { written: name, base: name, inNamespace: false };
  return { written: w.name, base: w.base, inNamespace: w.name.includes('.') };
}

export function authorTypeText(t: ShaderType): string {
  switch (t.kind) {
    case 'struct': {
      const members = unionMembers(t);
      if (members !== undefined) {
        const absence = unionAbsence(t);
        return [
          ...members.map(authorTypeText),
          ...(absence & 2 ? ['null'] : []),
          ...(absence & 1 ? ['undefined'] : []),
        ].join(' | ');
      }
      const inner = optionalInner(t);
      if (inner !== undefined)
        return `${authorTypeText(inner)}${optionalAbsence(t)! & 2 ? ' | null' : ''}${optionalAbsence(t)! & 1 ? ' | undefined' : ''}`;
      const signature = functionValueSignature(t);
      if (signature !== undefined) {
        const params = [
          ...signature.params.map((p, i) =>
            signature.omittable?.[i] === true && optionalInner(p) !== undefined
              ? `p${String(i + 1)}?: ${authorTypeText(optionalInner(p)!)}`
              : `p${String(i + 1)}: ${authorTypeText(p)}`,
          ),
          ...(signature.rest === undefined ? [] : [`...rest: ${authorTypeText(signature.rest)}[]`]),
        ];
        return `(${params.join(', ')}) => ${authorTypeText(signature.ret)}`;
      }
      const written = WRITTEN_STRUCTS?.get(t.name);
      if (written !== undefined) {
        return written.args.length > 0
          ? `${written.name}<${written.args.map(authorTypeText).join(', ')}>`
          : written.name;
      }
      const cas = CAS_RESULT_STRUCTS.find((c) => c.name === t.name);
      if (cas !== undefined) {
        return `{ ${cas.fields.map((f) => `${f.name}: ${authorTypeText(f.type)}`).join('; ')} }`;
      }
      return shownShape(t.name) ?? t.name;
    }
    case 'array': {
      const record = recordOf(t);
      if (record !== undefined)
        return `Record<${recordKeyText(record)}, ${authorTypeText(t.elem)}>`;
      return t.size !== undefined
        ? `array<${authorTypeText(t.elem)}, ${t.sizeOverride ?? t.size}>`
        : `array<${authorTypeText(t.elem)}>`;
    }
    case 'atomic':
      return `atomic<${t.elem}>`;
    case 'collection':
      return t.value === undefined ? `Set<${t.key}>` : `Map<${t.key}, ${authorTypeText(t.value)}>`;
    case 'storage-texture':
      return `${STORAGE_TEXTURE_NAME[t.dim]}<"${t.format}", "${t.access}">`;
    default: {
      const keys = keysOf(t);
      return keys === undefined ? (authorTypeName(t) ?? typeKey(t)) : keyTypeText(keys);
    }
  }
}

export function writtenLine(at: SourceSpan): number {
  const isLinked = LINKED_ORIGIN?.sourceFile.fileName === at.file;
  return (isLinked ? LINKED_ORIGIN?.line(at.start) : undefined) ?? at.line;
}

export function writtenFile(node: Node): string {
  const sf = node.getSourceFile();
  if (LINKED_ORIGIN?.sourceFile !== sf) return sf.fileName;
  return LINKED_ORIGIN.written(node.getStart(sf), node.getEnd())?.file ?? sf.fileName;
}
