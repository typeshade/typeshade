import ts from 'typescript';
import { libraryNameSentence } from './type-map.js';
import { declarationOf } from './lower/closures.js';
import { notAValueSentence } from './lower/new-target.js';
import { namesInScope, unknownNameSentence, type NameScopes } from './unknown-names.js';
import { builtinValueNames } from './builtin-names.js';
import { builtinCalleeNames } from './builtin-names.js';

/** The candidates for a misspelled value where `node` is written: the names in scope there,
 *  innermost first, then the builtins. */
export const valueScopes = (node: ts.Node): NameScopes => [
  ...namesInScope(node, 'value'),
  builtinValueNames(),
];

/** The sentence for a value read that names no binding: what a name the library declares is
 *  where the file declares nothing of it (`Number`, `Math`), what a name the file declares is
 *  when it is an enum, a namespace, a class or a type ({@link notAValueSentence}), else {@link
 *  unknownIdentifierSentence}'s (Rule 2.1, Rule 12.1). Undefined where the declaration's own
 *  refusal already said it: an enum inside a namespace (Rule 12.4). */
export function unknownValueSentence(node: ts.Identifier): string | undefined {
  const library =
    declarationOf(node) === undefined ? libraryNameSentence(node.text, 'value') : undefined;
  if (library !== undefined) return library;
  const what = notAValueSentence(node, node.getSourceFile());
  // Null: the declaration's own refusal is the one diagnostic (Rule 12.4).
  if (what === null) return undefined;
  return what ?? unknownIdentifierSentence(node, `Unknown identifier "${node.text}".`);
}

/**
 * The sentence for an identifier that names no binding, `mistake` followed by its remedy
 * (Rule 12.1): TypeShade's spelling of a GLSL or HLSL name, or the name in scope a misspelled
 * one is spelled like. A name the file declares is not misspelled, and a spelling guess would
 * send the author to another name: when its declaration is further down the same scope, the
 * mistake is the order, which is TypeScript's TS2448 too, and the sentence says so.
 */
export function unknownIdentifierSentence(node: ts.Identifier, mistake: string): string {
  const declared = declarationOf(node);
  if (declared === undefined) return unknownNameSentence(mistake, node.text, valueScopes(node));
  if (
    (ts.isVariableDeclaration(declared) || ts.isBindingElement(declared)) &&
    declared.getStart() > node.getStart()
  ) {
    return `"${node.text}" is read before its declaration. Declare it above this line.`;
  }
  return mistake;
}

/** The candidates for a misspelled callee: the functions in scope where it is written,
 *  innermost first, then the builtins. */
export const calleeScopes = (callee: ts.Node): NameScopes => [
  ...namesInScope(callee, 'callee'),
  builtinCalleeNames(),
];

/** The sentence for a call of `callee` that names nothing callable: TypeShade's spelling of a
 *  GLSL or HLSL name, the function a misspelled one is spelled like, or the declaration it
 *  needs. `discard` is a statement, which a call of it is not, and a name the library declares
 *  for TypeScript's own use (`Number`, `Math`) says what it is, where the file declares nothing
 *  of it. */
export function unknownFunctionSentence(callee: ts.Identifier): string {
  if (callee.text === 'discard') {
    return `"discard" is a statement, not a function. Write it without the parentheses: "discard;".`;
  }
  const predicate = numberPredicateSentence(callee.text);
  if (predicate !== undefined) return predicate;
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

/** ECMAScript number predicates have no shader spelling; test stored f32 bits explicitly. */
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
