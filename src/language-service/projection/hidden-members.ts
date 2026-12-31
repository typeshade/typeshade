import { SyntaxKind } from 'typescript/ast';
import type { ClassElement, Node, ParameterDeclaration, SourceFile } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isIndexSignatureDeclaration,
  isPrivateIdentifier,
} from 'typescript/ast/is';
import { directiveStatementOf } from '../../compiler/ts/directive-statement.js';
import type { Insertion } from '../projection.js';

const MARK = '; readonly [key: symbol]: never;';

const SHOWN_MARK = /(?:; )?(?:readonly )?\[key: symbol\]: never;\s*/g;

const MAY_HIDE = /\b(?:private|protected)\b|#/;

export const mayHideMembers = (text: string): boolean => MAY_HIDE.test(text);

interface Member {
  readonly name?: Node | undefined;
  readonly modifiers?: readonly Node[] | undefined;
}

function isHidden(node: ClassElement | ParameterDeclaration): boolean {
  const { name, modifiers = [] }: Member = node as Member;
  const has = (kind: SyntaxKind): boolean => modifiers.some((m) => m.kind === kind);
  if (has(SyntaxKind.StaticKeyword)) return false;
  return (
    has(SyntaxKind.PrivateKeyword) ||
    has(SyntaxKind.ProtectedKeyword) ||
    (name !== undefined && isPrivateIdentifier(name))
  );
}

export function hiddenMemberInsertions(syntax: SourceFile): Insertion[] {
  if (!mayHideMembers(syntax.text) || directiveStatementOf(syntax) === undefined) return [];
  const out: Insertion[] = [];
  const visit = (node: Node): void => {
    if (
      isClassLikeDeclaration(node) &&
      !node.members.some(isIndexSignatureDeclaration) &&
      node.members.some((m) =>
        isConstructorDeclaration(m) ? m.parameters.some(isHidden) : isHidden(m),
      )
    ) {
      const at = node.getEnd() - 1;
      if (syntax.text[at] === '}') out.push({ at, text: MARK });
    }
    node.forEachChild(visit);
  };
  visit(syntax);
  return out;
}

export function withoutMarks(shown: string): string {
  const written = shown.replace(SHOWN_MARK, '');
  return written === shown ? shown : written.replace(/\{\s+\}/g, '{}');
}
