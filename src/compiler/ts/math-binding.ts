// Implements: Rule 6.3, Rule 9.4, Rule 9.5 (docs/language-design.md; traced in reqs/).

import { NodeFlags } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  PropertyAccessExpression,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isIdentifier,
  isObjectBindingPattern,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { TS_CODES, type TsCode } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { declarationOf } from './lower/closures.js';
import { declaresValue } from './lower/declares-value.js';
import {
  MATH_MEMBER_NAMES,
  resolveLangConst,
  resolveMathConst,
  resolveMathExpand,
  resolveMathFn,
} from './math-alias.js';
import { unknownNameSentence } from './unknown-names.js';
import { fileRunTable } from './source-file/run-state.js';

export interface MathBinding {
  readonly member: string;
  readonly constant: boolean;
}

export interface MathBoundName {
  readonly name: Identifier;
  readonly member: string;
}

export interface MathDeclaration {
  readonly isConst: boolean;
  readonly bound: readonly MathBoundName[];
  readonly refusals: readonly TsCompilerDiagnostic[];
  readonly names: readonly string[];
}

export const isMathIdentifier = (e: Expression): e is Identifier =>
  isIdentifier(e) && e.text === 'Math' && declarationOf(e) === undefined;

const unwrap = (e: Expression): Expression => {
  let at = e;
  while (isParenthesizedExpression(at)) at = at.expression;
  return at;
};

const isFunctionMember = (member: string): boolean =>
  resolveMathFn(member) !== undefined ||
  resolveMathExpand(member) !== undefined ||
  member === 'random';

function memberInitializer(init: Expression | undefined): PropertyAccessExpression | undefined {
  if (init === undefined) return undefined;
  const at = unwrap(init);
  return isPropertyAccessExpression(at) &&
    at.questionDotToken === undefined &&
    isMathIdentifier(at.expression)
    ? at
    : undefined;
}

const isConstDeclaration = (decl: VariableDeclaration): boolean =>
  isVariableDeclarationList(decl.parent) && (decl.parent.flags & NodeFlags.Const) !== 0;

const isLetDeclaration = (decl: VariableDeclaration): boolean =>
  isVariableDeclarationList(decl.parent) && (decl.parent.flags & NodeFlags.Let) !== 0;

const letSentence = (shown: string): string =>
  `"Math.${shown}" is a function, and a shader has no function values: bind it with const, ` +
  `const { ${shown} } = Math. A let would hold a function value.`;

export function mathDeclarationOf(
  decl: VariableDeclaration,
  sourceFile: SourceFile,
): MathDeclaration | undefined {
  const init = decl.initializer === undefined ? undefined : unwrap(decl.initializer);
  if (init === undefined || (!isConstDeclaration(decl) && !isLetDeclaration(decl))) {
    return undefined;
  }
  const isConst = isConstDeclaration(decl);
  const refuse = (at: Node, message: string, code: TsCode): TsCompilerDiagnostic =>
    makeDiagnostic(sourceFile, at, message, code);

  if (isIdentifier(decl.name)) {
    const access = memberInitializer(init);
    if (access === undefined) return undefined;
    const member = access.name.text;
    if (!isFunctionMember(member)) return undefined;
    if (decl.type !== undefined) {
      return {
        isConst,
        bound: [],
        refusals: [
          refuse(
            decl.type,
            `"${decl.name.text}" is an alias of Math.${member}, which has no type to write: ` +
              `drop the annotation.`,
            TS_CODES.UNSUPPORTED,
          ),
        ],
        names: [decl.name.text],
      };
    }
    if (!isConst) {
      return {
        isConst,
        bound: [],
        refusals: [refuse(decl, letSentence(member), TS_CODES.UNSUPPORTED)],
        names: [decl.name.text],
      };
    }
    return {
      isConst,
      bound: [{ name: decl.name, member }],
      refusals: [],
      names: [decl.name.text],
    };
  }

  if (!isObjectBindingPattern(decl.name) || !isMathIdentifier(init)) return undefined;
  const bound: MathBoundName[] = [];
  const refusals: TsCompilerDiagnostic[] = [];
  const names: string[] = [];
  if (decl.type !== undefined) {
    refusals.push(
      refuse(
        decl.type,
        'A destructuring declaration takes no type annotation; each name takes the type of the ' +
          'member it binds.',
        TS_CODES.UNSUPPORTED,
      ),
    );
  }
  for (const element of decl.name.elements) {
    if (element.name === undefined) continue;
    if (isIdentifier(element.name)) names.push(element.name.text);
    if (element.dotDotDotToken !== undefined) {
      refusals.push(
        refuse(
          element,
          'A rest element has no shader form: Math has no remainder to name. Bind the members ' +
            'you call.',
          TS_CODES.UNSUPPORTED,
        ),
      );
      continue;
    }
    if (element.initializer !== undefined) {
      refusals.push(
        refuse(
          element,
          'A default in a pattern has no shader form: every member of Math is present, so there ' +
            'is nothing for it to stand in for.',
          TS_CODES.UNSUPPORTED,
        ),
      );
      continue;
    }
    const key = element.propertyName ?? element.name;
    if (!isIdentifier(key)) {
      refusals.push(
        refuse(
          key,
          'A member of Math is named by a plain identifier here; a computed name would choose a ' +
            'member at run time, which no shader does.',
          TS_CODES.UNSUPPORTED,
        ),
      );
      continue;
    }
    if (!isIdentifier(element.name)) {
      refusals.push(
        refuse(
          element.name,
          'A member of Math binds one name; a nested pattern over it has no shader form.',
          TS_CODES.UNSUPPORTED,
        ),
      );
      continue;
    }
    const member = key.text;
    if (!MATH_MEMBER_NAMES.includes(member)) {
      refusals.push(
        refuse(
          key,
          unknownNameSentence(`"Math.${member}" is not a TypeShade alias.`, member, [
            MATH_MEMBER_NAMES,
          ]),
          TS_CODES.UNKNOWN_NAME,
        ),
      );
      continue;
    }
    if (!isConst && isFunctionMember(member)) {
      refusals.push(refuse(element, letSentence(member), TS_CODES.UNSUPPORTED));
      continue;
    }
    bound.push({ name: element.name, member });
  }
  return { isConst, bound, refusals, names };
}

const BOUND_NAMES = fileRunTable<ReadonlySet<string>>();

function boundNamesOf(sourceFile: SourceFile): ReadonlySet<string> {
  const known = BOUND_NAMES.get(sourceFile);
  if (known !== undefined) return known;
  const names = new Set<string>();
  const visit = (node: Node): void => {
    if (isVariableDeclaration(node) && node.initializer !== undefined) {
      const init = unwrap(node.initializer);
      if (isObjectBindingPattern(node.name) && isIdentifier(init) && init.text === 'Math') {
        for (const el of node.name.elements) {
          if (el.name !== undefined && isIdentifier(el.name)) names.add(el.name.text);
        }
      } else if (isIdentifier(node.name) && isPropertyAccessExpression(init)) {
        names.add(node.name.text);
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  BOUND_NAMES.set(sourceFile, names);
  return names;
}

export function mathBindingOf(id: Identifier): MathBinding | undefined {
  const sourceFile = id.getSourceFile();
  if (!boundNamesOf(sourceFile).has(id.text)) return undefined;
  const found = declarationOf(id);
  if (found === undefined) return undefined;
  let decl: VariableDeclaration | undefined;
  if (isBindingElement(found)) {
    const pattern = found.parent;
    decl =
      isObjectBindingPattern(pattern) && isVariableDeclaration(pattern.parent)
        ? pattern.parent
        : undefined;
  } else if (isVariableDeclaration(found)) {
    decl = found;
  }
  if (decl === undefined || !isConstDeclaration(decl)) return undefined;
  const made = mathDeclarationOf(decl, sourceFile);
  if (made === undefined || made.refusals.length > 0) return undefined;
  const hit = made.bound.find((b) => b.name.text === id.text);
  if (hit === undefined) return undefined;
  return { member: hit.member, constant: resolveMathConst(hit.member) !== undefined };
}

export function mathConstantOf(node: Expression): number | undefined {
  const at = unwrap(node);
  if (isIdentifier(at)) {
    const named = resolveLangConst(at.text);
    if (named !== undefined && !declaresValue(declarationOf(at))) return named;
  }
  const member = isIdentifier(at) ? mathBindingOf(at)?.member : memberInitializer(at)?.name.text;
  return member === undefined ? undefined : resolveMathConst(member);
}

export function isMathAlias(decl: VariableDeclaration, sourceFile: SourceFile): boolean {
  const made = mathDeclarationOf(decl, sourceFile);
  return made !== undefined && made.isConst && made.refusals.length === 0;
}
