import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassLikeDeclaration,
  isConditionalExpression,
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
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { derivedNames, mentions } from './derived-names.js';
import { ancestorsOf, genericOwnersAround, type GenericOwner } from './generic-owners.js';
import type { NumericMembers } from './numeric-members.js';

const CALL_CODES: ReadonlySet<number | string> = new Set([2345, 2769]);

const VALUE_CODES: ReadonlySet<number | string> = new Set([
  1360, 2322, 2339, 2352, 2356, 2362, 2363, 2365, 2367, 2739, 2740, 2741, 7053,
]);

export interface Candidate {
  readonly diagnostic: TypeshadeDiagnostic;
  readonly owners: readonly GenericOwner[];
  readonly body: number;
}

const isCall = (node: Node): boolean => isCallExpression(node) || isNewExpression(node);

const holdsValue = (node: Node): boolean =>
  isCall(node) ||
  isBinaryExpression(node) ||
  isPrefixUnaryExpression(node) ||
  isPostfixUnaryExpression(node) ||
  isConditionalExpression(node) ||
  isPropertyAccessExpression(node) ||
  isElementAccessExpression(node) ||
  isAsExpression(node) ||
  isSatisfiesExpression(node) ||
  isReturnStatement(node) ||
  isVariableDeclaration(node) ||
  isParameterDeclaration(node) ||
  isPropertyDeclaration(node) ||
  isPropertyAssignment(node) ||
  (isArrowFunction(node) && !isBlock(node.body));

function subjectOf(path: readonly Node[], { code, span }: TypeshadeDiagnostic): Node | undefined {
  const end = span.start + span.length;
  const covering = path.filter((node) => node.getStart() <= span.start && node.getEnd() >= end);
  if (!CALL_CODES.has(code)) return covering.find(holdsValue);
  return covering.find(
    (node) => isCall(node) && (node.getStart() !== span.start || node.getEnd() !== end),
  );
}

function loweredBodyAround(path: readonly Node[]): Node | undefined {
  const body = path.find(
    (node) => (isFunctionLike(node) && !isTypeNode(node)) || isClassLikeDeclaration(node),
  );
  if (body === undefined || !isClassLikeDeclaration(body)) return body;
  return body.members.find((member) => member.kind === SyntaxKind.Constructor) ?? body;
}

export class Candidates {
  private readonly names = new Map<Node, ReadonlySet<string>>();

  constructor(
    private readonly sourceFile: SourceFile,
    private readonly members: NumericMembers,
  ) {}

  of(diagnostic: TypeshadeDiagnostic): Candidate | undefined {
    if (!CALL_CODES.has(diagnostic.code) && !VALUE_CODES.has(diagnostic.code)) return undefined;
    const at = nodeAtPosition(this.sourceFile, diagnostic.span.start);
    const owners = genericOwnersAround(at);
    if (owners.length === 0) return undefined;
    const path = ancestorsOf(at);
    const subject = subjectOf(path, diagnostic);
    const body = loweredBodyAround(path);
    if (subject === undefined || body === undefined) return undefined;
    if (!mentions(subject, this.derivedIn(owners))) return undefined;
    return { diagnostic, owners, body: body.getStart() };
  }

  private derivedIn(owners: readonly GenericOwner[]): ReadonlySet<string> {
    const outermost = owners[owners.length - 1]!;
    const innermost = owners[0]!;
    const known = this.names.get(innermost);
    if (known !== undefined) return known;
    const numeric = owners
      .flatMap((owner) => [...owner.typeParameters])
      .filter((parameter) => this.members.of(parameter) !== undefined);
    const names =
      numeric.length === 0
        ? new Set<string>()
        : derivedNames(
            outermost,
            numeric.map((parameter) => parameter.name.text),
          );
    this.names.set(innermost, names);
    return names;
  }
}
