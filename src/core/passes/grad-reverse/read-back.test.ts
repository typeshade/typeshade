import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { wgslBackend } from '../../backends/wgsl.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { emitModuleLowered } from '../../emit.js';
import type { ModuleDecl } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { grad } from '../grad.js';

const HEAD = `"use typeshade";
interface A { v: f32 }
declare const buf: storage<array<f32>, "read_write">;
declare const sum: storage<array<f32>, "read_write">;
function plain(v: f32): f32 { return v * v; }
function other(v: f32): f32 { return v * v; }
function next(): f32 { buf[0] = buf[0] + 1.; return buf[0]; }
function clear(): void { sum[0] = 0.; }
function hk(v: f32): f32 { return v * plain(2.) * v; }
function held(i: i32): f32 { return buf[i]; }
export function setting(v: f32, dy: f32): A { buf[0] = 7.; return { v: 2. * v * dy }; }
export function reading(v: f32, dy: f32): A { return { v: 2. * v * dy * buf[0] / 3. }; }
export function adding(v: f32, dy: f32): A { sum[0] = sum[0] + dy; return { v: 2. * v * dy }; }
export function counting(v: f32, dy: f32): A {
  buf[0] = buf[0] + 1.;
  return { v: 2. * v * dy * (buf[0] - 1.) / 3. };
}
export function scratch(v: f32, dy: f32): A { buf[0] = v; return { v: 2. * buf[0] * dy }; }
export function choosing(v: f32, dy: f32): A {
  if (held(0) > 5.) { return { v: 0. }; }
  return { v: 2. * v * dy };
}
export function weighing(v: f32, dy: f32): A {
  sum[0] = sum[0] + dy * buf[0];
  return { v: 2. * v * dy };
}
`;

type Custom = Readonly<Record<string, string>>;

const moduleOf = (body: string): ModuleDecl =>
  bothTake(`${HEAD}export function f(x: f32, k: f32): f32 { ${body} }`).result.module;

function derivatives(body: string, custom: Custom): number[] {
  const made = grad(moduleOf(body), 'f', 'x', { mode: 'reverse', custom });
  const optimized = emitModuleLowered(made.module, wgslBackend).lowered;
  return [compileModule(made.module), compileModuleJs(made.module), compileModule(optimized)].map(
    (cpu) => {
      cpu.setBinding('buf', [3]);
      cpu.setBinding('sum', [0]);
      const run = cpu.fns[made.name] as (x: number, k: number, dy: number) => { x: number };
      return run(1.3, 2, 1).x;
    },
  );
}

function refusal(body: string, custom: Custom): string {
  const m = moduleOf(body);
  try {
    grad(m, 'f', 'x', { mode: 'reverse', custom });
  } catch (e) {
    return (e as Error).message.split('\n')[0]!;
  }
  throw new Error('expected SD0118');
}

const refused = (sentence: string): string =>
  `typeshade [SD0118]: grad cannot differentiate this function — ${sentence}`;

const changedByAdjoint = (writer: string, of: string, reader: string): string =>
  refused(
    `"${writer}", the adjoint opts.custom gives "${of}", writes "buf", and the adjoint of "${reader}" then reads the new value in the backward sweep of "f"; let the adjoint write a binding that no adjoint result depends on`,
  );

describe('an adjoint of opts.custom and a binding that changes', () => {
  it.each<[string, string, Custom, number]>([
    [
      'the adjoint of a call that no parameter reaches does not run',
      'const a = hk(x); const b = next(); return a * b;',
      { plain: 'reading' },
      8 * 1.3 * 4,
    ],
    [
      'the write is on another branch',
      'let y = x; if (k > 5.) { y = plain(x); } else { const t = next(); } return y * y;',
      { plain: 'reading' },
      2 * 1.3,
    ],
    [
      'the adjoint adds to the binding, and its result does not depend on it',
      'const b = plain(x); clear(); return b * b;',
      { plain: 'adding' },
      4 * 1.3 ** 3,
    ],
    [
      'the function reads the binding, and its derivative does not',
      'return plain(x) + buf[0];',
      { plain: 'setting' },
      2 * 1.3,
    ],
    [
      'the write comes before the call',
      'const t = next(); return plain(x) * 1.;',
      { plain: 'reading' },
      (2 * 1.3 * 4) / 3,
    ],
    [
      'the adjoint sets the binding before it reads it',
      'const a = plain(x); return plain(a) * a;',
      { plain: 'scratch' },
      6 * 1.3 ** 5,
    ],
    ['the adjoint changes what it read, once', 'return plain(x);', { plain: 'counting' }, 2 * 1.3],
    [
      'the adjoint that writes runs after the one that reads',
      'const a = plain(x); const b = other(a); return b * a;',
      { plain: 'setting', other: 'reading' },
      6 * 1.3 ** 5,
    ],
  ])('takes it where %s', (_, body, custom, want) => {
    for (const got of derivatives(body, custom)) expect(got).toBeCloseTo(want, 9);
  });

  it.each<[string, string, Custom, string]>([
    [
      'another adjoint writes what the result depends on',
      'const a = other(x); const b = plain(a); return b * a;',
      { plain: 'setting', other: 'reading' },
      changedByAdjoint('setting', 'plain', 'other'),
    ],
    [
      'another adjoint writes what the test of an early return reads',
      'const a = other(x); const b = plain(a); return b * a;',
      { plain: 'setting', other: 'choosing' },
      changedByAdjoint('setting', 'plain', 'other'),
    ],
    [
      'the adjoint changes what it reads at its next run in a loop',
      'let y = x; for (let i = 0; i < 3; i++) { y = plain(y); } return y;',
      { plain: 'counting' },
      changedByAdjoint('counting', 'plain', 'plain'),
    ],
    [
      'a later call changes a value that the adjoint adds up',
      'const a = plain(x); const b = next(); return a * b;',
      { plain: 'weighing' },
      refused(
        '"f" calls "next", which writes "buf", after a call whose adjoint in opts.custom reads "buf"; the backward sweep would read the later value, so pass that value to the function as an argument, which its adjoint takes too',
      ),
    ],
  ])('refuses it where %s', (_, body, custom, sentence) => {
    expect(refusal(body, custom)).toBe(sentence);
  });
});
