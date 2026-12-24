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
