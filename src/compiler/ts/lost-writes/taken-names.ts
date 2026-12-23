import type { Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isBindingElement,
  isClassDeclaration,
  isClassElement,
  isEnumDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isTypeAliasDeclaration,
  isTypeElement,
} from 'typescript/ast/is';
import { builtinValueNames } from '../builtin-names.js';
import { programFileOf } from '../written-context.js';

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
    if (isIdentifier(node) && !isMemberName(node)) found.add(node.text);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

const typesOf = (sourceFile: SourceFile): Set<string> =>
  new Set(
    sourceFile.statements.flatMap((st) =>
      (isClassDeclaration(st) ||
        isInterfaceDeclaration(st) ||
        isTypeAliasDeclaration(st) ||
        isEnumDeclaration(st) ||
        isModuleDeclaration(st)) &&
      st.name !== undefined &&
      isIdentifier(st.name) &&
      isOwn(st)
        ? [st.name.text]
        : [],
    ),
  );

interface TakenNames {
  ofTypes(): ReadonlySet<string>;
  take(name: string, variable: string): boolean;
}

export function createTakenNames(sourceFile: SourceFile, emitted: Iterable<string>): TakenNames {
  const suggested = new Map<string, string>();
  let types: ReadonlySet<string> | undefined;
  let held: ReadonlySet<string> | undefined;
  return {
    ofTypes: () => (types ??= typesOf(sourceFile)),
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
