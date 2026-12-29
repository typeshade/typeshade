import type { Expression, ParameterDeclaration, SignatureDeclaration } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { typeSuffix } from '../../generics.js';
import {
  copyTagOf,
  implicitParameterName,
  implicitParameterNames,
  isImplicitParameter,
  openWidthName,
  widthsOfImplicitParameters,
} from '../../implicit-parameters.js';
import { typesKey } from './copy-key.js';
import { markBodyDecided } from '../function-signature/body-decided.js';

export interface WidthCopy {
  readonly bound: ReadonlyMap<string, ShaderType>;
  readonly tag: string | undefined;
  readonly suffix: string;
  readonly key: string;
}

export function widthCopyFor(
  node: SignatureDeclaration,
  args: readonly Expression[],
  argTypes: readonly (ShaderType | undefined)[],
): WidthCopy {
  const bound = new Map<string, ShaderType>();
  widthsOfImplicitParameters(node, args, argTypes, bound);
  const types = implicitParameterNames(node).map((name) => bound.get(name)!);
  return {
    bound,
    tag: copyTagOf(bound),
    suffix: types.map(typeSuffix).join('_'),
    key: typesKey(types),
  };
}

export function withWidths(
  params: readonly FuncDecl['params'][number][],
  declared: readonly ParameterDeclaration[],
  bound: ReadonlyMap<string, ShaderType>,
): FuncDecl['params'] {
  return params.map((p, i) => {
    const d = declared[i];
    if (d === undefined || !isImplicitParameter(d)) return { ...p };
    const name = implicitParameterName(d);
    const copy = { ...p, type: bound.get(name) ?? p.type };
    if (bound.has(openWidthName(name))) markBodyDecided(copy);
    return copy;
  });
}
