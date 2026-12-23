// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Node } from 'typescript/ast';
import {
  isBindingElement,
  isFunctionLike,
  isIdentifier,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { Binding } from '../../binding-model.js';
import { fileFunctionsOf, THIS_CAPTURE } from '../../context.js';
import type { LoweringScope } from '../../context.js';
import { isValueType } from '../../function-values/captured.js';
import { nodeRunTable } from '../../source-file/run-state.js';
import { functionAround } from '../closures.js';

const IMMUTABLE_HANDLES: ReadonlySet<ShaderType['kind']> = new Set([
  'texture',
  'depth-texture',
  'sampler',
  'sampler-comparison',
]);

const BUFFER_KINDS: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'vec',
  'mat',
  'struct',
  'array',
]);

export type IsShared = (name: string) => boolean;

export function sharedNamesOf(scope: LoweringScope): IsShared {
  let own: ReadonlySet<Binding> | undefined;
  const known = new Map<string, boolean>();
  const isOwn = (b: Binding): boolean => (own ??= ownBindings(scope)).has(b);
  return (name) => {
    let shared = known.get(name);
    if (shared === undefined) known.set(name, (shared = !isPrivate(name, scope, isOwn)));
    return shared;
  };
}

function isPrivate(name: string, scope: LoweringScope, isOwn: (b: Binding) => boolean): boolean {
  const b = scope.resolveIr(name);
  if (b === undefined) return false;
  switch (b.kind) {
    case 'module':
    case 'override':
      return true;
    case 'binding':
      return (
        IMMUTABLE_HANDLES.has(b.type.kind) ||
        (BUFFER_KINDS.has(b.type.kind) &&
          (b.space === 'uniform' || (b.space === 'storage' && !b.mutable)))
      );
    case 'modvar':
      return false;
    case 'param':
      return !b.mutable && (isValueType(b.type) || isOwn(b));
    case 'local':
      return b.temporary === true || isOwn(b);
  }
}

function ownBindings(scope: LoweringScope): ReadonlySet<Binding> {
  const owner = scope.owner();
  const declared = owner && fileFunctionsOf(scope.calleeTable()).declared.get(owner);
  const own = new Set<Binding>();
  for (const [key, b] of declared ?? []) {
    const constant = !b.mutable && isValueType(b.type);
    if (b.reference !== true && (constant || key === THIS_CAPTURE || !isCaptured(key))) own.add(b);
  }
  return own;
}

const CAPTURED = nodeRunTable<Node, ReadonlySet<string>>();

function isCaptured(declaration: Node): boolean {
  if (
    !isVariableDeclaration(declaration) &&
    !isParameterDeclaration(declaration) &&
    !isBindingElement(declaration)
  )
    return true;
  const { name } = declaration;
  if (name === undefined || !isIdentifier(name)) return true;
  let outer = functionAround(declaration);
  if (outer === undefined) return true;
  for (let at = functionAround(outer); at !== undefined; at = functionAround(at)) outer = at;
  let names = CAPTURED.get(outer);
  if (names === undefined) CAPTURED.set(outer, (names = namesInFunctionsOf(outer)));
  return names.has(name.text);
}

function namesInFunctionsOf(outer: Node): ReadonlySet<string> {
  const names = new Set<string>();
  const visit = (n: Node, inner: boolean): void => {
    if (inner && isIdentifier(n)) names.add(n.text);
    n.forEachChild((c) => visit(c, inner || isFunctionLike(c)));
  };
  visit(outer, false);
  return names;
}
