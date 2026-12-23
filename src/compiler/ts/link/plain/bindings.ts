import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  BindingName,
  EnumDeclaration,
  Expression,
  Node,
  VariableStatement,
} from 'typescript/ast';
import {
  isComputedPropertyName,
  isIdentifier,
  isNumericLiteral,
  isObjectBindingPattern,
  isOmittedExpression,
  isStringLiteral,
} from 'typescript/ast/is';
import { hasModifier } from '../statements.js';

export type Step =
  | {
      readonly key: string | Expression;
      readonly fallback: Expression | undefined;
      readonly ofList: boolean;
    }
  | { readonly rest: 'array'; readonly from: number }
  | {
      readonly rest: 'object';
      readonly without: readonly string[];
      readonly computed: boolean;
    };

export type Binding =
  | {
      readonly kind: 'const';
      readonly init: Expression | undefined;
      readonly steps: readonly Step[];
      readonly end: number;
    }
  | { readonly kind: 'enum'; readonly declarations: EnumDeclaration[]; readonly end: number }
  | { readonly kind: 'import'; readonly specifier: string; readonly name: string }
  | { readonly kind: 'value'; readonly expression: Expression; readonly end: number }
  | {
      readonly kind:
        'variable' | 'function' | 'class' | 'type' | 'namespace' | 'alias' | 'ambient' | 'merged';
    };

function keyOf(name: Node): string | Expression {
  if (isIdentifier(name) || isStringLiteral(name)) return name.text;
  if (isComputedPropertyName(name)) {
    const { expression } = name;
    return isStringLiteral(expression) || isNumericLiteral(expression)
      ? expression.text
      : expression;
  }
  return isNumericLiteral(name) ? name.text : (name as unknown as Expression);
}

function patternBindings(
  name: BindingName,
  steps: readonly Step[],
  add: (name: string, steps: readonly Step[]) => void,
): void {
  if (isIdentifier(name)) return add(name.text, steps);
  const keys: string[] = [];
  let computed = false;
  const isObject = isObjectBindingPattern(name);
  name.elements.forEach((element, index) => {
    if (isOmittedExpression(element) || element.name === undefined) return;
    let step: Step;
    if (element.dotDotDotToken !== undefined) {
      step = isObject
        ? { rest: 'object', without: keys, computed }
        : { rest: 'array', from: index };
    } else {
      const key = isObject ? keyOf(element.propertyName ?? element.name) : String(index);
      if (typeof key === 'string') keys.push(key);
      else computed = true;
      step = { key, fallback: element.initializer, ofList: !isObject };
    }
    patternBindings(element.name, [...steps, step], add);
  });
}

export function variableBindings(
  statement: VariableStatement,
  declarationFile: boolean,
): (readonly [string, Binding])[] {
  const flags = statement.declarationList.flags;
  const constant =
    (flags & NodeFlags.Const) !== 0 && (flags & NodeFlags.AwaitUsing) !== NodeFlags.AwaitUsing;
  const ambient = declarationFile || hasModifier(statement, SyntaxKind.DeclareKeyword);
  const out: (readonly [string, Binding])[] = [];
  for (const declaration of statement.declarationList.declarations) {
    patternBindings(declaration.name, [], (name, steps) => {
      out.push([
        name,
        constant
          ? {
              kind: 'const',
              init: ambient ? undefined : declaration.initializer,
              steps,
              end: declaration.end,
            }
          : { kind: 'variable' },
      ]);
    });
  }
  return out;
}
