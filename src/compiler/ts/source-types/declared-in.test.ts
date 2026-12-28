import { describe, expect, it } from 'bun:test';
import type { Node, SourceFile } from 'typescript/ast';
import { isBlock, isFunctionDeclaration, isIdentifier } from 'typescript/ast/is';
import { compile } from '../compile.js';
import { parseSourceFile } from '../program/source-file.js';
import { Reader } from '../source-types.js';

function blockOf(file: SourceFile) {
  const fn = file.statements.find(isFunctionDeclaration);
  if (fn?.body === undefined || !isBlock(fn.body)) throw new Error('no function');
  return fn.body;
}

const names = (count: number): string =>
  `const c0 = start;\n${Array.from({ length: count }, (_, i) => `const c${i + 1} = c${i};`).join('\n')}`;

describe('the declaration of a name', () => {
  it('is found without reading the statements of a block again', () => {
    const file = parseSourceFile('m.shade.ts', `function f(start: f32) {\n${names(100)}\n}`);
    const body = blockOf(file);
    const { statements } = body;
    let reads = 0;
    Object.defineProperty(body, 'statements', {
      get: () => {
        reads++;
        return statements;
      },
    });
    const reader = new Reader(file);
    const found: (string | undefined)[] = [];
    const visit = (n: Node): void => {
      if (isIdentifier(n)) found.push(reader.declOf(n.text, n)?.name?.getText(file));
      n.forEachChild(visit);
    };
    statements.forEach(visit);
    expect(found).toHaveLength(202);
    expect(new Set(found).size).toBe(102);
    expect(reads).toBeLessThanOrEqual(1);
  });

  it('is the first one of a scope, a parameter, a loop name or a part of a pattern', () => {
    const file = parseSourceFile(
      'm.shade.ts',
      'function f(p: f32) { const { a, b: [c] } = p; for (const i of a) { const p = i; p; } p; a; c; }',
    );
    const reader = new Reader(file);
    const kinds: string[] = [];
    const visit = (n: Node): void => {
      if (isIdentifier(n) && n.parent.kind !== undefined && !isDeclared(n))
        kinds.push(`${n.text}: ${reader.declOf(n.text, n)?.getText(file) ?? 'none'}`);
      n.forEachChild(visit);
    };
    const isDeclared = (n: Node): boolean => (n.parent as { name?: Node }).name === n;
    visit(blockOf(file));
    expect(kinds).toEqual([
      'b: none',
      'p: p: f32',
      'a: a',
      'i: i',
      'p: p = i',
      'p: p: f32',
      'a: a',
      'c: c',
    ]);
  });
});

describe('a chain of second names', () => {
  const visits = (count: number): number => {
    const source = `"use typeshade";
class Cell { v: f32 = 0.; }
function add(c: Cell): void { c.v += 1.; }
declare const out: storage<array<f32>, 'read_write'>;
function run(): f32 { const start = new Cell();\n${names(count)}\nadd(c${count}); return start.v; }
@compute([1]) export function main(): void { out[0] = run(); }`;
    let proto = Object.getPrototypeOf(blockOf(parseSourceFile('m.shade.ts', 'function f() {}')));
    while (!Object.hasOwn(proto, 'forEachChild')) proto = Object.getPrototypeOf(proto);
    const original = proto.forEachChild;
    let made = 0;
    proto.forEachChild = function (this: Node, ...given: unknown[]) {
      made++;
      return original.apply(this, given);
    };
    try {
      expect(compile(source).diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    } finally {
      proto.forEachChild = original;
    }
    return made;
  };

  it('costs no more than the square of its length', () => {
    const [half, whole] = [visits(60), visits(120)];
    expect(whole / half).toBeLessThan(4.2);
  });
});
