// Verifies: Rule 5.1
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { verdictOf } from './two-reading-consumer.js';

const T = '(3000000000 | 0)';
const TEXT = '3000000000 | 0';
const TREE = `(${TEXT})`;

const program = (decls: string, result: string, body: string): string =>
  `"use typeshade";\n${decls}\nexport function t(ii: i32, vi: u32): ${result} {\n  ${body}\n}\n`;

const refusal = (reader: string, edit = true): string =>
  `"${TEXT}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "${reader}" ` +
  `does not say which value it means.${edit ? ` Write "u32(${TEXT})" for the u32 value.` : ''}`;

describe('a consumer that no rule names is refused (change 0202, Amendment 4)', () => {
  const cases: readonly (readonly [string, string, string])[] = [
    ['a switch', `switch (${T}) { case 1: return vi; } return vi;`, 'switch'],
  ];
  for (const [name, body, reader] of cases) {
    it(`refuses ${name} and takes the conversion`, () => {
      const source = program('', 'u32', body);
      bothRefuse(source, 'TS8003', refusal(reader));
      bothTake(program('', 'u32', body.replace(T, `u32(${TEXT})`)));
    });
  }

  it('takes a unary plus, which converts nothing', () => {
    bothTake(program('', 'u32', `let a = +${T}; return vi;`));
    bothTake(program('', 'u32', `return u32(+${T});`));
  });

  it('refuses the value behind a unary plus at a written type', () => {
    bothRefuse(
      program('', 'u32', `return +${T};`),
      'TS8003',
      `"+${TREE}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for the result of "t" does not say which value it means. Write "u32(+${TREE})" for the u32 value.`,
    );
  });

  it('refuses a compound divide whose divisor it cannot prove beside a typed peer', () => {
    bothRefuse(
      program('', 'i32', 'let s: i32 = ii; s /= (((-(5 | 0)) >> vi) >> (~(1 | 2))); return s;'),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "((-(5 | 0)) >> vi) >> (~(1 | 2))" agree, so the "/=" does not say which value it means.',
    );
  });

  it('is total: a consumer kind that does not exist is refused', () => {
    const consumer = { kind: 9999 as SyntaxKind };
    const node = { kind: SyntaxKind.Identifier, parent: consumer } as unknown as Node;
    expect(verdictOf(node)).toEqual({ kind: 'refuse', at: consumer as unknown as Node });
  });

  it('refuses every consumer kind outside the list', () => {
    const listed = new Set([
      SyntaxKind.NonNullExpression,
      SyntaxKind.ParenthesizedExpression,
      SyntaxKind.SatisfiesExpression,
      SyntaxKind.ExpressionStatement,
      SyntaxKind.VoidExpression,
      SyntaxKind.ArrayLiteralExpression,
    ]);
    const read = new Set([
      SyntaxKind.BinaryExpression,
      SyntaxKind.PrefixUnaryExpression,
      SyntaxKind.PostfixUnaryExpression,
      SyntaxKind.ConditionalExpression,
      SyntaxKind.ForStatement,
      SyntaxKind.ForOfStatement,
      SyntaxKind.CallExpression,
      SyntaxKind.NewExpression,
      SyntaxKind.PropertyAccessExpression,
      SyntaxKind.ElementAccessExpression,
      SyntaxKind.VariableDeclaration,
      SyntaxKind.PropertyDeclaration,
      SyntaxKind.BindingElement,
      SyntaxKind.Parameter,
      SyntaxKind.ReturnStatement,
      SyntaxKind.ArrowFunction,
      SyntaxKind.PropertyAssignment,
      SyntaxKind.ShorthandPropertyAssignment,
      SyntaxKind.SpreadAssignment,
      SyntaxKind.SpreadElement,
    ]);
    const count = SyntaxKind.Count;
    for (let kind = 0; kind < count; kind++) {
      if (listed.has(kind) || read.has(kind)) continue;
      const consumer = { kind: kind as SyntaxKind };
      const node = { kind: SyntaxKind.Identifier, parent: consumer } as unknown as Node;
      expect([SyntaxKind[kind], verdictOf(node).kind]).toEqual([SyntaxKind[kind], 'refuse']);
    }
  });
});

describe('a carrier, a conversion and a discard are taken (change 0202)', () => {
  const taken: readonly (readonly [string, string, string])[] = [
    ['a conversion to u32', '', `return u32(${T});`],
    ['a conversion to i32', '', `let h = 1 << 30; return u32(i32(h + h));`],
    ['a mask the walk proves', '', `const k: u32 = ${T} & 0xFF; return k;`],
    ['the update of a for', '', `let i = ${T}; for (let k = 0; k < 3; i++, k++) {} return vi;`],
    ['an untyped let', '', `let a = ${T}; return u32(a);`],
    ['the arms of a conditional', '', `return u32(vi > 1 ? ${T} : ${T});`],
    ['a non-null assertion', '', `let a = ${T}; return u32(a!);`],
    ['unary minus and tilde', '', `let a = -${T}; let b = ~${T}; return u32(a) + u32(b);`],
    ['a sum beside a typed u32', '', `let a = ${T} + vi; return u32(a);`],
    ['an element of a list', '', `let a = [${T}]; return u32(a[0]);`],
    ['an assignment to an untyped let', '', `let a = 0; a = ${T}; return u32(a);`],
    ['a compound store to an untyped let', '', `let a = ${T}; a += 1; return u32(a);`],
    ['an increment of an untyped let', '', `let a = ${T}; a++; return u32(a);`],
    ['an untyped parameter', 'function g(x) { return u32(x); }', `return g(${T});`],
    ['a result with no written type', `function mk() { return ${TEXT}; }`, `return u32(mk());`],
    [
      'a generic argument',
      'function g<T>(x: T): T { return x; }',
      `const q = g(${T}); return u32(q);`,
    ],
    [
      'the start of a reduce',
      '',
      `const xs = [u32(1)]; return u32(xs.reduce((a, b) => a + b, ${T}));`,
    ],
  ];
  const shifts: readonly (readonly [string, string, string])[] = [
    ['a shift amount', '', `let a = ${T}; return vi >> a;`],
    ['a shift amount of a compound store', '', `let r: u32 = vi; r >>= ${T}; return r;`],
    ['an argument of select', '', `return u32(select(9, ${T}, vi > 3));`],
    [
      'an argument of a builtin whose result is read',
      '',
      `let a = (1 << 30) | 0; return u32(i32(reverseBits(reverseBits(a)) * 2));`,
    ],
  ];
  for (const [name, decls, body] of [...taken, ...shifts]) {
    it(`takes ${name}`, () => {
      bothTake(program(decls, 'u32', body));
    });
  }
});

describe('a position the written-type list cannot resolve is refused, not passed (change 0202)', () => {
  it('says one diagnostic for an unknown function', () => {
    bothRefuse(
      program('', 'u32', `nope(${T}); return vi;`),
      'TS8004',
      'Unknown function "nope". Declare it in this file, or import it from another shader module.',
    );
  });

  it('says one diagnostic for a method on a refused declaration', () => {
    bothRefuse(
      program('', 'u32', `const m = new Map<i32, u32>(); m.set(1, ${T}); return vi;`),
      'TS8035',
      '"Map" is a type, not a value: the library declares it for TypeScript\'s own use.',
    );
  });
});

const S = 'interface S { v: u32 }';
const written = (place: string): string =>
  `"${TEXT}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written ` +
  `for ${place} does not say which value it means. Write "u32(${TEXT})" for the u32 value.`;

describe('a place the written-type list returns from without a check is refused (change 0202)', () => {
  it('refuses a written field filled in a literal that a function returns', () => {
    const source = (v: string) =>
      program(
        `${S}\nfunction g(s: S): u32 { return s.v; }\nfunction mk() { return { v: ${v} }; }`,
        'u32',
        'return g(mk());',
      );
    bothRefuse(source(TREE), 'TS8003', written('"v" of "S"'));
    bothTake(source(`u32(${TEXT})`));
  });

  it('refuses a written field filled in a literal that a list holds', () => {
    const source = (v: string) =>
      program(
        `${S}\nfunction g(s: S): u32 { return s.v; }`,
        'u32',
        `const a = [{ v: ${v} }]; return g(a[0]);`,
      );
    bothRefuse(source(TREE), 'TS8003', written('"v" of "S"'));
    bothTake(source(`u32(${TEXT})`));
  });

  it('refuses a value stored into a union parameter', () => {
    const decls = 'function g(x: u32 | i32): u32 { return u32(x); }';
    bothRefuse(program(decls, 'u32', `return g(${T});`), 'TS8003', refusal('g'));
    bothTake(program(decls, 'u32', `return g(u32(${TEXT}));`));
  });

  it('takes a parameter whose type the function type it is passed to writes', () => {
    bothTake(
      program(
        'type F = (x: u32) => u32;\nfunction g(f: F): u32 { return f(u32(1)); }',
        'u32',
        'return g((x) => x + u32(1 | 2));',
      ),
    );
  });
});

describe('a body that is never lowered is not judged (change 0202)', () => {
  it('takes a method that no call reaches', () => {
    bothTake(
      program(
        'class B { m(x): f32 { const v = 3000000000 | 0; return f32(v) + f32(x); } }',
        'f32',
        'return 1.;',
      ),
    );
  });
});

describe('one refusal does not hide an unrelated mistake (change 0202)', () => {
  const switched = 'function f(p) { switch (p) { default: return 0; } }\n';
  const program = (body: string, top = ''): string =>
    `"use typeshade";\n${top}export function t(ii: i32, vi: u32): i32 {\n  ${body}\n}\n`;
  const read = (text: string, u32: number, ts: number, reader: string, edit: string): string =>
    `"${text}" is ${String(u32)} on its u32 bits and ${String(ts)} in TypeScript, so the ${reader} ` +
    `does not say which value it means. Write "${edit}" for the u32 value.`;

  it('keeps a later mistake beside a refused parameter use', () => {
    bothRefuse(
      program('let k: u32 = 3000000000 | 0;\n  return f(2500000000 | 0);', switched),
      'TS8003',
      [
        read('p', 2500000000, -1794967296, '"switch"', 'u32(p)'),
        read(
          '3000000000 | 0',
          3000000000,
          -1294967296,
          '"u32" written for "k"',
          'u32(3000000000 | 0)',
        ),
      ],
    );
  });

  it('keeps a mistake that shares only an agreeing declaration', () => {
    bothRefuse(
      program(
        'let n = 1;\n  let p: u32 = (3000000000|0) + n;\n' +
          '  switch (2500000000 | n) { default: return 0; }',
      ),
      'TS8003',
      [
        read(
          '(3000000000|0) + n',
          3000000001,
          -1294967295,
          '"u32" written for "p"',
          'u32((3000000000|0) + n)',
        ),
        read('2500000000 | n', 2500000001, -1794967295, '"switch"', 'u32(2500000000 | n)'),
      ],
    );
  });
});

const SHOWN = '/p/two-readings-shown.shade.ts';
const RESULT = (written: string): string =>
  `"use typeshade";\nfunction mk()${written} { return 3000000000 | 0; }\n` +
  'export function t(): u32 { return u32(mk()); }\n';

describe('a compile reads its own text, after the editor read the same tree', () => {
  it('refuses the written type that the editor projected, and takes the text without it', () => {
    const codesOf = (fileName: string, text: string): string[] =>
      compile(text, { fileName }).diagnostics.map((d) => d.message);
    const fresh = codesOf('/p/two-readings-fresh.shade.ts', RESULT(': u32'));
    expect(fresh).toHaveLength(1);
    const service = createTypeshadeLanguageService();
    service.openDocument(SHOWN, RESULT(''));
    const shown = (): string[] => service.getDiagnostics(SHOWN).map((d) => d.message);
    try {
      expect(shown()).toEqual([]);
      expect(codesOf(SHOWN, RESULT(': u32'))).toEqual(fresh);
      expect(codesOf(SHOWN, RESULT(': u32'))).toEqual(fresh);
      expect(shown()).toEqual([]);
      service.updateDocument(SHOWN, RESULT(': u32'));
      expect(shown()).toEqual(fresh);
      expect(codesOf(SHOWN, RESULT(''))).toEqual([]);
      expect(shown()).toEqual(fresh);
    } finally {
      service.closeDocument(SHOWN);
    }
  });
});
