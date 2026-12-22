import { SyntaxKind } from 'typescript/ast';
import type { NamedMemberBase, QuestionToken } from 'typescript/ast';

export function optionalMarkOf(member: NamedMemberBase): QuestionToken | undefined {
  const mark = member.postfixToken;
  return mark?.kind === SyntaxKind.QuestionToken ? mark : undefined;
}
