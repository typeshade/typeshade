import { LanguageVariant, SyntaxKind } from 'typescript/ast';
import { createScanner } from 'typescript/ast/scanner';
import type { Scanner } from 'typescript/ast/scanner';
import type { TextSpan } from '../../core/text-span.js';
import { USE_TYPESHADE } from './directive-statement.js';

type Ending = 'value' | 'operand' | 'line';

type FrameKind = 'top' | 'brace' | 'paren' | 'header' | 'bracket' | 'template';

interface Frame {
  readonly kind: FrameKind;
  pendingDo: number;
}

interface Previous {
  readonly kind: SyntaxKind;
  readonly text: string;
  readonly ending: Ending;
  readonly opensHeader: boolean;
}

interface Angle {
  readonly depth: number;
  level: number;
}

interface ScanState {
  readonly scanner: Scanner;
  readonly frames: Frame[];
  readonly module: boolean;
  previous: Previous | undefined;
  angle: Angle | undefined;
  sawModuleSyntax: boolean;
  sawAwait: boolean;
}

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
  SyntaxKind.PrivateIdentifier,
  SyntaxKind.ThisKeyword,
  SyntaxKind.SuperKeyword,
  SyntaxKind.TrueKeyword,
  SyntaxKind.FalseKeyword,
  SyntaxKind.NullKeyword,
  SyntaxKind.DebuggerKeyword,
  SyntaxKind.BreakKeyword,
  SyntaxKind.ContinueKeyword,
]);

const ENDS_ON_A_NEW_LINE = new Set<SyntaxKind>([SyntaxKind.ReturnKeyword, SyntaxKind.ThrowKeyword]);

const TYPE_ENDS_AFTER_AS = new Set<SyntaxKind>([SyntaxKind.ConstKeyword, SyntaxKind.VoidKeyword]);

const OPERAND_WORDS = new Set(['from', 'keyof', 'infer', 'is', 'asserts', 'readonly', 'unique']);

const WORDS_ON_THEIR_LINE = new Set(['yield', 'module', 'async']);

const HEADER_KEYWORDS = new Set<SyntaxKind>([
  SyntaxKind.IfKeyword,
  SyntaxKind.WhileKeyword,
  SyntaxKind.ForKeyword,
  SyntaxKind.WithKeyword,
]);

const TYPE_ARGUMENT_TOKENS = new Set<SyntaxKind>([
  SyntaxKind.DotToken,
  SyntaxKind.CommaToken,
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.QuestionToken,
  SyntaxKind.ColonToken,
  SyntaxKind.SemicolonToken,
  SyntaxKind.EqualsGreaterThanToken,
  SyntaxKind.DotDotDotToken,
  SyntaxKind.MinusToken,
  SyntaxKind.OpenParenToken,
  SyntaxKind.CloseParenToken,
  SyntaxKind.OpenBracketToken,
  SyntaxKind.CloseBracketToken,
  SyntaxKind.OpenBraceToken,
  SyntaxKind.CloseBraceToken,
  SyntaxKind.LessThanToken,
  SyntaxKind.GreaterThanToken,
  SyntaxKind.StringLiteral,
  SyntaxKind.NumericLiteral,
  SyntaxKind.BigIntLiteral,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.TrueKeyword,
  SyntaxKind.FalseKeyword,
  SyntaxKind.NullKeyword,
  SyntaxKind.ThisKeyword,
  SyntaxKind.VoidKeyword,
  SyntaxKind.TypeOfKeyword,
  SyntaxKind.ExtendsKeyword,
  SyntaxKind.NewKeyword,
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

function isWord(scanner: Scanner, kind: SyntaxKind): boolean {
  return (
    scanner.isIdentifier() || scanner.isReservedWord() || kind === SyntaxKind.PrivateIdentifier
  );
}

function isPropertyName(state: ScanState, kind: SyntaxKind): boolean {
  const previous = state.previous;
  if (previous === undefined) return false;
  const afterDot =
    previous.kind === SyntaxKind.DotToken || previous.kind === SyntaxKind.QuestionDotToken;
  return afterDot && isWord(state.scanner, kind);
}

function followsValueOnItsLine(state: ScanState): boolean {
  return state.previous?.ending === 'value' && !state.scanner.hasPrecedingLineBreak();
}

function wordEnding(state: ScanState, text: string): Ending {
  if (text === 'as' || text === 'satisfies')
    return followsValueOnItsLine(state) ? 'operand' : 'value';
  if (text === 'await') return state.module ? 'operand' : 'line';
  if (WORDS_ON_THEIR_LINE.has(text)) return 'line';
  return OPERAND_WORDS.has(text) && !beginsLine(state) ? 'operand' : 'value';
}

function followsAsOperator(previous: Previous | undefined): boolean {
  return (
    previous?.ending === 'operand' && (previous.text === 'as' || previous.text === 'satisfies')
  );
}

function tokenEnding(
  state: ScanState,
  kind: SyntaxKind,
  closedFrame: FrameKind | undefined,
): Ending {
  const scanner = state.scanner;
  if (isPropertyName(state, kind)) return 'value';
  if (closedFrame !== undefined) return closedFrame === 'header' ? 'operand' : 'value';
  if (CONTINUES_ON_ITS_LINE.has(kind)) return followsValueOnItsLine(state) ? 'value' : 'operand';
  if (VALUE_ENDS.has(kind)) return 'value';
  if (ENDS_ON_A_NEW_LINE.has(kind)) return 'line';
  if (TYPE_ENDS_AFTER_AS.has(kind) && followsAsOperator(state.previous)) return 'value';
  if (scanner.isIdentifier()) return wordEnding(state, scanner.getTokenText());
  return 'operand';
}

function beginsLine(state: ScanState): boolean {
  const previous = state.previous;
  if (previous === undefined || previous.kind === SyntaxKind.SemicolonToken) return true;
  return previous.ending !== 'operand' && state.scanner.hasPrecedingLineBreak();
}

function startsStatement(state: ScanState): boolean {
  const previous = state.previous;
  if (previous === undefined || previous.kind === SyntaxKind.SemicolonToken) return true;
  if (previous.ending === 'line') return state.scanner.hasPrecedingLineBreak();
  return previous.ending === 'value';
}

function continuesString(scanner: Scanner, kind: SyntaxKind): boolean {
  if (CONTINUES.has(kind)) return true;
  if (scanner.hasPrecedingLineBreak()) return false;
  if (CONTINUES_ON_ITS_LINE.has(kind)) return true;
  const text = scanner.getTokenText();
  return scanner.isIdentifier() && (text === 'as' || text === 'satisfies');
}

function directiveEnd(scanner: Scanner, stringEnd: number): number | undefined {
  return scanner.lookAhead(() => {
    const next = scanner.scan();
    if (next === SyntaxKind.SemicolonToken) return scanner.getTokenEnd();
    if (next === SyntaxKind.EndOfFile || next === SyntaxKind.CloseBraceToken) return stringEnd;
    return continuesString(scanner, next) ? undefined : stringEnd;
  });
}

function scanToken(state: ScanState): SyntaxKind {
  const scanner = state.scanner;
  const kind = scanner.scan();
  const regexAllowed = state.previous === undefined || state.previous.ending !== 'value';
  if ((kind === SyntaxKind.SlashToken || kind === SyntaxKind.SlashEqualsToken) && regexAllowed) {
    return scanner.reScanSlashToken();
  }
  if (kind === SyntaxKind.CloseBraceToken && state.frames.at(-1)?.kind === 'template') {
    return scanner.reScanTemplateToken(false);
  }
  return kind;
}

function closesDo(state: ScanState, frame: Frame): boolean {
  const previous = state.previous;
  if (frame.pendingDo === 0 || previous === undefined) return false;
  return previous.kind === SyntaxKind.SemicolonToken || previous.ending === 'value';
}

function opensHeader(state: ScanState, kind: SyntaxKind, frame: Frame): boolean {
  if (kind === SyntaxKind.AwaitKeyword) return state.previous?.kind === SyntaxKind.ForKeyword;
  if (!HEADER_KEYWORDS.has(kind)) return false;
  if (kind !== SyntaxKind.WhileKeyword || !closesDo(state, frame)) return true;
  frame.pendingDo -= 1;
  return false;
}

function frameOpened(kind: SyntaxKind, previous: Previous | undefined): FrameKind {
  if (kind === SyntaxKind.OpenBraceToken) return 'brace';
  if (kind === SyntaxKind.OpenBracketToken) return 'bracket';
  if (kind === SyntaxKind.TemplateHead) return 'template';
  return previous?.opensHeader === true ? 'header' : 'paren';
}

function closesTypeArguments(state: ScanState, kind: SyntaxKind): boolean {
  const angle = state.angle;
  if (angle === undefined) {
    if (kind === SyntaxKind.LessThanToken && state.previous?.ending === 'value') {
      state.angle = { depth: state.frames.length, level: 1 };
    }
    return false;
  }
  if (state.frames.length < angle.depth) {
    state.angle = undefined;
    return false;
  }
  if (!TYPE_ARGUMENT_TOKENS.has(kind) && !state.scanner.isIdentifier()) {
    state.angle = undefined;
    return false;
  }
  if (state.frames.length > angle.depth) return false;
  if (kind === SyntaxKind.LessThanToken) angle.level += 1;
  if (kind !== SyntaxKind.GreaterThanToken) return false;
  angle.level -= 1;
  if (angle.level > 0) return false;
  state.angle = undefined;
  return true;
}

function noteModuleSyntax(state: ScanState, kind: SyntaxKind): void {
  if (state.frames.length !== 1 || isPropertyName(state, kind)) return;
  if (kind === SyntaxKind.ExportKeyword) state.sawModuleSyntax = true;
  if (kind === SyntaxKind.AwaitKeyword) state.sawAwait = true;
  if (kind !== SyntaxKind.ImportKeyword) return;
  const scanner = state.scanner;
  if (scanner.lookAhead(() => scanner.scan()) !== SyntaxKind.OpenParenToken) {
    state.sawModuleSyntax = true;
  }
}

function moveFrames(state: ScanState, kind: SyntaxKind): FrameKind | undefined {
  if (OPENS.has(kind)) {
    state.frames.push({ kind: frameOpened(kind, state.previous), pendingDo: 0 });
    return undefined;
  }
  if (!CLOSES.has(kind) || state.frames.length === 1) return undefined;
  return state.frames.pop()?.kind;
}

function scanSpans(text: string, module: boolean): { spans: TextSpan[]; rescan: boolean } {
  const state: ScanState = {
    scanner: createScanner(true, LanguageVariant.Standard, text),
    frames: [{ kind: 'top', pendingDo: 0 }],
    module,
    previous: undefined,
    angle: undefined,
    sawModuleSyntax: false,
    sawAwait: false,
  };
  const scanner = state.scanner;
  const spans: TextSpan[] = [];
  for (;;) {
    const kind = scanToken(state);
    if (kind === SyntaxKind.EndOfFile) {
      return { spans, rescan: !module && state.sawModuleSyntax && state.sawAwait };
    }
    const frame = state.frames.at(-1)!;
    const directive =
      state.frames.length === 1 &&
      kind === SyntaxKind.StringLiteral &&
      scanner.getTokenValue() === USE_TYPESHADE &&
      startsStatement(state);
    if (directive) {
      const start = scanner.getTokenStart();
      const end = directiveEnd(scanner, scanner.getTokenEnd());
      if (end !== undefined) spans.push({ start, length: end - start });
    }
    noteModuleSyntax(state, kind);
    const property = isPropertyName(state, kind);
    const typeArgumentsEnd = closesTypeArguments(state, kind);
    const header = !property && opensHeader(state, kind, frame);
    if (!property && kind === SyntaxKind.DoKeyword) frame.pendingDo += 1;
    const closedFrame = moveFrames(state, kind);
    const ending = typeArgumentsEnd ? 'line' : tokenEnding(state, kind, closedFrame);
    state.previous = { kind, text: scanner.getTokenText(), ending, opensHeader: header };
  }
}

export function directiveSpans(text: string): TextSpan[] {
  const script = scanSpans(text, false);
  return script.rescan ? scanSpans(text, true).spans : script.spans;
}
