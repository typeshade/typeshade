import type { Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isBindingElement,
  isClassElement,
  isIdentifier,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isTypeElement,
} from 'typescript/ast/is';
import { builtinValueNames } from '../builtin-names.js';
import { programFileOf, writtenName } from '../written-context.js';

const DECLARED_BESIDE_BUILTINS: readonly string[] = [
  'f32Tag',
  'i32Tag',
  'u32Tag',
  'f64Tag',
  'vecTag',
  'vec64Tag',
  'matTag',
  'arrayTag',
  'atomicTag',
  'textureTag',
  'samplerTag',
  'storageTextureTag',
  'depthTextureTag',
  'samplerComparisonTag',
  'uniform',
  'storage',
  'discard',
  'builtin',
  'location',
  'interpolate',
  'invariant',
  'blend_src',
  'pure',
  'vertex',
  'fragment',
  'compute',
  'workgroup_size',
  'Array',
  'Float32Array',
  'Symbol',
];

export const isOwn = (node: Node | undefined): boolean =>
  node === undefined || programFileOf(node) === 0;

function isMemberName(id: Identifier): boolean {
  const { parent } = id;
  if (isBindingElement(parent)) return parent.propertyName === id;
  return (
    (isPropertyAccessExpression(parent) ||
      isPropertyAssignment(parent) ||
      isClassElement(parent) ||
      isTypeElement(parent)) &&
    (parent as { readonly name?: Node }).name === id
  );
}

function identifiersOf(sourceFile: SourceFile): Set<string> {
  const found = new Set<string>();
  const visit = (node: Node): void => {
    if (isIdentifier(node) && !isMemberName(node)) found.add(node.text).add(writtenName(node));
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

interface TakenNames {
  take(name: string, variable: string): boolean;
}

export function createTakenNames(sourceFile: SourceFile, emitted: Iterable<string>): TakenNames {
  const suggested = new Map<string, string>();
  let held: ReadonlySet<string> | undefined;
  return {
    take(name, variable) {
      held ??= new Set([
        ...identifiersOf(sourceFile),
        ...emitted,
        ...builtinValueNames(),
        ...DECLARED_BESIDE_BUILTINS,
      ]);
      const holder = suggested.get(name);
      if (held.has(name) || (holder !== undefined && holder !== variable)) return false;
      suggested.set(name, variable);
      return true;
    },
  };
}
