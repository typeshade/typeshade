import { SWIZZLE_NAME } from '../../core/ir/lanes.js';
import { lexShader } from '../../core/shader-lex.js';

export type Target = 'wgsl' | 'glsl';

export type Role = 'global' | 'local' | 'member' | 'fixed';

export interface Token {
  readonly text: string;
  readonly chunk: number;
  readonly role: Role | undefined;
}

const WGSL_DECLARERS = new Set(['fn', 'struct', 'let', 'var', 'const', 'override', 'alias']);
const NOT_A_TYPE = new Set(['return', 'else', 'case']);
const KEYWORDS = new Set(
  'if else for while do switch case default break continue return discard float int uint bool void'.split(
    ' ',
  ),
);
const AFTER_GLSL_NAME = new Set(['=', ';', '(', ',', ')', '[', '{']);

export const isName = (text: string): boolean => /^[A-Za-z_]/.test(text);

interface Scanned {
  readonly words: readonly string[];
  readonly chunkOf: readonly number[];
  readonly nested: readonly boolean[];
}

function scan(source: string): Scanned {
  const words = lexShader(source).map((t) => t.text);
  const chunkOf: number[] = [];
  const nested: boolean[] = [];
  let depth = 0;
  let chunk = 0;
  for (const word of words) {
    if (word === ')' || word === '}') depth--;
    chunkOf.push(chunk);
    nested.push(depth > 0);
    if (word === '(' || word === '{') depth++;
    if (depth === 0 && (word === '}' || word === ';')) chunk++;
  }
  return { words, chunkOf, nested };
}

function declares(words: readonly string[], i: number, target: Target): boolean {
  if (KEYWORDS.has(words[i]!)) return false;
  const before = words[i - 1] ?? '';
  const after = words[i + 1] ?? '';
  if (target === 'wgsl') {
    const templated = before === '>' && words.slice(Math.max(0, i - 6), i).includes('var');
    return WGSL_DECLARERS.has(before) || templated || (after === ':' && before !== 'case');
  }
  const typed = (isName(before) && !NOT_A_TYPE.has(before)) || before === ']' || before === '}';
  return typed && AFTER_GLSL_NAME.has(after);
}

export function tokensOf(source: string, target: Target): Token[] {
  const { words, chunkOf, nested } = scan(source);
  const functions = new Set<number>();
  const structs = new Set<number>();
  words.forEach((word, i) => {
    if (word === 'struct') structs.add(chunkOf[i]!);
    const opens =
      target === 'wgsl' ? word === 'fn' : word === '(' && declares(words, i - 1, target);
    if (opens && !nested[i]) functions.add(chunkOf[i]!);
  });
  const globals = new Set<string>();
  const locals = new Set<string>();
  words.forEach((word, i) => {
    if (!isName(word) || !declares(words, i, target)) return;
    const chunk = chunkOf[i]!;
    if (nested[i] && functions.has(chunk)) locals.add(`${chunk} ${word}`);
    else if (!nested[i] || !structs.has(chunk)) globals.add(word);
  });
  return words.map((text, i) => {
    const chunk = chunkOf[i]!;
    let role: Role | undefined;
    if (isName(text)) {
      if (words[i - 1] === '.') role = SWIZZLE_NAME.test(text) ? 'fixed' : 'member';
      else if (nested[i] && structs.has(chunk) && declares(words, i, target)) role = 'member';
      else if (nested[i] && locals.has(`${chunk} ${text}`)) role = 'local';
      else role = globals.has(text) ? 'global' : 'fixed';
    }
    return { text, chunk, role };
  });
}

export function declaredNames(source: string, target: Target): Set<string> {
  return new Set(
    tokensOf(source, target)
      .filter((t) => t.role === 'local' || t.role === 'global')
      .map((t) => t.text),
  );
}
