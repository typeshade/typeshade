// Implements: Rule 6.2, a write to a binding whose value type is readonly (docs/language-design.md; traced in reqs/).
import type {
  CallExpression,
  Expression,
  Node,
  PropertyAccessExpression,
  SourceFile,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import {
  isArrayTypeNode,
  isCallExpression,
  isClassDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isNonNullExpression,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSourceFile,
  isTypeReferenceNode,
  isVariableStatement,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { writeRules, type Binding, type LoweringScope } from '../context.js';
import { aliasTargetsOf } from '../type-map.js';
import { isReadonlyArrayOperator, isReadonlyArrayReference } from '../type-map/readonly-array.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { isCodeSignature } from '../syntax/code-signature.js';

interface ReadonlyPromise {
  readonly written: string;
  readonly writable?: string | undefined;
}

export const READONLY_WRITE_PREFIX = 'Cannot write to "';

const MUTATING_METHODS: ReadonlySet<string> = new Set([
  'push',
  'fill',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'copyWithin',
]);

function unparenthesized(type: TypeNode): TypeNode {
  return isParenthesizedTypeNode(type) ? unparenthesized(type.type) : type;
}

function promiseOf(
  type: TypeNode,
  sourceFile: SourceFile,
  followed: ReadonlySet<string> = new Set(),
): ReadonlyPromise | undefined {
  const at = unparenthesized(type);
  if (isReadonlyArrayOperator(at)) {
    return { written: at.getText(sourceFile), writable: at.type.getText(sourceFile) };
  }
  if (isReadonlyArrayReference(at)) {
    const elem = at.typeArguments![0]!.getText(sourceFile);
    return { written: at.getText(sourceFile), writable: `Array<${elem}>` };
  }
  const alias = aliasedType(at, sourceFile, followed);
  if (alias === undefined) return undefined;
  return promiseOf(alias.target, sourceFile, alias.followed) && { written: alias.name };
}

function aliasedType(
  type: TypeNode,
  sourceFile: SourceFile,
  followed: ReadonlySet<string>,
): { name: string; target: TypeNode; followed: ReadonlySet<string> } | undefined {
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return undefined;
  const name = type.typeName.text;
  const target = aliasTargetsOf(sourceFile).get(name);
  if (target === undefined || followed.has(name)) return undefined;
  return { name, target, followed: new Set([...followed, name]) };
}

function fieldType(owner: TypeNode, field: string, sourceFile: SourceFile): TypeNode | undefined {
  const at = unparenthesized(owner);
  const alias = aliasedType(at, sourceFile, new Set());
  if (alias !== undefined) return fieldType(alias.target, field, sourceFile);
  if (!isTypeReferenceNode(at) || !isIdentifier(at.typeName)) return undefined;
  const name = at.typeName.text;
  for (const st of sourceFile.statements) {
    if (!isClassDeclaration(st) && !isInterfaceDeclaration(st)) continue;
    if (st.name?.text !== name) continue;
    for (const member of st.members) {
      if (!isPropertyDeclaration(member) && !isPropertySignatureDeclaration(member)) continue;
      if (isIdentifier(member.name) && member.name.text === field) return member.type;
    }
  }
  return undefined;
}

function elementTypeOf(type: TypeNode): TypeNode | undefined {
  const at = unparenthesized(type);
  if (isArrayTypeNode(at)) return at.elementType;
  if (isReadonlyArrayOperator(at)) return at.type.elementType;
  if (isTypeReferenceNode(at) && isIdentifier(at.typeName)) {
    const name = at.typeName.text;
    if (name === 'array' || name === 'Array' || name === 'ReadonlyArray') {
      return at.typeArguments?.[0];
    }
  }
  return undefined;
}

function declaredParamType(name: string, at: Node): TypeNode | undefined {
  for (let node: Node = at; !isSourceFile(node); node = node.parent) {
    if (!isCodeSignature(node)) continue;
    const declared = node.parameters.find((p) => isIdentifier(p.name) && p.name.text === name);
    if (declared !== undefined) return declared.type;
  }
  return undefined;
}

function bindingDeclaration(
  name: string,
  sourceFile: SourceFile,
): TypeReferenceNode | CallExpression | undefined {
  for (const st of sourceFile.statements) {
    if (!isVariableStatement(st)) continue;
    for (const decl of st.declarationList.declarations) {
      if (!isIdentifier(decl.name) || decl.name.text !== name) continue;
      if (decl.type !== undefined && isTypeReferenceNode(decl.type)) return decl.type;
      if (decl.initializer !== undefined && isCallExpression(decl.initializer)) {
        return decl.initializer;
      }
    }
  }
  return undefined;
}

function rootTypeOf(binding: Binding, at: Node, sourceFile: SourceFile) {
  if (binding.kind === 'param') return declaredParamType(binding.name, at);
  if (binding.kind !== 'binding') return undefined;
  return bindingDeclaration(binding.name, sourceFile)?.typeArguments?.[0];
}

function writableLine(
  binding: Binding,
  writable: string,
  sourceFile: SourceFile,
): string | undefined {
  if (binding.kind !== 'binding') return writable;
  if (binding.space !== 'storage') return undefined;
  const declared = bindingDeclaration(binding.name, sourceFile);
  const type = `storage<${writable}>`;
  if (declared === undefined || !isCallExpression(declared)) {
    return `declare const ${binding.name}: ${type}`;
  }
  const args = declared.arguments.map((a) => a.getText(sourceFile)).join(', ');
  return `const ${binding.name} = ${type}(${args})`;
}

function stepsOf(place: Expression): { root: Expression; steps: Expression[] } {
  const steps: Expression[] = [];
  let at = place;
  for (;;) {
    if (isParenthesizedExpression(at) || isNonNullExpression(at)) {
      at = at.expression;
    } else if (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
      steps.unshift(at);
      at = at.expression;
    } else {
      return { root: at, steps };
    }
  }
}

function readonlyAlong(
  place: Expression,
  binding: Binding,
  sourceFile: SourceFile,
  placeItself: boolean,
): string | undefined {
  const { root, steps } = stepsOf(place);
  let type = rootTypeOf(binding, place, sourceFile);
  let reached = root;
  for (let i = 0; type !== undefined; i++) {
    const promise = i < steps.length || placeItself ? promiseOf(type, sourceFile) : undefined;
    if (promise !== undefined) {
      const writable =
        promise.writable === undefined || i > 0
          ? promise.writable
          : writableLine(binding, promise.writable, sourceFile);
      return readonlyWriteSentence(reached, { ...promise, writable }, sourceFile);
    }
    const step = steps[i];
    if (step === undefined) return undefined;
    type = isPropertyAccessExpression(step)
      ? fieldType(type, step.name.text, sourceFile)
      : elementTypeOf(type);
    reached = step;
  }
  return undefined;
}

function readonlyWriteSentence(
  reached: Expression,
  promise: ReadonlyPromise,
  sourceFile: SourceFile,
): string {
  const remedy =
    promise.writable === undefined ? '' : ` Write "${promise.writable}" to write to it.`;
  return (
    `${READONLY_WRITE_PREFIX}${reached.getText(sourceFile)}" — its type ` +
    `"${promise.written}" promises that nothing writes it.${remedy}`
  );
}

export function readonlyWriteThrough(
  place: Expression,
  binding: Binding,
  sourceFile: SourceFile,
): string | undefined {
  return readonlyAlong(place, writeRules(binding), sourceFile, false);
}

export function refusesReadonlyMutatorCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!MUTATING_METHODS.has(callee.name.text)) return false;
  const { root } = stepsOf(callee.expression);
  if (!isIdentifier(root)) return false;
  const binding = scope.resolve(root.text);
  if (binding === undefined) return false;
  const said = readonlyAlong(callee.expression, writeRules(binding), sourceFile, true);
  if (said === undefined) return false;
  diagnostics.push(makeDiagnostic(sourceFile, node, said, TS_CODES.CONST_ASSIGN));
  return true;
}
