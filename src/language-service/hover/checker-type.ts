import type { Node } from 'typescript/ast';
import { TypeFlags, type LiteralType, type Type, type TypeReference } from 'typescript/sync';
import type { ShaderType } from '../../core/ir/types.js';
import { gpuShapeKeysOfType, vectorOfShape } from '../diagnostics/gpu-shape.js';
import type { ProgramView } from '../session/program-view.js';
import { spelledType } from './call-line.js';
import { spellShaderType } from './spell-type.js';

const MATRIX = /^matTag:readonly \["f32", (\d), (\d)\]$/;

const UNKNOWN = TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never;

export function checkerTypeName(view: ProgramView, type: Type, at: Node): string | undefined {
  if ((type.flags & UNKNOWN) !== 0) return undefined;
  if ((type.flags & TypeFlags.TypeParameter) !== 0) return type.getSymbol()?.name;
  const base = view.checker.getBaseTypeOfLiteralType(type);
  if ((base.flags & (TypeFlags.NumberLike | TypeFlags.StringLike)) !== 0) return undefined;
  if ((base.flags & TypeFlags.BooleanLike) !== 0) return 'bool';
  const branded = brandedName(view, base, at);
  if (branded !== undefined) return branded;
  const alias = base.getAliasSymbol();
  if (alias !== undefined) {
    const args = base.getAliasTypeArguments();
    return args.length === 0 ? alias.name : appliedName(view, alias.name, args, at);
  }
  if (base.isTypeReference()) {
    const name = base.getSymbol()?.name;
    const args = view.checker.getTypeArguments(base as TypeReference);
    if (args.length > 0) {
      return name === undefined
        ? undefined
        : appliedName(view, name === 'Array' ? 'array' : name, args, at);
    }
  }
  if (base.isUnionType()) {
    const members = base.getTypes().map((member) => checkerTypeName(view, member, at));
    return members.includes(undefined) ? undefined : [...new Set(members)].join(' | ');
  }
  const symbol = base.getSymbol();
  return symbol === undefined || symbol.name.startsWith('__')
    ? undefined
    : spelledType(view, base, at);
}

function brandedName(view: ProgramView, type: Type, at: Node): string | undefined {
  const [key, ...more] = gpuShapeKeysOfType(view.checker, type, at);
  if (key === undefined || more.length > 0) return undefined;
  const vector = vectorOfShape(key);
  if (vector !== undefined) {
    return spellShaderType(vectorType(vector.width, vector.elem));
  }
  const [, cols, rows] = MATRIX.exec(key) ?? [];
  if (cols === undefined) return undefined;
  return spellShaderType({
    kind: 'mat',
    cols: Number(cols) as 2 | 3 | 4,
    rows: Number(rows) as 2 | 3 | 4,
    elem: 'f32',
  });
}

function vectorType(width: number, elem: string): ShaderType {
  const n = width as 2 | 3 | 4;
  return elem === 'f64'
    ? { kind: 'vec64', n }
    : { kind: 'vec', n, elem: elem as 'f32' | 'i32' | 'u32' | 'bool' };
}

function appliedName(
  view: ProgramView,
  name: string,
  args: readonly Type[],
  at: Node,
): string | undefined {
  const written = args.map((arg, i) => {
    if (name !== 'array' || i === 0) return checkerTypeName(view, arg, at);
    return (arg.flags & TypeFlags.NumberLiteral) !== 0 ? String((arg as LiteralType).value) : '';
  });
  if (written.includes(undefined)) return undefined;
  return `${name}<${written.filter((text) => text !== '').join(', ')}>`;
}
