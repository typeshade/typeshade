import { ToolError } from './errors.js';
import type { TypeshadePosition } from '../language-service/types.js';

const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;

export function linesOf(text: string): string[] {
  return text.split(LINE_BREAK);
}

export interface PositionInput {
  readonly line: number;
  readonly column?: number;
  readonly symbol?: string;
}

export function toPosition(
  text: string,
  input: PositionInput,
): { position: TypeshadePosition; lineText: string } {
  const lines = linesOf(text);
  if (!Number.isInteger(input.line) || input.line < 1 || input.line > lines.length) {
    throw new ToolError(`Line ${input.line} does not exist; the file has ${lines.length} lines.`);
  }
  const lineText = lines[input.line - 1]!;
  if (input.column !== undefined) {
    if (!Number.isInteger(input.column) || input.column < 1 || input.column > lineText.length + 1) {
      throw new ToolError(
        `Column ${input.column} is outside line ${input.line}, which is ${lineText.length} ` +
          `characters long: ${JSON.stringify(lineText)}`,
      );
    }
    return { position: { line: input.line - 1, character: input.column - 1 }, lineText };
  }
  if (input.symbol === undefined || input.symbol === '') {
    throw new ToolError('Give either `column` or `symbol` to say where on the line to look.');
  }
  const character = findSymbol(lineText, input.symbol);
  if (character === undefined) {
    throw new ToolError(
      `${JSON.stringify(input.symbol)} does not occur on line ${input.line}: ` +
        JSON.stringify(lineText),
    );
  }
  return { position: { line: input.line - 1, character }, lineText };
}

function findSymbol(lineText: string, symbol: string): number | undefined {
  const isWord = /^[A-Za-z_$][\w$]*$/.test(symbol);
  let from = 0;
  for (;;) {
    const at = lineText.indexOf(symbol, from);
    if (at < 0) return undefined;
    if (!isWord) return at;
    const before = at === 0 ? '' : lineText[at - 1]!;
    const after = lineText[at + symbol.length] ?? '';
    if (!/[\w$]/.test(before) && !/[\w$]/.test(after)) return at;
    from = at + 1;
  }
}

export function excerpt(
  lines: readonly string[],
  line: number,
  start: number,
  length: number,
): string {
  const text = lines[line];
  if (text === undefined) return '';
  const number = String(line + 1);
  const gutter = ' '.repeat(number.length);
  const width = Math.max(1, Math.min(length, text.length - start));
  const pad = text.slice(0, start).replace(/[^\t]/g, ' ');
  return `    ${number} | ${text}\n    ${gutter} | ${pad}${'^'.repeat(width)}`;
}
