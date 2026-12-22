import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, PropertyDeclaration, VariableDeclaration } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from './optional.js';
import type { AbstractConst, Carried } from './abstract-const/types.js';
import { isOpenCounter, type InferredValue } from './use-inference.js';
import { nodeRunTable } from './source-file/run-state.js';

type Origins = WeakMap<object, { key: string; carried: Carried }>;
const originsByDecl = nodeRunTable<Node, Origins>();
const originsOf = (decl: Node): Origins => {
  let origins = originsByDecl.get(decl);
  if (origins === undefined) originsByDecl.set(decl, (origins = new WeakMap()));
  return origins;
};
export function inferredOrigin(value: InferredValue | undefined): Carried | undefined {
  if (value === undefined) return undefined;
  const openCounter =
    value.type === undefined && isOpenCounter(value.decl.getSourceFile(), value.decl);
  const own = value.integerResult ?? value.type;
  if (own === undefined && !openCounter) return undefined;
  const key = own === undefined ? 'i32' : typeKey(own);
  if (key !== 'i32' && key !== 'u32') return undefined;
  const cacheKey = openCounter ? 'counter' : key;
  const origins = originsOf(value.decl);
  const cached = origins.get(value.key ?? value.decl);
  if (cached !== undefined && cached.key === cacheKey) return cached.carried;
  const decl = value.decl as VariableDeclaration | PropertyDeclaration;
  const keyword: AbstractConst['keyword'] =
    value.function !== undefined
      ? 'function'
      : isPropertyDeclaration(decl)
        ? decl.modifiers?.some((m) => m.kind === SyntaxKind.StaticKeyword) === true
          ? 'static'
          : ''
        : 'let';
  const nameNode = value.function ?? decl.name;
  const info: AbstractConst = {
    name:
      value.function !== undefined
        ? value.decl.getText(value.decl.getSourceFile()).replace(/\s+/g, ' ')
        : value.name,
    value: Number.NaN,
    integerWritten: true,
    keyword,
    nameNode,
    written: value.written ?? '',
    sources: [],
    integerReads: [{ type: key, node: nameNode as Expression }],
    ...(openCounter ? { openCounter: true as const } : {}),
  };
  const carried: Carried = {
    reaches: [info],
    float: false,
    ...(keyword === 'function' || value.list !== undefined
      ? {}
      : {
          variable: {
            keyword,
            name: value.name,
            init: value.written ?? '',
            type: openCounter ? 'f32' : key,
          },
        }),
  };
  origins.set(value.key ?? value.decl, { key: cacheKey, carried });
  return carried;
}

export function carriedOf(
  carries: Carried | undefined,
  value: InferredValue | undefined,
): Carried | undefined {
  if (carries !== undefined && carries.reaches.length > 0) return carries;
  return inferredOrigin(value) ?? carries;
}
