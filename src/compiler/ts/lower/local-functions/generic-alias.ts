// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { NodeFlags } from 'typescript/ast';
import type {
  Identifier,
  Node,
  PropertyAccessExpression,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { nameTheGeneric } from '../../context/generic-names.js';
import type { FileFunctions } from '../../file-functions.js';
import { referenceFromAnywhere } from '../../function-constants/reference.js';
import { writtenUnder } from '../../syntax/written-under.js';
import { functionAround, variableRead } from '../closures.js';
import { aliasAt, bindLocal } from './block-names.js';
import { localFunctionOf, type LocalFunctionDecl, type LocalFunctionNode } from './model.js';
import { contractTypeOf } from './typed-signature.js';

type GenericNamed =
  | { readonly at: 'file'; readonly emitted: string }
  | { readonly at: 'function'; readonly name: Identifier; readonly node: LocalFunctionNode };

function nameHeld(decl: VariableDeclaration): Identifier | PropertyAccessExpression | undefined {
  const list = decl.parent;
  if (decl.initializer === undefined || !isIdentifier(decl.name)) return undefined;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return undefined;
  const at = writtenUnder(decl.initializer);
  if (!isIdentifier(at) && !isPropertyAccessExpression(at)) return undefined;
  return contractTypeOf(decl) === undefined ? at : undefined;
}

function genericNamedBy(decl: Node, seen: ReadonlySet<Node>): GenericNamed | undefined {
  if (!isVariableDeclaration(decl) || seen.has(decl)) return undefined;
  const at = nameHeld(decl);
  if (at === undefined) return undefined;
  const read = isIdentifier(at) ? variableRead(at) : undefined;
  if (read === undefined || functionAround(read) === undefined) {
    const found = referenceFromAnywhere(at, decl);
    return found?.generic === true ? { at: 'file', emitted: found.emitted } : undefined;
  }
  if (!isVariableDeclaration(read) && !isFunctionDeclaration(read)) return undefined;
  const node = localFunctionOf(read);
  if (node === undefined) {
    const further = genericNamedBy(read, new Set([...seen, decl]));
    return further?.at === 'function' ? { ...further, name: at as Identifier } : further;
  }
  const isTyped = isVariableDeclaration(read) && contractTypeOf(read) !== undefined;
  return node.typeParameters === undefined || isTyped
    ? undefined
    : { at: 'function', name: at as Identifier, node };
}

export const namesAGeneric = (decl: Node): boolean => genericNamedBy(decl, new Set()) !== undefined;

export const callsAliasEarly = (callee: Identifier, decl: Node): boolean =>
  callee.pos < decl.end && functionAround(callee) === functionAround(decl) && namesAGeneric(decl);

export function localGenericNamed(decl: Node): LocalFunctionNode | undefined {
  const named = genericNamedBy(decl, new Set());
  return named?.at === 'function' ? named.node : undefined;
}

export function withGenericAliases(
  names: Map<string, string>,
  decls: readonly LocalFunctionDecl[],
  file: FileFunctions,
): Map<string, string> {
  for (const decl of decls) {
    if (functionAround(decl) === undefined) continue;
    const named = genericNamedBy(decl, new Set());
    if (named === undefined) continue;
    const emitted = named.at === 'file' ? named.emitted : aliasAt(names, decl).get(named.name.text);
    if (emitted === undefined) continue;
    const localName = (decl.name as Identifier).text;
    const name = `${localName} of ${emitted}`;
    nameTheGeneric(file, name, file.genericAliases.get(emitted) ?? emitted);
    bindLocal(names, { decl, localName, stub: { name } });
  }
  return names;
}
