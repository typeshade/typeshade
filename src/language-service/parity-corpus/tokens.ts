export interface Token {
  readonly kind: 'id' | 'punct' | 'str' | 'num';
  readonly text: string;
  readonly offset: number;
}

const ID_START = /[A-Za-z_$]/;
const ID_PART = /[\w$]/;

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
    } else if (c === '"' || c === "'" || c === '`') {
      const start = i;
      i++;
      while (i < text.length && text[i] !== c) i += text[i] === '\\' ? 2 : 1;
      i++;
      tokens.push({ kind: 'str', text: text.slice(start, i), offset: start });
    } else if (ID_START.test(c)) {
      const start = i;
      while (i < text.length && ID_PART.test(text[i]!)) i++;
      tokens.push({ kind: 'id', text: text.slice(start, i), offset: start });
    } else if (/[0-9]/.test(c)) {
      const start = i;
      while (i < text.length && /[\w.]/.test(text[i]!)) i++;
      tokens.push({ kind: 'num', text: text.slice(start, i), offset: start });
    } else if (/\s/.test(c)) {
      i++;
    } else {
      tokens.push({ kind: 'punct', text: c, offset: i });
      i++;
    }
  }
  return tokens;
}

export function positionOfOffset(
  text: string,
  offset: number,
): { line: number; character: number } {
  let line = 0;
  let lineStart = 0;
  for (let i = 0; i < offset; i++) {
    if (text[i] === '\n') {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, character: offset - lineStart };
}
