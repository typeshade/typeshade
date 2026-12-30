import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isElementAccessExpression,
  isFunctionLike,
  isNewExpression,
  isParameterDeclaration,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isSatisfiesExpression,
  isTypeAssertion,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Checker } from 'typescript/sync';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { DerivedNames, type CheckedText } from './derived-names.js';
import { ancestorsOf, genericOwnersAround, type GenericOwner } from './generic-owners.js';
import type { NumericMembers } from './numeric-members.js';

const CALL_CODES: ReadonlySet<number | string> = new Set([2345, 2769]);

const VALUE_CODES: ReadonlySet<number | string> = new Set([
  1360, 2322, 2339, 2352, 2356, 2362, 2363, 2365, 2367, 7053,
]);

export interface Candidate {
  readonly diagnostic: TypeshadeDiagnostic;
  readonly owners: readonly GenericOwner[];
  readonly body: number;
}

const isCall = (node: Node): boolean => isCallExpression(node) || isNewExpression(node);

const holdsValue = (node: Node): boolean =>
  isBinaryExpression(node) ||
  isPrefixUnaryExpression(node) ||
  isPostfixUnaryExpression(node) ||
  isPropertyAccessExpression(node) ||
  isElementAccessExpression(node) ||
  isAsExpression(node) ||
  isSatisfiesExpression(node) ||
  isPropertyAssignment(node) ||
  isArrowFunction(node) ||
  isReturnStatement(node) ||
  isVariableDeclaration(node) ||
  isParameterDeclaration(node) ||
  isPropertyDeclaration(node);

function subjectOf(path: readonly Node[], { code, span }: TypeshadeDiagnostic): Node | undefined {
  const end = span.start + span.length;
  const covering = path.filter((node) => node.getStart() <= span.start && node.getEnd() >= end);
  if (!CALL_CODES.has(code)) return covering.find(holdsValue);
  return covering.find(
    (node) => isCall(node) && (node.getStart() !== span.start || node.getEnd() !== end),
  );
}

function loweredBodyAround(path: readonly Node[]): Node | undefined {
  const body = path.find((node) => isFunctionLike(node) || isClassLikeDeclaration(node));
  if (body === undefined || !isClassLikeDeclaration(body)) return body;
  return body.members.find((member) => member.kind === SyntaxKind.Constructor) ?? body;
}

const isInDefaultOfLocalFunction = (path: readonly Node[]): boolean =>
  path.some(
    (node, index) =>
      isParameterDeclaration(node) &&
      path.slice(index + 2).some((around) => isFunctionLike(around)),
  );

export class Candidates {
  private readonly names = new Map<Node, DerivedNames>();
  private readonly claims = new Map<Node, boolean>();

  constructor(
    private readonly checked: CheckedText,
    private readonly checker: Checker,
    private readonly members: NumericMembers,
  ) {}

  of(diagnostic: TypeshadeDiagnostic): Candidate | undefined {
    if (!CALL_CODES.has(diagnostic.code) && !VALUE_CODES.has(diagnostic.code)) return undefined;
    const at = nodeAtPosition(this.checked.sourceFile, diagnostic.span.start);
    const owners = genericOwnersAround(at);
    if (owners.length === 0) return undefined;
    const path = ancestorsOf(at);
    const subject = subjectOf(path, diagnostic);
    const body = loweredBodyAround(path);
    if (subject === undefined || body === undefined) return undefined;
    if (isInDefaultOfLocalFunction(path) || this.holdsOtherClaim(owners)) return undefined;
    if (!this.derivedIn(owners).areReadIn(subject)) return undefined;
    return { diagnostic, owners, body: body.getStart() };
  }

  private holdsOtherClaim(owners: readonly GenericOwner[]): boolean {
    const outermost = owners[owners.length - 1]!;
    const known = this.claims.get(outermost) ?? this.claimsAnotherType(outermost);
    this.claims.set(outermost, known);
    return known;
  }

  private claimsAnotherType(node: Node): boolean {
    if (isAsExpression(node) || isSatisfiesExpression(node) || isTypeAssertion(node)) {
      if (!this.members.isNumeric(node.type)) return true;
    }
    return node.forEachChild((child) => this.claimsAnotherType(child) || undefined) ?? false;
  }

  private derivedIn(owners: readonly GenericOwner[]): DerivedNames {
    const outermost = owners[owners.length - 1]!;
    const known = this.names.get(outermost);
    if (known !== undefined) return known;
    const names = new DerivedNames(this.checker, this.checked, this.members, outermost);
    this.names.set(outermost, names);
    return names;
  }
}
