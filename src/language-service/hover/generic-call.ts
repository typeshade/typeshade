import type {
  CallExpression,
  ClassDeclaration,
  Node,
  ParameterDeclaration,
  SignatureDeclaration,
  SourceFile,
  TypeNode,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isArrayTypeNode,
  isClassDeclaration,
  isIdentifier,
  isPropertyAccessExpression,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SymbolFlags, SymbolFormatFlags, type Signature } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ShaderType } from '../../core/ir/types.js';
import { spellTypeNode } from '../quick-info/type-node-text.js';
import type { ProgramView } from '../session/program-view.js';
import { isAmbientDeclaration } from './ambient-declarations.js';
import { resolvedDeclaration } from './call-line.js';
import { checkerTypeName } from './checker-type.js';
import { callTypesAt, isRefusedCall } from './call-types.js';
import { LITERAL, operandType } from './operand-type.js';
import { parameterText, type FormParameter } from './forms.js';
import { structNamesOf } from './program-index.js';
import { receiverTypes } from './receiver-types.js';
import { spellShaderType } from './spell-type.js';

export interface GenericCall {
  readonly declaration: SignatureDeclaration;
  readonly member: string | undefined;
  readonly generics: string;
  readonly parameters: readonly FormParameter[];
  readonly result: string;
  readonly refused: boolean;
}

export interface GenericCallContext {
  readonly view: ProgramView;
  readonly sourceFile: SourceFile;
  readonly analysis: CompileTsSourceResult;
  readonly uri: string;
  readonly tree: SourceFile;
}

type Spell = (type: ShaderType) => string;

function ownerClassOf(declaration: SignatureDeclaration): ClassDeclaration | undefined {
  const owner = declaration.parent;
  return isClassDeclaration(owner) ? owner : undefined;
}

function mentions(node: Node, name: string): boolean {
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName) && node.typeName.text === name) {
    return true;
  }
  return node.forEachChild((child) => (mentions(child, name) ? true : undefined)) === true;
}

function boundByChecker(
  view: ProgramView,
  call: CallExpression,
  signature: Signature,
  declaration: SignatureDeclaration,
  bound: Map<string, string>,
): void {
  const parameters: readonly TypeParameterDeclaration[] = declaration.typeParameters ?? [];
  if (parameters.length === 0) return;
  const inferred = view.checker.getTypeArgumentsForResolvedSignature(signature);
  parameters.forEach((parameter, i) => {
    const name = parameter.name.text;
    if (bound.has(name)) return;
    const passed = declaration.parameters.flatMap((p, at) => {
      const argument = call.arguments[at];
      const { type } = p;
      return argument !== undefined && type !== undefined && mentions(type, name)
        ? [{ argument, type }]
        : [];
    });
    const [only] = passed;
    const alone = passed.length === 1 && only !== undefined && isBare(only.type, name);
    const type = inferred[i];
    const text = alone
      ? operandType(view, only.argument)
      : type && checkerTypeName(view, type, call);
    if (text !== undefined) bound.set(name, text === LITERAL ? 'f32' : text);
  });
}

const isBare = (node: TypeNode, name: string): boolean =>
  isTypeReferenceNode(node) &&
  isIdentifier(node.typeName) &&
  node.typeName.text === name &&
  node.typeArguments === undefined;

function memberName(
  view: ProgramView,
  call: CallExpression,
  owner: ClassDeclaration,
  bound: ReadonlyMap<string, string>,
): string | undefined {
  const callee = call.expression;
  const symbol = owner.name && view.checker.getSymbolAtLocation(owner.name);
  const parameters = owner.typeParameters ?? [];
  if (!isPropertyAccessExpression(callee) || symbol === undefined || parameters.length === 0) {
    return undefined;
  }
  const qualified = view.checker.symbolToString(
    symbol,
    call.getSourceFile(),
    SymbolFlags.None,
    SymbolFormatFlags.UseOnlyExternalAliasing,
  );
  const args = parameters.map((p) => bound.get(p.name.text) ?? p.name.text);
  return `${qualified}<${args.join(', ')}>.${callee.name.text}`;
}

function boundByLowered(
  node: TypeNode,
  type: ShaderType,
  names: ReadonlySet<string>,
  bound: Map<string, string>,
  spell: Spell,
): void {
  if (isArrayTypeNode(node)) {
    if (type.kind === 'array') boundByLowered(node.elementType, type.elem, names, bound, spell);
    return;
  }
  if (!isTypeReferenceNode(node) || !isIdentifier(node.typeName)) return;
  const { text } = node.typeName;
  const [first] = node.typeArguments ?? [];
  if (first === undefined) {
    if (names.has(text) && !bound.has(text)) bound.set(text, spell(type));
    return;
  }
  if (type.kind === 'array') boundByLowered(first, type.elem, names, bound, spell);
}

export function genericCallAt(
  context: GenericCallContext,
  call: CallExpression,
): GenericCall | undefined {
  const { view, sourceFile, analysis, uri, tree } = context;
  const resolved = resolvedDeclaration(view, call);
  if (resolved === undefined || isAmbientDeclaration(resolved.declaration)) return undefined;
  const { signature, declaration } = resolved;
  const own: readonly TypeParameterDeclaration[] = declaration.typeParameters ?? [];
  const owner = ownerClassOf(declaration);
  const outer: readonly TypeParameterDeclaration[] = owner?.typeParameters ?? [];
  if (own.length + outer.length === 0) return undefined;

  const bound = new Map<string, string>();
  call.typeArguments?.forEach((argument, i) => {
    const name = own[i]?.name.text;
    if (name !== undefined) bound.set(name, spellTypeNode(argument));
  });
  if (owner !== undefined && outer.length > 0) {
    for (const [name, text] of receiverTypes(view, call, owner)) bound.set(name, text);
  }

  const struct = structNamesOf({ uri, analysis, tree }, sourceFile, view);
  const spell: Spell = (type) => spellShaderType(type, struct);
  const refused = isRefusedCall(analysis, sourceFile, uri, call);
  const types = refused ? undefined : callTypesAt(analysis, sourceFile, call);
  const names = new Set([...own, ...outer].map((p) => p.name.text));
  const written: readonly ParameterDeclaration[] = declaration.parameters;
  written.forEach((parameter, i) => {
    const lowered = types?.args[i];
    if (parameter.type !== undefined && lowered !== undefined) {
      boundByLowered(parameter.type, lowered, names, bound, spell);
    }
  });
  if (declaration.type !== undefined && types?.result !== undefined) {
    boundByLowered(declaration.type, types.result, names, bound, spell);
  }
  if (!refused) boundByChecker(view, call, signature, declaration, bound);

  const typeOf = (parameter: ParameterDeclaration, i: number): string => {
    if (parameter.type !== undefined) return spellTypeNode(parameter.type, bound);
    const lowered = types?.args[i];
    return lowered === undefined ? 'unknown' : spell(lowered);
  };
  const parameters = written.map((parameter, i): FormParameter => ({
    name: parameter.name.getText(),
    type: typeOf(parameter, i),
    rest: parameter.dotDotDotToken !== undefined,
    optional: parameter.questionToken !== undefined || parameter.initializer !== undefined,
  }));
  const result =
    declaration.type !== undefined
      ? spellTypeNode(declaration.type, bound)
      : types?.result !== undefined
        ? spell(types.result)
        : inferredResult(view, declaration, bound, call);
  const generics = own.every((p) => !bound.has(p.name.text))
    ? own.map((p) => spellTypeNode(p, bound))
    : [];
  return {
    declaration,
    member: owner && memberName(view, call, owner, bound),
    generics: generics.length === 0 ? '' : `<${generics.join(', ')}>`,
    parameters,
    result,
    refused,
  };
}

function inferredResult(
  view: ProgramView,
  declaration: SignatureDeclaration,
  bound: ReadonlyMap<string, string>,
  call: CallExpression,
): string {
  const signature = view.checker.getSignatureFromDeclaration(declaration);
  if (signature === undefined) return 'unknown';
  const type = view.checker.getReturnTypeOfSignature(signature);
  const text = checkerTypeName(view, type, call) ?? 'unknown';
  return bound.get(text) ?? text;
}

export const genericParameters = (call: GenericCall): string =>
  call.parameters.map(parameterText).join(', ');

export const genericSignature = (call: GenericCall, arrow = false): string =>
  `${call.generics}(${genericParameters(call)})${arrow ? ' =>' : ':'} ${call.result}`;
