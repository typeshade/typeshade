// Verifies: Rule 8.29 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';

const KINDS = {
  number: 'static m: f32 = 2.;',
  held: 'static m: F = g1;',
  arrow: 'static m = (a: f32): f32 => a + 3.;',
  method: 'static m(a: f32): f32 { return a + 4.; }',
  getter: 'static get m(): f32 { return 5.; }',
  setter: 'static set m(x: f32) {}',
};
type Kind = keyof typeof KINDS;

const CALL = 'static m(a: f32): f32;';
const GET = 'static get m(): f32;';
const SET = 'static set m(x: f32);';
const FIELD =
  '/** Not callable from host code: "B.m" is a static field, and a host reads no static ' +
  'field of a class. */ static m: never;';

function linesOf(classes: string): string {
  const source = `"use typeshade";
type F = (a: f32) => f32;
function g1(a: f32): f32 { return a + 1.; }
${classes}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(g1(1.), 0., 0., 1.);
}
`;
  const { compiler, editor } = bothHalves(source);
  const isExpected = (line: string): boolean =>
    line.startsWith("typescript 2417: Class static side 'typeof ");
  expect([...compiler, ...editor].filter((line) => !isExpected(line))).toEqual([]);
  const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: '/app/runtime.ts' });
  expect(face.diagnostics).toEqual([]);
  const view = (face.view ?? '').split('export declare class B {')[1]?.split('\n}')[0] ?? '';
  return view.replace('constructor();', '').replace(/\s+/g, ' ').trim();
}

const over = (base: Kind, own: string): string =>
  linesOf(`class A { ${KINDS[base]} }\nexport class B extends A { ${own} }`);

describe('a static of a class the host sees, over a static of its base', () => {
  const shown: readonly (readonly [Kind, Readonly<Record<Kind, string>>, string])[] = [
    [
      'method',
      { number: FIELD, held: FIELD, arrow: CALL, method: CALL, getter: GET, setter: SET },
      CALL,
    ],
    [
      'getter',
      { number: FIELD, held: FIELD, arrow: FIELD, method: CALL, getter: GET, setter: SET },
      GET,
    ],
    [
      'setter',
      { number: FIELD, held: FIELD, arrow: FIELD, method: CALL, getter: GET, setter: SET },
      SET,
    ],
    ['number', { number: '', held: '', arrow: '', method: CALL, getter: GET, setter: SET }, ''],
    ['held', { number: '', held: '', arrow: '', method: CALL, getter: GET, setter: SET }, ''],
    ['arrow', { number: '', held: '', arrow: '', method: CALL, getter: GET, setter: SET }, ''],
  ];
  for (const [base, byOwn, inherited] of shown) {
    it(`${base}: inherited as it is`, () => {
      expect(over(base, '')).toBe(inherited);
    });
    for (const own of Object.keys(KINDS) as Kind[]) {
      it(`${base}: hidden by a ${own}`, () => {
        expect(over(base, KINDS[own])).toBe(byOwn[own]);
      });
    }
  }

  it('is the nearest one of a longer chain, once', () => {
    const chain = (a: Kind, m: Kind, b: string): string =>
      linesOf(
        `class A { ${KINDS[a]} }\nclass M extends A { ${KINDS[m]} }\n` +
          `export class B extends M { ${b} }`,
      );
    expect(chain('method', 'number', '')).toBe(FIELD);
    expect(chain('number', 'method', '')).toBe(CALL);
    expect(chain('getter', 'number', KINDS.method)).toBe(CALL);
    expect(chain('getter', 'method', KINDS.arrow)).toBe(CALL);
  });

  it('is not hidden by a field of the instance or by a private name', () => {
    expect(over('method', 'm: f32 = 0.;')).toBe(`m: f32; ${CALL}`);
    expect(
      linesOf(
        'class A { static get #v(): f32 { return 1.; } static r(): f32 { return A.#v; } }\n' +
          'export class B extends A { static #v: f32 = 2.; static q(): f32 { return B.#v; } }',
      ),
    ).toBe('static q(): f32; static r(): f32;');
  });

  it('gives a class merged with a namespace no class view, whatever the namespace exports', () => {
    for (const member of ['const m: f32 = 2.;', 'function m(a: f32): f32 { return a; }']) {
      expect(
        linesOf(
          `class A { ${KINDS.method} }\nexport class B extends A { }\n` +
            `export namespace B { export ${member} }`,
        ),
      ).toBe('');
    }
  });
});
