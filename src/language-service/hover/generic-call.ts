import type {
  CallExpression,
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
import { ObjectFlags, TypeFlags, type Type, type TypeReference } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ShaderType } from '../../core/ir/types.js';
import { spellTypeNode } from '../quick-info/type-node-text.js';
import type { ProgramView } from '../session/program-view.js';
import { isAmbientDeclaration } from './ambient-declarations.js';
import { resolvedDeclaration, spelledType } from './call-line.js';
import { callTypesAt, isRefusedCall } from './call-types.js';
import { parameterText, type FormParameter } from './forms.js';
import { structNamesOf } from './program-index.js';
import { spellShaderType } from './spell-type.js';

export interface GenericCall {
  readonly declaration: SignatureDeclaration;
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

function classParametersOf(declaration: SignatureDeclaration): readonly TypeParameterDeclaration[] {
  const owner = declaration.parent;
  return isClassDeclaration(owner) ? (owner.typeParameters ?? []) : [];
}

function boundByReceiver(
  view: ProgramView,
  call: CallExpression,
  parameters: readonly TypeParameterDeclaration[],
  bound: Map<string, string>,
): void {
  const callee = call.expression;
  if (parameters.length === 0 || !isPropertyAccessExpression(callee)) return;
  const { checker } = view;
  const receiver = checker.getTypeAtLocation(callee.expression);
  if (((receiver as TypeReference).objectFlags & ObjectFlags.Reference) === 0) return;
  checker.getTypeArguments(receiver as TypeReference).forEach((type: Type, i) => {
    const name = parameters[i]?.name.text;
    const unknown = TypeFlags.NumberLike | TypeFlags.BooleanLike;
    if (name !== undefined && (type.flags & unknown) === 0) {
      bound.set(name, spelledType(view, type, call));
    }
  });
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
  const { declaration } = resolved;
  const own: readonly TypeParameterDeclaration[] = declaration.typeParameters ?? [];
  const outer = classParametersOf(declaration);
  if (own.length + outer.length === 0) return undefined;

  const bound = new Map<string, string>();
  call.typeArguments?.forEach((argument, i) => {
    const name = own[i]?.name.text;
    if (name !== undefined) bound.set(name, spellTypeNode(argument));
  });
  boundByReceiver(view, call, outer, bound);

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
  const text = spelledType(view, type, call);
  return bound.get(text) ?? text;
}

export const genericParameters = (call: GenericCall): string =>
  call.parameters.map(parameterText).join(', ');

export const genericSignature = (call: GenericCall, arrow = false): string =>
  `${call.generics}(${genericParameters(call)})${arrow ? ' =>' : ':'} ${call.result}`;
