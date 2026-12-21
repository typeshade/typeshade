export interface DeclaredTypeParameter {
  readonly name: string;
  readonly constraint: string | undefined;
  readonly default: string | undefined;
}

export interface DeclaredParameter {
  readonly rest: boolean;
  readonly name: string;
  readonly optional: boolean;
  readonly type: string;
}

export interface FunctionSignature {
  readonly name: string;
  readonly typeParameters: readonly DeclaredTypeParameter[];
  readonly parameters: readonly DeclaredParameter[];
  readonly result: string;
}

const isOpening = (c: string): boolean => c === '(' || c === '[' || c === '{' || c === '<';
const isClosing = (c: string): boolean => c === ')' || c === ']' || c === '}' || c === '>';

function skipQuoted(text: string, at: number): number {
  const quote = text[at]!;
  let i = at + 1;
  while (i < text.length && text[i] !== quote) i += text[i] === '\\' ? 2 : 1;
  return i;
}

export function topLevelIndices(text: string, token: string): number[] {
  const found: number[] = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "'" || c === '"' || c === '`') {
      i = skipQuoted(text, i);
    } else if (c === '>' && text[i - 1] === '=') {
      continue;
    } else if (isOpening(c)) {
      depth++;
    } else if (isClosing(c)) {
      depth--;
    } else if (depth === 0 && text.startsWith(token, i)) {
      found.push(i);
    }
  }
  return found;
}

export function splitTopLevel(text: string, token: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (const at of topLevelIndices(text, token)) {
    parts.push(text.slice(from, at));
    from = at + token.length;
  }
  parts.push(text.slice(from));
  return parts
    .map((part) => part.trim())
    .filter((part, i, all) => part !== '' || i < all.length - 1);
}

function closingIndex(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i]!;
    if (c === "'" || c === '"' || c === '`') {
      i = skipQuoted(text, i);
    } else if (c === '>' && text[i - 1] === '=') {
      continue;
    } else if (isOpening(c)) {
      depth++;
    } else if (isClosing(c)) {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error(`declared-function: no closing bracket for ${text.slice(open, open + 40)}`);
}

function typeParameterOf(text: string): DeclaredTypeParameter {
  const [head = '', ...tail] = splitTopLevel(text, ' = ');
  const [name = '', ...constraint] = splitTopLevel(head, ' extends ');
  return {
    name,
    constraint:
      constraint.length === 0 ? undefined : constraint.join(' extends ').replace(/^\|\s*/, ''),
    default: tail.length === 0 ? undefined : tail.join(' = '),
  };
}

function parameterOf(text: string): DeclaredParameter {
  const match = /^(\.\.\.)?(\w+)(\?)?:\s*([\s\S]+)$/.exec(text);
  if (match === null) throw new Error(`declared-function: cannot read the parameter ${text}`);
  return {
    rest: match[1] !== undefined,
    name: match[2]!,
    optional: match[3] !== undefined,
    type: match[4]!,
  };
}

export function parseFunctionSignature(statement: string): FunctionSignature {
  const text = statement.replace(/\s+/g, ' ').trim();
  const head = /^declare function (\w+)/.exec(text);
  if (head === null) throw new Error(`declared-function: not a function declaration: ${text}`);
  let at = head[0].length;
  let typeParameters: DeclaredTypeParameter[] = [];
  if (text[at] === '<') {
    const close = closingIndex(text, at);
    typeParameters = splitTopLevel(text.slice(at + 1, close), ',').map(typeParameterOf);
    at = close + 1;
  }
  const close = closingIndex(text, at);
  const parameters = splitTopLevel(text.slice(at + 1, close), ',').map(parameterOf);
  const result = text.slice(close + 1).replace(/^:\s*/, '');
  return { name: head[1]!, typeParameters, parameters, result };
}

export const typeParameterText = (t: DeclaredTypeParameter): string =>
  `${t.name}${t.constraint === undefined ? '' : ` extends ${t.constraint}`}${t.default === undefined ? '' : ` = ${t.default}`}`;

export const parameterText = (p: DeclaredParameter): string =>
  `${p.rest ? '...' : ''}${p.name}${p.optional ? '?' : ''}: ${p.type}`;

export const typeParametersText = (signature: FunctionSignature): string =>
  signature.typeParameters.length === 0
    ? ''
    : `<${signature.typeParameters.map(typeParameterText).join(', ')}>`;

export const flatSignature = (signature: FunctionSignature): string =>
  `declare function ${signature.name}${typeParametersText(signature)}(` +
  `${signature.parameters.map(parameterText).join(', ')}): ${signature.result}`;

const CONTINUES = /(?:[|&?:,<=]|=>)$/;
const CONTINUED_BY = /^\s*[?:|&]\s/;

export function statementEnd(lines: readonly string[], start: number): number {
  let depth = 0;
  let annotated = false;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i]!;
    for (let j = 0; j < line.length; j++) {
      const c = line[j]!;
      if (c === "'" || c === '"') j = skipQuoted(line, j);
      else if (c === '>' && line[j - 1] === '=') continue;
      else if (isOpening(c)) depth++;
      else if (isClosing(c)) depth--;
      else if (c === ':' && depth === 0) annotated = true;
    }
    if (depth === 0 && annotated && !CONTINUES.test(line.trimEnd())) {
      if (!CONTINUED_BY.test(lines[i + 1] ?? '')) return i;
    }
  }
  throw new Error(`declared-function: unterminated declaration at line ${String(start + 1)}`);
}
