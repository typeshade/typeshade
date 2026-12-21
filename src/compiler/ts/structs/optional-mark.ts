import { SyntaxKind } from 'typescript/ast';
import type { ExclamationToken, QuestionToken } from 'typescript/ast';

type Marked = { readonly postfixToken?: QuestionToken | ExclamationToken };

export function optionalMarkOf(member: Marked): QuestionToken | undefined {
  const mark = member.postfixToken;
  return mark?.kind === SyntaxKind.QuestionToken ? mark : undefined;
}
