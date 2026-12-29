import type { Identifier, Node } from 'typescript/ast';
import { isBindingElement, isVariableDeclaration } from 'typescript/ast/is';
import { libraryNameSentence } from './type-map.js';
import { declarationOf, functionAround } from './lower/closures.js';
import { holdsAValue } from './lower/expression-call/not-a-function.js';
import { callsAliasEarly } from './lower/local-functions/generic-alias.js';
import { notAValueSentence } from './lower/new-target.js';
import { namesInScope, unknownNameSentence, type NameScopes } from './unknown-names.js';
import { builtinValueNames } from './builtin-names.js';
import { builtinCalleeNames } from './builtin-names.js';
import { writtenName } from './written-context.js';

export const readEarlySentence = (name: string): string =>
  `"${name}" is read before its declaration. Declare it above this line.`;

export const valueScopes = (node: Node): NameScopes => [
  ...namesInScope(node, 'value'),
  builtinValueNames(),
];

function destructuredSentence(node: Identifier): string | undefined {
  const declared = declarationOf(node);
  if (declared === undefined || !isBindingElement(declared)) return undefined;
  if (functionAround(declared) !== undefined || declared.getStart() > node.getStart()) {
    return undefined;
  }
  const name = writtenName(node);
  return (
    `"${name}" is declared by a destructuring outside a function, which is not supported yet. ` +
    `Give it a declaration of its own, "const ${name} = ...".`
  );
}

export function unknownValueSentence(node: Identifier): string | undefined {
  const library =
    declarationOf(node) === undefined ? libraryNameSentence(node.text, 'value') : undefined;
  if (library !== undefined) return library;
  const what = notAValueSentence(node, node.getSourceFile());
  if (what === null) return undefined;
  const destructured = destructuredSentence(node);
  if (destructured !== undefined) return destructured;
  return what ?? unknownIdentifierSentence(node, `Unknown identifier "${node.text}".`);
}

export function unknownIdentifierSentence(node: Identifier, mistake: string): string {
  const declared = declarationOf(node);
  if (declared === undefined) return unknownNameSentence(mistake, node.text, valueScopes(node));
  if (
    (isVariableDeclaration(declared) || isBindingElement(declared)) &&
    declared.getStart() > node.getStart()
  ) {
    return readEarlySentence(node.text);
  }
  return mistake;
}

export const calleeScopes = (callee: Node): NameScopes => [
  ...namesInScope(callee, 'callee'),
  builtinCalleeNames(),
];

function uncallableSentence(callee: Identifier): string {
  const name = writtenName(callee);
  const mistake = `"${name}" is not a function that can be called here.`;
  const hidesAFunction =
    builtinCalleeNames().includes(name) ||
    namesInScope(callee, 'callee').some((names) => names.includes(callee.text));
  return hidesAFunction
    ? `${mistake} Give the declaration another name to call the "${name}" that it hides.`
    : (destructuredSentence(callee) ?? mistake);
}

export function unknownFunctionSentence(callee: Identifier): string {
  const what = notAValueSentence(callee, callee.getSourceFile());
  const declared = declarationOf(callee);
  if (typeof what === 'string' && declared !== undefined) return what;
  if (declared !== undefined && (holdsAValue(declared) || callsAliasEarly(callee, declared)))
    return uncallableSentence(callee);
  if (callee.text === 'discard') {
    return `"discard" is a statement, not a function. Write it without the parentheses: "discard;".`;
  }
  const predicate = numberPredicateSentence(callee.text);
  if (predicate !== undefined) return predicate;
  if (typeof what === 'string') return what;
  const library = declared === undefined ? libraryNameSentence(callee.text, 'callee') : undefined;
  if (library !== undefined) return library;
  return unknownNameSentence(
    `Unknown function "${callee.text}".`,
    callee.text,
    calleeScopes(callee),
    'Declare it in this file, or import it from another shader module.',
  );
}

export function numberPredicateSentence(name: string, shown = name): string | undefined {
  if (name !== 'isFinite' && name !== 'isNaN') return undefined;
  const test =
    name === 'isFinite'
      ? '(bitcast<u32>(x) & u32(0x7f800000)) != u32(0x7f800000)'
      : '(bitcast<u32>(x) & u32(0x7fffffff)) > u32(0x7f800000)';
  return (
    `"${shown}" is an ECMAScript number predicate, not a shader function. ` +
    `For an f32 value x, test its bits with "${test}". ` +
    `This inspects the stored value; it does not make GPU arithmetic preserve NaNs or infinities.`
  );
}
