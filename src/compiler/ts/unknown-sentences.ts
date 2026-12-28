import type { Identifier, Node } from 'typescript/ast';
import { isBindingElement, isVariableDeclaration } from 'typescript/ast/is';
import { libraryNameSentence } from './type-map.js';
import { declarationOf, functionAround } from './lower/closures.js';
import { notAValueSentence } from './lower/new-target.js';
import { namesInScope, unknownNameSentence, type NameScopes } from './unknown-names.js';
import { builtinValueNames } from './builtin-names.js';
import { builtinCalleeNames } from './builtin-names.js';
import { writtenName } from './written-context.js';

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
    return `"${node.text}" is read before its declaration. Declare it above this line.`;
  }
  return mistake;
}

export const calleeScopes = (callee: Node): NameScopes => [
  ...namesInScope(callee, 'callee'),
  builtinCalleeNames(),
];

export function unknownFunctionSentence(callee: Identifier): string {
  const destructured = destructuredSentence(callee);
  if (destructured !== undefined) return destructured;
  const what = notAValueSentence(callee, callee.getSourceFile());
  if (typeof what === 'string' && declarationOf(callee) !== undefined) return what;
  if (callee.text === 'discard') {
    return `"discard" is a statement, not a function. Write it without the parentheses: "discard;".`;
  }
  const predicate = numberPredicateSentence(callee.text);
  if (predicate !== undefined) return predicate;
  if (typeof what === 'string') return what;
  const library =
    declarationOf(callee) === undefined ? libraryNameSentence(callee.text, 'callee') : undefined;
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
