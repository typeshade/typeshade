import type { Token } from './tokens.js';

export const CONSTRUCT_CLASSES = [
  'struct-field',
  'parameter',
  'module-variable',
  'local',
  'function',
  'call',
  'entry',
  'decorator',
  'builtin-literal',
  'import',
  'member-access',
  'math-call',
  'type-name',
] as const;

const KEYWORDS = new Set([
  'if',
  'for',
  'while',
  'switch',
  'return',
  'function',
  'const',
  'let',
  'var',
  'import',
  'export',
  'from',
  'as',
  'class',
  'interface',
  'type',
  'new',
  'else',
  'case',
  'typeof',
  'void',
  'of',
  'in',
]);

type BraceKind = 'type' | 'block';

export function classesOf(tokens: readonly Token[]): ReadonlyMap<number, readonly string[]> {
  const out = new Map<number, string[]>();
  const add = (index: number, name: string): void => {
    const list = out.get(index) ?? [];
    list.push(name);
    out.set(index, list);
  };
  const braces: BraceKind[] = [];
  const parens: boolean[] = [];
  let pendingType = false;
  let inImport = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const prev = tokens[i - 1];
    const next = tokens[i + 1];
    if (t.kind === 'punct') {
      if (t.text === '{') {
        braces.push(pendingType ? 'type' : 'block');
        pendingType = false;
      } else if (t.text === '}') braces.pop();
      else if (t.text === '(') {
        const before = tokens[i - 1];
        const beforeBefore = tokens[i - 2];
        parens.push(
          before?.kind === 'id' &&
            (beforeBefore?.text === 'function' ||
              braces[braces.length - 1] === 'type' ||
              beforeBefore?.text === 'static'),
        );
      } else if (t.text === ')') parens.pop();
      else if (t.text === ';') pendingType = false;
      continue;
    }
    if (t.kind !== 'id') continue;
    if (t.text === 'class' || t.text === 'interface') pendingType = true;
    if (t.text === 'type' && next?.kind === 'id') pendingType = true;
    if (t.text === 'import') inImport = true;
    if (t.text === 'from') inImport = false;
    if (KEYWORDS.has(t.text)) continue;
    if (inImport && prev?.text !== 'as') add(i, 'import');
    if (prev?.text === '@') add(i, 'decorator');
    if (prev?.text === '.') {
      add(i, 'member-access');
      if (tokens[i - 2]?.text === 'Math' && next?.text === '(') add(i, 'math-call');
    }
    if (t.text === 'builtin' && next?.text === '<') add(i, 'builtin-literal');
    if (prev?.text === 'function') {
      add(i, 'function');
      const lead = tokens.slice(Math.max(0, i - 4), i).some((x) => x.text === '@');
      if (lead) add(i, 'entry');
    } else if (next?.text === '(' && prev?.text !== '.' && prev?.text !== '@') add(i, 'call');
    if (prev?.text === 'const' || prev?.text === 'let') {
      add(i, braces.length === 0 && parens.length === 0 ? 'module-variable' : 'local');
    }
    const field = braces[braces.length - 1] === 'type' && parens.length === 0;
    if ((next?.text === ':' || (next?.text === '?' && tokens[i + 2]?.text === ':')) && field) {
      add(i, 'struct-field');
    }
    if (
      parens[parens.length - 1] &&
      (next?.text === ':' || next?.text === ',' || next?.text === ')')
    ) {
      add(i, 'parameter');
    }
    if (prev?.text === ':' && next?.text !== ':') add(i, 'type-name');
  }
  return out;
}
