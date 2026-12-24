import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  Node,
  SourceFile,
  TypeNode,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isNumericLiteral,
  isParameterDeclaration,
  isParenthesizedExpression,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { HANDLE_TYPE_NAMES, SUPPORTED_TYPE_NAMES } from '../type-map.js';
import { isUnboundName, writtenText } from '../written-context.js';
import { builtinCalled, type Builtin } from './ambient-callees.js';
import type { Constraints } from './constraints.js';
import { narrowedIn, outermostAround } from './member-reads.js';
import { declarationAt, type Scopes } from './scopes.js';

type Parameter = TypeParameterDeclaration;

export interface BuiltinArgument {
  readonly call: CallExpression;
  readonly at: Expression;
  readonly name: string;
  readonly mine: readonly Expression[];
}

const BUILTIN_TYPES: ReadonlySet<string> = new Set(
  SUPPORTED_TYPE_NAMES.filter((name) => name !== 'array'),
);

const peeled = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? peeled(e.expression) : e;

const isLiteral = (e: Expression): boolean =>
  isNumericLiteral(e) || e.kind === SyntaxKind.TrueKeyword || e.kind === SyntaxKind.FalseKeyword;

export function builtinArgumentsIn(
  sourceFile: SourceFile,
  scopes: Scopes,
  { parameterNamed, givesNoMembers }: Constraints,
): ReadonlyMap<Parameter, readonly BuiltinArgument[]> {
  const isNarrowed = narrowedIn(scopes, (callee) => builtinCalled(callee, scopes) !== undefined);
  const out = new Map<Parameter, BuiltinArgument[]>();

  const stated = (e: Expression) => {
    if (!isIdentifier(e)) return undefined;
    const found = declarationAt(scopes, e.text, e, 'value');
    if (found === undefined || found === 'unclear') return undefined;
    const isPlain = isParameterDeclaration(found)
      ? found.questionToken === undefined && found.dotDotDotToken === undefined
      : isVariableDeclaration(found) && e.pos > found.end;
    const { type } = found as { readonly type?: TypeNode };
    return isPlain && type !== undefined
      ? { type, names: [{ name: e.text, within: outermostAround(found) }] }
      : undefined;
  };

  const isBuiltinType = (t: TypeNode): boolean => {
    if (!isTypeReferenceNode(t) || !isIdentifier(t.typeName)) return false;
    const { text } = t.typeName;
    if (declarationAt(scopes, text, t, 'type') !== undefined || isUnboundName(t.typeName))
      return false;
    return (
      HANDLE_TYPE_NAMES.has(text) || (BUILTIN_TYPES.has(text) && t.typeArguments === undefined)
    );
  };

  const judge = (call: CallExpression, { name, counts }: Builtin): void => {
    if (call.typeArguments !== undefined || !counts.includes(call.arguments.length)) return;
    let first: { readonly parameter: Parameter; readonly at: Expression } | undefined;
    const mine: Expression[] = [];
    for (const argument of call.arguments) {
      const inner = peeled(argument);
      if (isNumericLiteral(inner)) mine.push(argument);
      if (isLiteral(inner)) continue;
      const of = stated(inner);
      if (of === undefined) return;
      const parameter = parameterNamed(of.type);
      if (parameter !== undefined && givesNoMembers(parameter)) {
        if (isNarrowed(of)) return;
        mine.push(argument);
        first ??= { parameter, at: argument };
      } else if (!isBuiltinType(of.type)) return;
    }
    if (first === undefined) return;
    const uses = out.get(first.parameter) ?? [];
    out.set(first.parameter, uses);
    uses.push({ call, at: first.at, name, mine });
  };

  const visit = (at: Node): void => {
    if (isCallExpression(at)) {
      const builtin = builtinCalled(peeled(at.expression), scopes);
      if (builtin !== undefined) judge(at, builtin);
    }
    at.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export function builtinArgumentSentence(
  parameter: Parameter,
  [first]: readonly BuiltinArgument[],
): string {
  const { name } = first!;
  const why =
    parameter.constraint === undefined
      ? `"${parameter.name.text}" has no constraint`
      : `The constraint of "${parameter.name.text}", ` +
        `${writtenText(parameter.constraint)}, names no type`;
  return `${why}, so "${name}" does not take a value of it. Write a constraint that "${name}" takes.`;
}
