import { SyntaxKind } from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  Node,
  ParameterDeclaration,
  SignatureDeclaration,
  TypeNode,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isClassDeclaration,
  isClassLikeDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isParenthesizedTypeNode,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { bindingsOf, type Binding } from './bindings.js';
import type { GenericOwner } from './generic-owners.js';
import type { NumericMembers } from './numeric-members.js';

export interface TrialFunction {
  readonly owner: GenericOwner;
  readonly at: number;
  readonly text: string;
}

interface Callee {
  readonly name: string;
  readonly holder: ClassLikeDeclaration | undefined;
}

function isStatic(node: Node): boolean {
  return (
    isMethodDeclaration(node) &&
    node.modifiers?.some((modifier) => modifier.kind === SyntaxKind.StaticKeyword) === true
  );
}

function calleeOf(owner: GenericOwner): Callee | undefined {
  if (isFunctionDeclaration(owner)) {
    return owner.name && { name: owner.name.text, holder: undefined };
  }
  if (isArrowFunction(owner) || isFunctionExpression(owner)) {
    const { parent } = owner;
    return isVariableDeclaration(parent) && isIdentifier(parent.name)
      ? { name: parent.name.text, holder: undefined }
      : undefined;
  }
  if (!isMethodDeclaration(owner) || !isIdentifier(owner.name)) return undefined;
  const holder = owner.parent;
  if (!isClassDeclaration(holder) || holder.name === undefined) return undefined;
  return isStatic(owner)
    ? { name: `${holder.name.text}.${owner.name.text}`, holder: undefined }
    : { name: owner.name.text, holder };
}

function statementEnd(node: Node): number {
  let at = node;
  while (!isSourceFile(at.parent) && !isModuleBlock(at.parent) && !isBlock(at.parent)) {
    at = at.parent;
  }
  return at.getEnd();
}

function substituted(type: TypeNode, types: ReadonlyMap<string, string>): string {
  const start = type.getStart();
  const edits: { at: number; end: number; text: string }[] = [];
  const visit = (node: Node): void => {
    const text = isIdentifier(node) ? types.get(node.text) : undefined;
    if (text !== undefined) edits.push({ at: node.getStart(), end: node.getEnd(), text });
    node.forEachChild(visit);
  };
  visit(type);
  let written = type.getText();
  for (const { at, end, text } of edits.reverse()) {
    written = written.slice(0, at - start) + text + written.slice(end - start);
  }
  return written;
}

const withoutParentheses = (type: TypeNode): TypeNode =>
  isParenthesizedTypeNode(type) ? withoutParentheses(type.type) : type;

class TrialCalls {
  readonly parameters: string[] = [];
  readonly calls: string[] = [];

  value(type: string): string {
    const name = `value${String(this.parameters.length)}`;
    this.parameters.push(`${name}: ${type}`);
    return name;
  }

  argument(
    parameter: ParameterDeclaration,
    types: ReadonlyMap<string, string>,
  ): string | undefined {
    if (parameter.type === undefined || parameter.dotDotDotToken !== undefined) return undefined;
    const type = withoutParentheses(parameter.type);
    if (!isFunctionTypeNode(type)) return this.value(substituted(type, types));
    const inputs = type.parameters.map(
      (input, index) => input.type && `input${String(index)}: ${substituted(input.type, types)}`,
    );
    if (inputs.includes(undefined)) return undefined;
    const result = substituted(type.type, types);
    const body = result === 'void' ? '{}' : this.value(result);
    return `(${inputs.join(', ')}): ${result} => ${body}`;
  }
}

function typeArguments(parameters: readonly TypeParameterDeclaration[], binding: Binding): string {
  return `<${parameters.map((parameter) => binding.get(parameter)!).join(', ')}>`;
}

function classTrial(
  owner: GenericOwner & ClassLikeDeclaration,
  bindings: readonly Binding[],
): TrialCalls | undefined {
  if (owner.name === undefined) return undefined;
  const trial = new TrialCalls();
  for (const binding of bindings) {
    trial.value(`${owner.name.text}${typeArguments(owner.typeParameters, binding)}`);
  }
  return trial;
}

function functionTrial(
  owner: GenericOwner & SignatureDeclaration,
  { name, holder }: Callee,
  bindings: readonly Binding[],
): TrialCalls | undefined {
  const trial = new TrialCalls();
  for (const binding of bindings) {
    const types = new Map([...binding].map(([parameter, type]) => [parameter.name.text, type]));
    const passed = owner.parameters.map((parameter) => trial.argument(parameter, types));
    if (passed.includes(undefined)) return undefined;
    const held = holder?.typeParameters;
    const receiver =
      holder === undefined
        ? ''
        : `${trial.value(`${holder.name!.text}${held ? typeArguments(held, binding) : ''}`)}.`;
    trial.calls.push(
      `${receiver}${name}${typeArguments(owner.typeParameters, binding)}(${passed.join(', ')});`,
    );
  }
  return trial;
}

export function trialFunctionFor(
  owner: GenericOwner,
  members: NumericMembers,
  name: string,
): TrialFunction | undefined {
  const callee = calleeOf(owner);
  const bindings = bindingsOf(
    [...(callee?.holder?.typeParameters ?? []), ...owner.typeParameters],
    members,
  );
  if (bindings === undefined) return undefined;
  const trial = isClassLikeDeclaration(owner)
    ? classTrial(owner, bindings)
    : callee && functionTrial(owner as GenericOwner & SignatureDeclaration, callee, bindings);
  if (trial === undefined) return undefined;
  const text = `\nfunction ${name}(${trial.parameters.join(', ')}) { ${trial.calls.join(' ')} }`;
  return { owner, at: statementEnd(owner), text };
}
