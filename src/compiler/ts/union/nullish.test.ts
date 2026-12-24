// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const START = `let n = 0.; const inc = (): f32 => { n = n + 1.; return n; }; const w = new W();
const num = (x: f32 | bool): f32 => { if (typeof x === "number") { return x; } return x ? 11. : 12.; };
`;
const DECLARED = 'class W { u: f32 | bool | undefined = 1.; q: f32 = 1.; }\n';

describe('"??" on a union takes the right side when the union is absent', () => {
  for (const value of ['2.', 'true', 'undefined'])
    for (const tail of [
      'return num(u ?? 7.);',
      'return num(u ?? false);',
      'return num(u ?? inc()) * 10. + n;',
      'const x: f32 | bool = u ?? 7.; return num(x);',
      'const x = u ?? undefined; return x === undefined ? 3. : 4.;',
      'return num(u ?? w.u ?? 7.);',
    ])
      it(`${tail} with ${value}`, () => {
        agreesWithTypeScript(
          `${START}let u: f32 | bool | undefined = 5.; if (w.q > 0.) { u = ${value}; } ${tail}`,
          DECLARED,
        );
      });

  it('reads null as absent', () => {
    agreesWithTypeScript(
      `${START}let u: f32 | bool | null | undefined = 5.; if (w.q > 0.) { u = null; } return num(u ?? 7.);`,
      DECLARED,
    );
  });

  for (const clears of ['u = undefined;', 'n = 1.;'])
    it(`reads the state of an assigned union again after a call that runs ${clears}`, () => {
      agreesWithTypeScript(
        `${START}let u: f32 | bool | undefined = 5.; const cl = (): void => { ${clears} }; u = 2.; cl(); return num(u ?? 7.);`,
        DECLARED,
      );
    });

  for (const [int, right] of [
    ['i32', '5'],
    ['i32', '-5'],
    ['i32', '(2 + 3)'],
    ['u32', '5'],
  ] as const)
    for (const value of ['true', 'undefined'])
      it(`reads ${right} as the ${int} member beside ${value}`, () => {
        agreesWithTypeScript(
          `const o = new O(); if (o.q > 0.) { o.u = ${value}; } let s = 1.; s += of(o.u ?? ${right}); ` +
            `const x: ${int} | bool = o.u ?? ${right}; if (typeof x === "number") { s += f32(x) * 10.; } return s;`,
          `class O { u: ${int} | bool | undefined = false; q: f32 = 1.; }\n` +
            `function of(o: ${int} | bool | undefined): f32 { return o === undefined ? 9. : 3.; }\n`,
        );
      });

  for (const value of ['true', 'undefined'])
    it(`goes where an absent value may stand, with ${value}`, () => {
      agreesWithTypeScript(
        `const w = new W(); if (w.q > 0.) { w.u = ${value}; } w.u = w.u ?? 5.; ` +
          'const y: f32 | bool | undefined = w.u ?? 5.; return of(w.u) * 100. + of(or5(w.u)) * 10. + of(y);',
        `${DECLARED}function of(o: f32 | bool | undefined): f32 { return o === undefined ? 9. : 3.; }\n` +
          'function or5(v: f32 | bool | undefined): f32 | bool | undefined { return v ?? 5.; }\n',
      );
    });

  it('refuses a right side that is no member of the union', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade";\n${DECLARED}export function f(): f32 { const w = new W(); const x = w.u ?? vec2(1.); return 1.; }`,
    );
    const sentence =
      'typeshade TS8003: "??" gives f32 | bool from "w.u" and vec2 from "vec2(1.)", and a value has one type.';
    expect(compiler).toEqual([sentence]);
    expect(editor).toEqual([sentence]);
  });
});
