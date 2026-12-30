import type { Declaration, Node } from 'typescript/ast';
import { isClassLikeDeclaration, isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authoredParamName } from '../lower/authored-param-name.js';
import { isCodeSignature } from '../syntax/code-signature.js';
import { declarationKey, type LoweredFunctions } from './unlowered.js';
import { ignoresObject, type Uses } from './uses.js';

const holdsObject = (type: ShaderType): boolean =>
  type.kind === 'array' ? holdsObject(type.elem) : type.kind === 'struct';

const isWrittenArray = (type: Node | undefined): boolean =>
  type !== undefined &&
  isTypeReferenceNode(type) &&
  isIdentifier(type.typeName) &&
  type.typeName.text === 'array';

function answersThroughItsIr(key: Node, copies: readonly FuncDecl[]): boolean {
  if (!isCodeSignature(key) || key.typeParameters !== undefined) return false;
  if (isClassLikeDeclaration(key.parent)) return false;
  return (
    copies.length > 0 &&
    copies.every(
      (fn) =>
        fn.params.length === key.parameters.length &&
        key.parameters.every(
          ({ name }, i) => !isIdentifier(name) || name.text === authoredParamName(fn.params[i]!),
        ) &&
        !holdsObject(fn.ret) &&
        !fn.params.some((p) => holdsObject(p.type)),
    )
  );
}

export function loweredFunctions(
  funcs: readonly FuncDecl[],
  nodes: ReadonlyMap<string, Declaration>,
  uses: ReadonlyMap<FuncDecl, Uses>,
): LoweredFunctions {
  const copiesOf = new Map<Node, FuncDecl[]>();
  for (const fn of funcs) {
    const key = declarationKey(nodes.get(fn.name));
    if (key === undefined) continue;
    const copies = copiesOf.get(key);
    if (copies === undefined) copiesOf.set(key, [fn]);
    else copies.push(fn);
  }
  return {
    holds: (key) => key !== undefined && copiesOf.has(key),
    answers: (key) => answersThroughItsIr(key, copiesOf.get(key) ?? []),
    ignoresArgument: (key, index) =>
      isCodeSignature(key) &&
      isWrittenArray(key.parameters[index]?.type) &&
      (copiesOf.get(key) ?? []).every((fn) => ignoresObject(fn, index, uses)),
  };
}
