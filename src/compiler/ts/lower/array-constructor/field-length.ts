import { NodeFlags } from 'typescript/ast';
import type {
  Expression,
  ModuleDeclaration,
  Node,
  SyntaxKind,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isNumericLiteral,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { applied, fits, isIntegerType, type Integer } from '../../abstract-const/number-of.js';
import { writtenTypeText } from '../../abstract-const/written-syntax.js';
import { namespaceBeside, valueDeclaredIn } from '../../declared-name.js';
import { nodeRunTable } from '../../source-file/run-state.js';
import { declarationOf } from '../closures.js';
import { unparenthesized } from './form.js';

function declarationNamed(e: Expression): Node | undefined {
  if (isIdentifier(e)) return declarationOf(e);
  if (!isPropertyAccessExpression(e)) return undefined;
  const owner = namespaceNamed(e.expression);
  return owner && valueDeclaredIn(owner, e.name.text);
}

function namespaceNamed(e: Expression): ModuleDeclaration | undefined {
  const d = declarationNamed(e);
  if (d === undefined || isModuleDeclaration(d)) return d;
  return isClassDeclaration(d) || isFunctionDeclaration(d) || isEnumDeclaration(d)
    ? namespaceBeside(d)
    : undefined;
}

function constantNamed(e: Expression): VariableDeclaration | undefined {
  const d = declarationNamed(e);
  return d && isVariableDeclaration(d) && (d.parent.flags & NodeFlags.Const) !== 0 ? d : undefined;
}

function combined(operator: SyntaxKind, a: Integer, b: Integer): Integer | undefined {
  const type = a.type ?? b.type;
  const value = applied(operator, a.value, b.value);
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return { value: type === undefined ? value : Math.trunc(value), type };
}

function held(constant: VariableDeclaration): Integer | undefined {
  const value = constant.initializer && evaluated(constant.initializer);
  const written = writtenTypeText(constant, constant.getSourceFile());
  return value && written !== undefined && isIntegerType(written)
    ? { value: value.value, type: written }
    : value;
}

function read(e: Expression): Integer | undefined {
  if (isNumericLiteral(e)) return { value: Number(e.text), type: undefined };
  if (isBinaryExpression(e)) {
    const a = evaluated(e.left);
    const b = a && evaluated(e.right);
    return a && b && combined(e.operatorToken.kind, a, b);
  }
  const constant = constantNamed(e);
  return constant && held(constant);
}

const lengths = nodeRunTable<Expression, Integer | null>();

function evaluated(written: Expression): Integer | undefined {
  const e = unparenthesized(written);
  const known = lengths.get(e);
  if (known !== undefined) return known ?? undefined;
  lengths.set(e, null);
  const found = read(e);
  if (found === undefined || !fits(found.value, found.type)) return undefined;
  lengths.set(e, found);
  return found;
}

export const fieldLength = (length: Expression): number | undefined => evaluated(length)?.value;
