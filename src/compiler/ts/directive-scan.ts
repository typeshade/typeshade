import { LanguageVariant, SyntaxKind } from 'typescript/ast';
import { createScanner } from 'typescript/ast/scanner';
import type { Scanner } from 'typescript/ast/scanner';
import type { TextSpan } from '../../core/text-span.js';
import { USE_TYPESHADE } from './directive-statement.js';

type Opener = 'brace' | 'paren' | 'header' | 'bracket' | 'template';

const VALUE_ENDS = new Set<SyntaxKind>([
  SyntaxKind.NumericLiteral,
  SyntaxKind.BigIntLiteral,
  SyntaxKind.StringLiteral,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.TemplateTail,
  SyntaxKind.RegularExpressionLiteral,
  SyntaxKind.CloseParenToken,
  SyntaxKind.CloseBracketToken,
  SyntaxKind.CloseBraceToken,
  SyntaxKind.PlusPlusToken,
  SyntaxKind.MinusMinusToken,
  SyntaxKind.ThisKeyword,
  SyntaxKind.SuperKeyword,
  SyntaxKind.TrueKeyword,
  SyntaxKind.FalseKeyword,
  SyntaxKind.NullKeyword,
  SyntaxKind.DebuggerKeyword,
  SyntaxKind.BreakKeyword,
  SyntaxKind.ContinueKeyword,
]);

const OPERAND_WORDS = new Set([
  'as',
  'satisfies',
  'from',
  'module',
  'namespace',
  'declare',
  'keyof',
  'infer',
  'is',
  'asserts',
  'readonly',
  'unique',
  'type',
  'of',
  'await',
  'yield',
  'async',
]);

const HEADER_KEYWORDS = new Set<SyntaxKind>([
  SyntaxKind.IfKeyword,
  SyntaxKind.WhileKeyword,
  SyntaxKind.ForKeyword,
  SyntaxKind.WithKeyword,
]);

const CONTINUES = new Set<SyntaxKind>([
  SyntaxKind.OpenParenToken,
  SyntaxKind.OpenBracketToken,
  SyntaxKind.DotToken,
  SyntaxKind.QuestionDotToken,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.TemplateHead,
  SyntaxKind.QuestionToken,
  SyntaxKind.CommaToken,
  SyntaxKind.InKeyword,
  SyntaxKind.InstanceOfKeyword,
  SyntaxKind.LessThanToken,
  SyntaxKind.GreaterThanToken,
  SyntaxKind.LessThanEqualsToken,
  SyntaxKind.GreaterThanEqualsToken,
  SyntaxKind.EqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.AsteriskAsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.BarToken,
  SyntaxKind.CaretToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.EqualsToken,
  SyntaxKind.PlusEqualsToken,
  SyntaxKind.MinusEqualsToken,
  SyntaxKind.AsteriskEqualsToken,
  SyntaxKind.AsteriskAsteriskEqualsToken,
  SyntaxKind.SlashEqualsToken,
  SyntaxKind.PercentEqualsToken,
  SyntaxKind.LessThanLessThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
  SyntaxKind.AmpersandEqualsToken,
  SyntaxKind.BarEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
]);

const CONTINUES_ON_ITS_LINE = new Set<SyntaxKind>([
  SyntaxKind.ExclamationToken,
  SyntaxKind.PlusPlusToken,
  SyntaxKind.MinusMinusToken,
]);

interface Previous {
  readonly kind: SyntaxKind;
  readonly endsValue: boolean;
  readonly closedHeader: boolean;
}

function endsValue(scanner: Scanner, kind: SyntaxKind): boolean {
  if (VALUE_ENDS.has(kind)) return true;
  return scanner.isIdentifier() && !OPERAND_WORDS.has(scanner.getTokenText());
}

function continuesString(scanner: Scanner, kind: SyntaxKind): boolean {
  if (CONTINUES.has(kind)) return true;
  if (scanner.hasPrecedingLineBreak()) return false;
  if (CONTINUES_ON_ITS_LINE.has(kind)) return true;
  const text = scanner.getTokenText();
  return scanner.isIdentifier() && (text === 'as' || text === 'satisfies');
}

function startsStatement(previous: Previous | undefined): boolean {
  if (previous === undefined) return true;
  if (previous.kind === SyntaxKind.SemicolonToken) return true;
  return previous.endsValue && !previous.closedHeader;
}

function directiveEnd(scanner: Scanner, stringEnd: number): number | undefined {
  return scanner.lookAhead(() => {
    const next = scanner.scan();
    if (next === SyntaxKind.SemicolonToken) return scanner.getTokenEnd();
    if (next === SyntaxKind.EndOfFile || next === SyntaxKind.CloseBraceToken) return stringEnd;
    return continuesString(scanner, next) ? undefined : stringEnd;
  });
}

function scanToken(
  scanner: Scanner,
  previous: Previous | undefined,
  openers: Opener[],
): SyntaxKind {
  const kind = scanner.scan();
  const regexAllowed = previous === undefined || !previous.endsValue;
  if ((kind === SyntaxKind.SlashToken || kind === SyntaxKind.SlashEqualsToken) && regexAllowed) {
    return scanner.reScanSlashToken();
  }
  if (kind === SyntaxKind.CloseBraceToken && openers.at(-1) === 'template') {
    return scanner.reScanTemplateToken(false);
  }
  return kind;
}

function nextOpener(
  kind: SyntaxKind,
  previous: Previous | undefined,
  before: SyntaxKind | undefined,
): Opener {
  if (kind === SyntaxKind.OpenBraceToken) return 'brace';
  if (kind === SyntaxKind.OpenBracketToken) return 'bracket';
  if (kind === SyntaxKind.TemplateHead) return 'template';
  const header =
    previous !== undefined &&
    (HEADER_KEYWORDS.has(previous.kind) ||
      (previous.kind === SyntaxKind.AwaitKeyword && before === SyntaxKind.ForKeyword));
  return header ? 'header' : 'paren';
}

const OPENS = new Set<SyntaxKind>([
  SyntaxKind.OpenBraceToken,
  SyntaxKind.OpenParenToken,
  SyntaxKind.OpenBracketToken,
  SyntaxKind.TemplateHead,
]);

const CLOSES = new Set<SyntaxKind>([
  SyntaxKind.CloseBraceToken,
  SyntaxKind.CloseParenToken,
  SyntaxKind.CloseBracketToken,
  SyntaxKind.TemplateTail,
]);

export function directiveSpans(text: string): TextSpan[] {
  const scanner = createScanner(true, LanguageVariant.Standard, text);
  const openers: Opener[] = [];
  const spans: TextSpan[] = [];
  let previous: Previous | undefined;
  let before: SyntaxKind | undefined;
  for (;;) {
    const kind = scanToken(scanner, previous, openers);
    if (kind === SyntaxKind.EndOfFile) return spans;
    const atTop = openers.length === 0;
    if (
      atTop &&
      kind === SyntaxKind.StringLiteral &&
      scanner.getTokenValue() === USE_TYPESHADE &&
      startsStatement(previous)
    ) {
      const start = scanner.getTokenStart();
      const end = directiveEnd(scanner, scanner.getTokenEnd());
      if (end !== undefined) spans.push({ start, length: end - start });
    }
    let closedHeader = false;
    if (OPENS.has(kind)) openers.push(nextOpener(kind, previous, before));
    else if (CLOSES.has(kind)) closedHeader = openers.pop() === 'header';
    before = previous?.kind;
    previous = { kind, endsValue: endsValue(scanner, kind), closedHeader };
  }
}
