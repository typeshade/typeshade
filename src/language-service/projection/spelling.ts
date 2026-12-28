import type { Expression, Node } from 'typescript/ast';
import type { ShaderType } from '../../core/ir/types.js';
import { authorTypeText } from '../../compiler/ts/context.js';
import { optionalInner } from '../../compiler/ts/optional.js';
import { isArrayConstructorExpression } from '../../compiler/ts/lower/array-constructor/form.js';
import { linkedCompileOf } from '../../compiler/ts/source-file.js';
import { LIBRARY_SCOPE } from '../../compiler/ts/type-map/library-scope.js';
import type { WrittenAnalysis } from './written-analysis.js';

export interface TypeSpelling {
  library(name: string): string;
  ambient(type: ShaderType): string | undefined;
  member(type: ShaderType): string | undefined;
  sizedArray(type: ShaderType | undefined, field: Node | undefined): string | undefined;
  author(type: ShaderType): string;
}

function writtenStructs(compiled: WrittenAnalysis): ReadonlyMap<string, string> {
  const linked = linkedCompileOf(compiled.result);
  const written = new Map<string, string>();
  for (const { kind, name, start, length } of linked?.symbols ?? []) {
    const at = kind === 'struct' ? linked!.linked.map(start, start + length) : undefined;
    if (at !== undefined) written.set(name, at.file.sourceFile.text.slice(at.start, at.end));
  }
  return written;
}

export function typeSpelling(compiled: WrittenAnalysis, hidden: ReadonlySet<string>): TypeSpelling {
  const library = (name: string): string => (hidden.has(name) ? `${LIBRARY_SCOPE}.${name}` : name);
  let structs: ReadonlyMap<string, string> | undefined;

  const ambient = (type: ShaderType): string | undefined => {
    if (type.kind === 'vec') {
      const suffix = { f32: '', i32: 'i', u32: 'u', bool: 'b' }[type.elem as string];
      return suffix === undefined ? undefined : library(`vec${type.n}${suffix}`);
    }
    if (type.kind === 'vec64') return library(`vec${type.n}f64`);
    if (type.kind === 'mat') {
      const name = library(`mat${type.cols}x${type.rows}`);
      return type.elem === 'f64' ? `${name}<${library('f64')}>` : name;
    }
    return undefined;
  };
  const member = (type: ShaderType): string | undefined => {
    if (type.kind === 'scalar') return type.scalar === 'bool' ? undefined : library(type.scalar);
    if (type.kind === 'f64') return library('f64');
    const inner = optionalInner(type);
    if (inner !== undefined) {
      const spelled = member(inner);
      return spelled === undefined ? undefined : `${spelled} | undefined`;
    }
    return ambient(type);
  };
  const author = (type: ShaderType): string => {
    if (hidden.size === 0) return authorTypeText(type);
    if (type.kind === 'array') {
      const size = type.size === undefined ? '' : `, ${String(type.sizeOverride ?? type.size)}`;
      return `${library('array')}<${author(type.elem)}${size}>`;
    }
    if (type.kind === 'struct' && optionalInner(type) === undefined) {
      structs ??= writtenStructs(compiled);
      return structs.get(type.name) ?? authorTypeText(type);
    }
    if (type.kind === 'scalar') return library(type.scalar);
    return member(type) ?? authorTypeText(type);
  };
  return {
    library,
    ambient,
    member,
    author,
    sizedArray(type, field) {
      if (type?.kind !== 'array' || type.size === undefined) return undefined;
      const initializer = (field as { readonly initializer?: Expression } | undefined)?.initializer;
      if (
        field !== undefined &&
        (initializer === undefined || !isArrayConstructorExpression(initializer))
      )
        return undefined;
      const element = ambient(type.elem) ?? author(type.elem);
      return `${library('array')}<${element}, ${String(type.size)}>`;
    },
  };
}
