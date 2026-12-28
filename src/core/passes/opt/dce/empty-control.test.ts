import { describe, expect, it } from 'bun:test';
import { agreesWithTypeScript } from '../../../../testing/typescript-value.js';
import { bothTake } from '../../../../testing/both-halves.js';

const HELPERS = `
declare const u: uniform<vec4>;
let g: f32 = 1.;
function bump(v: f32): f32 { let s = 0.; for (let i: i32 = 0; i < 9; i++) { g = g + v; s = s + g; } return s; }
function mayDiscard(v: f32): bool { if (v > 9.) { discard; } return v > 1.; }
`;

function emits(body: string): { wgsl: string; glsl: string } {
  const { result } = bothTake(`"use typeshade";
${HELPERS}
@fragment export function fs(v: location<0, vec2>): location<0, vec4> {
  let r = v.x;
  const n = i32(u.y);
  ${body}
  return vec4(r, 0., 0., 1.);
}
`);
  return { wgsl: result.wgsl!, glsl: result.glsl!.fragment };
}

const entryOf = (text: string): string => text.slice(text.search(/fn fs\(|void main\(/));

function expectInBoth(body: string, held: RegExp, present: boolean): void {
  const { wgsl, glsl } = emits(body);
  for (const text of [entryOf(wgsl), entryOf(glsl)])
    if (present) expect(text).toMatch(held);
    else expect(text).not.toMatch(held);
}

describe('a control statement that dead code elimination emptied (#2923)', () => {
  const removed: readonly [what: string, body: string, trace: RegExp][] = [
    [
      'an if, and the variable that only its condition reads',
      'const on = u.x > 0.5; if (on) { const unused = v.x * 2.; }',
      /\bif\b|0\.5/,
    ],
    [
      'an if and its else',
      'if (u.x > 0.5) { const a = v.x; } else { const b = v.y; }',
      /\bif\b|0\.5/,
    ],
    [
      'an if whose condition takes a derivative',
      'if (fwidth(v.x) > 0.5) { const a = v.x; }',
      /\bif\b|fwidth/,
    ],
    [
      'an if inside an if',
      'if (u.x > 0.5) { if (v.y > 0.25) { const a = v.x; } }',
      /\bif\b|0\.[25]5?/,
    ],
    [
      'the last else if',
      'if (u.x > 0.5) { r = bump(1.); } else if (u.z > 0.25) { const a = v.x; }',
      /\belse\b|0\.25/,
    ],
    [
      'a switch',
      'switch (n) { case 1: { const a = v.x; break; } default: { const b = v.y; } }',
      /\bswitch\b/,
    ],
    ['a for up to a constant', 'for (let i = 0; i < 4000; i++) { const a = v.x; }', /\bfor\b/],
    [
      'a for up to a value known at run time',
      'for (let i = 0; i < n; i++) { const a = v.x; }',
      /\bfor\b/,
    ],
    [
      'a for down to a value known at run time',
      'for (let i = 9; i > n; i--) { const a = v.x; }',
      /\bfor\b/,
    ],
  ];
  for (const [what, body, trace] of removed)
    it(`removes ${what}`, () => expectInBoth(body, trace, false));

  const kept: readonly [what: string, body: string, trace: RegExp][] = [
    [
      'an if whose condition writes a module variable',
      'if (bump(1.) > 3.) { const a = v.x; } r = g;',
      /\bbump\(/,
    ],
    [
      'an if whose condition may discard',
      'if (mayDiscard(v.x)) { const a = v.x; }',
      /\bmayDiscard\(|\bdiscard\b/,
    ],
    [
      'an else if after which an else runs',
      'if (u.x > 0.5) { r = bump(1.); } else if (u.z > 0.25) { const a = v.x; } else { r = bump(2.); }',
      /0\.25/,
    ],
    [
      'a for that can wrap past its bound',
      'for (let i = 0; i <= n; i++) { const a = v.x; }',
      /\bfor\b/,
    ],
    [
      'a for that can step over its bound',
      'for (let i = 0; i < n; i += 2) { const a = v.x; }',
      /\bfor\b/,
    ],
  ];
  for (const [what, body, trace] of kept)
    it(`keeps ${what}`, () => expectInBoth(body, trace, true));

  it('keeps the value of the program, the writes of a condition included', () => {
    agreesWithTypeScript(
      'let r = 2.; if (bump(1.) > 3.) { const a = r; } if (r > 1.) { const b = r; } else { const c = r; } for (let i: i32 = 0; i < 5; i++) { const d = r; } return r + g;',
      HELPERS.replace(/declare.*\n/, '').replace(/function mayDiscard.*\n/, ''),
    );
  });
});
