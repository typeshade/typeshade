import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const HEAD = `"use typeshade";
declare function h(x: f32): f32;
@pure declare function p(x: f32): f32;
declare const e: extern<f32>;
declare const g: uniform<f32>;
declare const t: texture_2d<f32>;
declare const sm: sampler;
function done(k: f32): bool { return k > 3.; }
`;

const fragment = (body: string, helpers = ''): string => `${HEAD}${helpers}@fragment
export function fs(q: location<0, vec2>): vec4 {
  ${body}
}`;

const compute = (body: string): string => `${HEAD}let w: workgroup<f32>;
@compute([4]) export function main(lid: builtin<"local_invocation_id">): void {
  ${body}
}`;

const entryOf = (source: string): string => {
  const wgsl = bothTake(source).result.wgsl!;
  return wgsl.slice(wgsl.indexOf('fn fs('));
};

const UNKNOWN: readonly (readonly [string, string])[] = [
  ['a host function', 'h(1.) > 0.'],
  ['a @pure host function', 'p(1.) > 0.'],
  ['an extern', 'e > 0.'],
  ['a function of the file', 'done(g)'],
];

const early = (c: string): string => `if (${c}) { return vec4(1.); }`;
const late = 'if (q.x > 0.) { return vec4(2.); }';
const last = 'return vec4(dpdx(q.y));';

const SHAPES: readonly (readonly [string, (c: string) => string])[] = [
  ['two returns', (c) => `${early(c)}\n${late}\n${last}`],
  ['a nested return', (c) => `${early(c)}\nif (g > 0.) { ${late} }\n${last}`],
  [
    'returns in the cases of a switch',
    (c) =>
      `switch (i32(g)) { case 0: { ${early(c)} break; } case 1: { ${late} break; } default: { break; } }\n${last}`,
  ],
  ['returns in a loop', (c) => `for (let i = 0; i < 4; i++) { ${early(c)}\n${late} }\n${last}`],
  [
    'a return after a loop that returns',
    (c) => `for (let i = 0; i < 4; i++) { ${early(c)} }\n${late}\n${last}`,
  ],
  [
    'a loop with a non-uniform return after the unknown one',
    (c) => `${early(c)}\nfor (let i = 0; i < 4; i++) { ${late} }\n${last}`,
  ],
  [
    'a sample with an implicit level',
    (c) => `${early(c)}\n${late}\nreturn textureSample(t, sm, q);`,
  ],
];

// Why: Tint of Chromium 159 refuses the WGSL of each of these as `main` wrote it (issue 3307),
// measured on 2026-12-28.
describe('a return under an unknown value does not hide a later non-uniform one', () => {
  for (const [source, cond] of UNKNOWN) {
    it.each(SHAPES)(`%s, after ${source}: the call moves before the first return`, (_, body) => {
      const text = entryOf(fragment(body(cond)));
      const moved = text.search(/dpdx\(/);
      expect(moved).toBeGreaterThan(0);
      expect(moved).toBeLessThan(text.indexOf('return'));
    });
  }

  it('moves a derivative inside a called function', () => {
    const f = `function f(x: f32, y: f32): f32 { if (h(1.) > 0.) { return 1.; } if (y > 0.) { return 2.; } return dpdx(x); }\n`;
    const wgsl = bothTake(fragment('return vec4(f(q.y, q.x));', f)).result.wgsl!;
    const text = wgsl.slice(wgsl.indexOf('fn f('));
    expect(text.indexOf('dpdx(')).toBeGreaterThan(0);
    expect(text.indexOf('dpdx(')).toBeLessThan(text.indexOf('return'));
  });

  it('refuses in both halves a derivative whose operand calls the host', () => {
    bothRefuse(
      fragment(`${early('h(1.) > 0.')}\n${late}\nreturn vec4(dpdx(h(q.y)));`),
      'TS8052',
      'dpdx() is reached after a return taken under "q" (a fragment input at @location(0)), which ' +
        "WGSL's derivative_uniformity rule refuses: it differences neighbouring invocations, and " +
        'one that did not run has no value to difference against. The compiler could not compute it ' +
        'before the return: its operand depends on a value the compiler cannot recompute there. ' +
        'Compute the value it differences before the return, call dpdx() there, and use the result ' +
        'inside.',
    );
  });

  const SHARED = '(a uniform, a module const, builtin<"workgroup_id">).';
  const reached = (call: string, where: string, move: string): string =>
    `${call}() is reached ${where} "lid" (@builtin(local_invocation_id)), and every invocation of ` +
    `the workgroup has to reach it: one that does not is a workgroup that waits forever. ${move} ${SHARED}`;
  const ABOVE = 'Move it above the return, or return on a value the whole workgroup shares';
  const OUT = 'Move it out of the branch, or branch on a value the whole workgroup shares';
  const returns = (c: string): string => `if (${c}) { return; }\nif (lid.x > 0) { return; }\n`;

  it.each(['h(1.) > 0.', 'e > 0.', 'done(g)'])(
    'refuses workgroupUniformLoad after returns under %s and lid',
    (cond) => {
      bothRefuse(
        compute(`${returns(cond)}const v = workgroupUniformLoad(w);`),
        'TS8052',
        reached('workgroupUniformLoad', 'after a return taken under', ABOVE),
      );
    },
  );

  it('takes workgroupUniformLoad after a return under an unknown value alone', () => {
    bothTake(compute('if (h(1.) > 0.) { return; }\nconst v = workgroupUniformLoad(w);'));
  });

  it('gives a sample the gradients that it computes before the first return', () => {
    const text = entryOf(
      fragment(`${early('h(1.) > 0.')}\n${late}\nreturn textureSample(t, sm, q);`),
    );
    expect(text).toContain('textureSampleGrad(');
    expect(text).not.toContain('textureSample(');
  });

  it('names the non-uniform return for a barrier', () => {
    bothRefuse(
      compute(`${returns('done(g)')}workgroupBarrier();`),
      'TS8052',
      reached('workgroupBarrier', 'after a return taken under', ABOVE),
    );
  });

  it.each([
    ['an if', 'if (done(g)) { workgroupBarrier(); }'],
    ['an else', 'if (g > 0.) { } else if (done(g)) { } else { workgroupBarrier(); }'],
    [
      'a switch',
      'switch (i32(h(1.))) { case 0: { workgroupBarrier(); break; } default: { break; } }',
    ],
  ])('names the non-uniform branch outside %s on an unknown value', (_, inner) => {
    bothRefuse(
      compute(`if (lid.x > 0) { ${inner} }`),
      'TS8052',
      reached('workgroupBarrier', 'under', OUT),
    );
  });

  it('names the inner one of two branches on non-uniform values', () => {
    bothRefuse(
      compute('if (lid.y > 0) { if (lid.x > 0) { workgroupBarrier(); } }'),
      'TS8052',
      reached('workgroupBarrier', 'under', OUT),
    );
  });

  it.each([
    ['an else', 'if (g > 1.) { } else { workgroupBarrier(); }'],
    ['a case', 'switch (i32(g)) { case 0: { workgroupBarrier(); break; } default: { break; } }'],
  ])('refuses a barrier in %s after a non-uniform return', (_, inner) => {
    bothRefuse(
      compute(`if (lid.x > 0) { return; }\n${inner}`),
      'TS8052',
      reached('workgroupBarrier', 'after a return taken under', ABOVE),
    );
  });
});

describe('a switch or an if after an earlier break reads the values of its own place', () => {
  it.each([
    [
      'a switch in a loop',
      `for (let i = 0; i < 4; i++) {
         let x = lid.x;
         if (g > 5.) { break; }
         x = 0;
         switch (i32(g)) { case 0: { break; } default: { break; } }
         if (x > 0) { workgroupBarrier(); }
       }`,
    ],
    [
      'a switch in a case',
      `let x = lid.x;
       switch (i32(g)) {
         case 0: {
           if (g > 5.) { break; }
           x = 0;
           switch (i32(g)) { case 1: { break; } default: { break; } }
           if (x > 0) { workgroupBarrier(); }
           break;
         }
         default: { break; }
       }`,
    ],
    [
      'an if in a loop',
      `for (let i = 0; i < 4; i++) {
         let x = lid.x;
         if (g > 5.) { break; }
         x = 0;
         if (g > 1.) { x = 0; } else { x = 0; }
         if (x > 0) { workgroupBarrier(); }
       }`,
    ],
  ])('takes a barrier under a local that %s left uniform', (_, body) => {
    bothTake(compute(body));
  });
});
