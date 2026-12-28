// Verifies: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';

const HEAD = `"use typeshade";
type S3 = "a" | "b" | "c";
`;

const READ = 'return r === "c" ? 3. : r === "b" ? 2. : 1.;';

const program = (declarations: string, body = 'return 0.;'): string =>
  `${HEAD}${declarations}\nexport function t(k: f32): f32 { ${body} }`;

function saysNotYet(source: string, from: string, to: string): void {
  const sentence = `typeshade TS8099: A value of type ${from} as ${to} is not supported yet.`;
  const halves = bothHalves(source);
  expect(halves.compiler).toContain(sentence);
  expect(halves.editor).toContain(sentence);
}

const NARROW: [string, string][] = [
  ['"a" | "c"', 'c'],
  ['"b" | "c"', 'c'],
  ['"a" | "b"', 'b'],
];

const POSITIONS: [string, (pick: string) => string][] = [
  ['return', (pick) => `function pf(): X { return ${pick}; }`],
  ['const', (pick) => `function pf(): X { const q: X = ${pick}; return q; }`],
  [
    'field',
    (pick) => `interface O { g: X }\nfunction pf(): X { const o: O = { g: ${pick} }; return o.g; }`,
  ],
];

const PICKS: [string, string][] = [
  ['one function', 's'],
  ['one of two', '1. > 0. ? s : s2'],
];

const READS_RESULT = `const v = pf(); const r: S3 = v(k) ?? "a"; ${READ}`;

describe('a key is not lifted into an optional of a function type', () => {
  for (const [narrow, member] of NARROW) {
    for (const [position, declare] of POSITIONS) {
      it.each(PICKS)(`a result of ${narrow}, in a ${position}, %s`, (_, pick) => {
        const made = ['s', 's2']
          .map((n) => `function ${n}(a: f32): N { return "${member}"; }`)
          .join('\n');
        const source = program(
          `type N = ${narrow};\ntype X = (a: f32) => S3 | undefined;\n${made}\n${declare(pick)}`,
          READS_RESULT,
        );
        saysNotYet(source, '(p1: f32) => u32', '(p1: f32) => u32 | undefined');
      });
    }

    it(`a parameter passed ${narrow} where the function takes it or nothing`, () => {
      const source = program(
        `type N = ${narrow};\ntype X = (a: N) => f32;\n` +
          `function s(a: S3 | undefined): f32 { const r: S3 = a ?? "a"; ${READ} }\n` +
          `function pf(): X { return s; }`,
        `const v = pf(); return v("${member}");`,
      );
      expect(bothHalves(source).compiler.join()).toContain('is not supported yet.');
      expect(bothHalves(source).editor.join()).toContain('is not supported yet.');
    });
  }

  it.each([
    [
      'a static method',
      'class C { static s(a: f32): N { return "c"; } }\nfunction pf(): X { return C.s; }',
    ],
    [
      'a method',
      'class C { s(a: f32): N { return "c"; } }\nfunction pf(): X { const c = new C(); return c.s; }',
    ],
    [
      'a held value',
      'type Y = (a: f32) => N;\nfunction s(a: f32): N { return "c"; }\nfunction pf(): X { const h: Y = s; return h; }',
    ],
  ])('%s', (_, declarations) => {
    saysNotYet(
      program(
        `type N = "a" | "c";\ntype X = (a: f32) => S3 | undefined;\n${declarations}`,
        READS_RESULT,
      ),
      '(p1: f32) => u32',
      '(p1: f32) => u32 | undefined',
    );
  });
});

describe('a key is not handed on to a function type of another number of parameters', () => {
  const made = 'type N = "a" | "c";\nfunction d(a: f32, b: f32 = 1.): N { return "c"; }\n';

  it.each([
    [
      'function pf(): (a: f32) => S3 { return d; }',
      '(p1: f32, p2: f32) => u32',
      '(p1: f32) => u32',
    ],
    [
      'function pf(): (a: f32, b: f32, c: f32) => S3 { const h = d; return h; }',
      '(p1: f32, p2: f32) => u32',
      '(p1: f32, p2: f32, p3: f32) => u32',
    ],
  ])('%s', (declaration, from, to) => {
    saysNotYet(program(`${made}${declaration}`), from, to);
  });

  it('a constant of the file', () => {
    const halves = bothHalves(program(`${made}const g: (a: f32) => S3 = d;`, 'return 0.;'));
    expect(halves.compiler.join()).toContain('is not supported yet.');
    expect(halves.editor.join()).toContain('is not supported yet.');
  });
});
