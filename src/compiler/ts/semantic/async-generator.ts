import { SyntaxKind } from 'typescript/ast';
import type { AsteriskToken, Node, SignatureDeclaration } from 'typescript/ast';
import {
  canHaveModifiers,
  isArrowFunction,
  isClassLikeDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isPropertyDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { TS_CODES, type TsCode } from '../codes.js';
import { mixinAppliedBy } from '../mixins.js';
import { isCodeSignature } from '../syntax/code-signature.js';

export function isAsyncOrGenerator(node: SignatureDeclaration): boolean {
  return (
    (node as { asteriskToken?: AsteriskToken }).asteriskToken !== undefined ||
    (canHaveModifiers(node) &&
      (node.getModifiers()?.some((m) => m.kind === SyntaxKind.AsyncKeyword) ?? false))
  );
}

export function asyncOrGeneratorRefusal(node: Node): { message: string; code: TsCode } | undefined {
  if (!isCodeSignature(node) || !isAsyncOrGenerator(node)) return undefined;
  if (isFunctionDeclaration(node)) {
    return { message: asyncOrGeneratorMessage(node, node.name?.text), code: TS_CODES.HOST_STMT };
  }
  const member = isMethodDeclaration(node)
    ? node
    : isPropertyDeclaration(node.parent) && node.parent.initializer === node
      ? node.parent
      : undefined;
  if (member !== undefined) {
    if (!isClassLikeDeclaration(member.parent)) return undefined;
    const written = member.name.getText();
    const owner = member.parent.name?.text ?? mixinAppliedBy(member.parent, node.getSourceFile());
    return {
      message: asyncOrGeneratorMessage(node, owner === undefined ? written : `${owner}.${written}`),
      code: TS_CODES.CLASS_MEMBER,
    };
  }
  if (!isArrowFunction(node) && !isFunctionExpression(node)) return undefined;
  const named =
    (isFunctionExpression(node) ? node.name?.text : undefined) ??
    (isVariableDeclaration(node.parent) &&
    node.parent.initializer === node &&
    isIdentifier(node.parent.name)
      ? node.parent.name.text
      : undefined);
  return { message: asyncOrGeneratorMessage(node, named), code: TS_CODES.FUNCTION_SHAPE };
}

function asyncOrGeneratorMessage(node: SignatureDeclaration, name: string | undefined): string {
  const shown = name === undefined ? 'This function' : `"${name}"`;
  const isGenerator = (node as { asteriskToken?: AsteriskToken }).asteriskToken !== undefined;
  const isAsync =
    canHaveModifiers(node) &&
    (node.getModifiers()?.some((m) => m.kind === SyntaxKind.AsyncKeyword) ?? false);
  const removed = [
    ...(isAsync ? ['"async"'] : []),
    ...(isGenerator ? ['the "*"'] : []),
    ...(isAsync && !isGenerator ? ['each "await"'] : []),
  ];
  const wrapped = wrappedReturn(node);
  if (wrapped === null) removed.push('its return type');
  const steps = [
    `Remove ${removed.slice(0, -1).join(', ')}${removed.length > 1 ? ' and ' : ''}${removed.at(-1)!}`,
    ...(typeof wrapped === 'string' ? [`write its return type as ${wrapped}`] : []),
    ...(isGenerator ? ['return one value'] : []),
  ];
  const remedy =
    steps.length === 1
      ? steps[0]!
      : steps.length === 2 && removed.length === 1
        ? `${steps[0]!} and ${steps[1]!}`
        : `${steps.slice(0, -1).join(', ')}, and ${steps.at(-1)!}`;
  const reason = isAsync ? 'there is no event loop to wait on' : 'nothing suspends it at a "yield"';
  const what = isAsync ? (isGenerator ? 'an async generator' : 'async') : 'a generator';
  return `${shown} is ${what}, and a shader function runs to completion in one call: ${reason}. ${remedy}.`;
}

const RETURN_WRAPPERS: ReadonlySet<string> = new Set([
  'Promise',
  'PromiseLike',
  'Generator',
  'Iterator',
  'Iterable',
  'IterableIterator',
  'AsyncGenerator',
  'AsyncIterator',
  'AsyncIterable',
  'AsyncIterableIterator',
]);

function wrappedReturn(node: SignatureDeclaration): string | null | undefined {
  const type = node.type;
  if (type === undefined || !isTypeReferenceNode(type) || !isIdentifier(type.typeName)) {
    return undefined;
  }
  if (!RETURN_WRAPPERS.has(type.typeName.text)) return undefined;
  return type.typeArguments?.[0]?.getText() ?? null;
}
