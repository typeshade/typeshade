// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let g = 4.;
interface N { x: f32; y: f32; }
let gn: N = { x: 1., y: 2. };
function ol(v: f32): f32 { console.log(v); return v; }
function sg(v: f32): f32 { g = g + v; return g; }
function wn(v: f32): f32 { gn.x = gn.x + v; return v; }
function rp(v: f32): f32 { gn = { x: v, y: v }; return v; }
function pg(a: N, b: N): N { return g > 5. ? a : b; }
function f1(o: N, a: f32 = wn(3.), b: f32 = rp(7.), z: f32 = 1.): f32 { return o.x + a * 10. + b * 100. + z * 1000.; }
function f3(a: f32 = wn(3.), b: f32 = rp(7.), o: N): f32 { return o.x + a * 10. + b * 100.; }
function f7(o: N, a: f32 = rp(3.), z: f32 = 1.): f32 { o.y = o.y + 100.; return o.x + a * 10. + o.y; }
function fa(a: f32 = rp(3.), o: N = gn, b: f32 = wn(5.)): f32 { return o.x + a * 10. + b * 100.; }
function fb(o: N = gn, a: f32 = rp(3.), b: f32 = 1.): f32 { return o.x + a * 10. + b * 100.; }
function fd(o: N, q: N, a: f32 = wn(3.), z: f32 = 1.): f32 { return o.x + q.x * 10. + a * 100.; }
function both(v: f32): f32 { g = g + v; gn.x = gn.x + v; gm.x = gm.x + v; return v; }
let gm: N = { x: 30., y: 40. };
function fh(a: f32 = 1., o: N = gn, b: f32 = rp(7.)): f32 { return o.x + a * 10. + b * 100.; }
function f0(a: f32 = both(3.), o: N, z: f32 = 1.): f32 { return o.x + a * 10. + z * 1000.; }
`;
const program = (call: string, locals = ''): string =>
  `${HEAD}export function t(x: f32): f32 { g = 4.; gn = { x: 1., y: 2. }; gm = { x: 30., y: 40. }; const t: N = { x: 7., y: 8. }; const u: f32 | undefined = x > 5. ? 1. : undefined; ${locals} return ${call}; }\n`;

describe('an object among the defaults of a call', () => {
  it.each([
    'fd(gn, gn, u, rp(2.))',
    'fd(gn, t, u, wn(2.))',
    'fb(oo, u, u)',
    'fb(oo, u, wn(1.))',
    'fa(u, undefined, u)',
    'fa(u, oo, wn(1.))',
    'fh(u, undefined, u)',
    'f3(u, u, gn)',
    'f1(gn, u, u, wn(50.))',
  ])('is the one that JavaScript passes: %s', (call) => {
    const source = program(call, 'const oo: N | undefined = x > 5. ? t : undefined;');
    for (const x of [3, 6]) takesAsTypeScript(source, 't', [x], typescriptValue(source, 't', [x]));
  });

  it.each([
    ['is chosen by what a default writes', 'f0(undefined, pg(gn, gm), undefined)'],
    ['is chosen, and an argument writes it', 'f1(pg(gn, t), u, u, wn(50.))'],
    ['is written by the function, and a default may replace it', 'f7(gn, u, ol(2.))'],
  ])('is refused where it %s', (_, call) => {
    const { result, editor } = bothHalves(program(call));
    const [only, ...others] = result.diagnostics;
    expect(others.map((d) => d.message)).toEqual([]);
    expect(only?.code).toBe('TS8099');
    expect(only?.message).toStartWith(`"${call}" passes an object, and `);
    expect(only?.message).toEndWith(
      ' A default that the call takes counts as a later argument: write its value in a const, and pass that.',
    );
    expect(editor).toEqual([`typeshade TS8099: ${only?.message}`]);
  });
});
