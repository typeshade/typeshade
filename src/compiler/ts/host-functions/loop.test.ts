// Verifies: Rule 6.12, Rule 7.9

import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { LEVELS } from '../../../testing/direct-form.js';
import { typescriptModule } from '../../../testing/typescript-value.js';

const D = `"use typeshade";
declare function more(x: f32): bool;
declare function count(x: f32): i32;
declare function depth(x: f32): f32;
declare function step(): i32;
function halved(): i32 { return count(1.) / 2; }
`;

const body = (head: string, inner = 'p += 1.;'): string =>
  `${D}@fragment export function fs(q: location<0, f32>): location<0, vec4> { let p = 0.; ${head} { ${inner} } return vec4(p); }\n`;

const textsOf = (source: string): readonly string[] => {
  const { result } = bothTake(source);
  return [result.wgsl!, result.glsl!.fragment];
};

const count = (text: string, call: string): number => text.split(call).length - 1;

const inOrder = (text: string, calls: readonly string[]): boolean => {
  const at = calls.map((c) => text.indexOf(c));
  return at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1]!));
};

describe('a host function in a loop condition (Rule 7.9)', () => {
  const rows: readonly (readonly [string, string, readonly string[]])[] = [
    ['the call alone', 'while (more(p))', ['more(p)']],
    ['a negated call', 'while (!more(p))', ['more(p)']],
    ['the bound of a for', 'for (let i = 0; i < count(p); i++)', ['count(p)']],
    ['the left side of a while', 'while (depth(q) > 0.)', ['depth(q)']],
    ['a helper that reaches one', 'for (let i = 0; i < halved(); i++)', ['halved()']],
    ['two calls', 'while (depth(p) > depth(q))', ['depth(p)', 'depth(q)']],
    ['the right of &&', 'while (p < 3. && more(p))', ['p < 3.0', 'more(p)']],
    ['two calls with &&', 'while (more(p) && depth(q) > 0.)', ['more(p)', 'depth(q)']],
    ['a call in an argument', 'for (let i = 0; i < count(depth(q)); i++)', ['depth(q)', 'count(']],
    ['a call in an expression', 'for (let i = 0; i < count(q) + 1; i++)', ['count(q)']],
  ];
  for (const [name, head, calls] of rows) {
    it(`runs once for each test, in order, as ${name}, on both targets`, () => {
      for (const whole of textsOf(body(head, 'p += depth(9.);'))) {
        const text = whole.slice(whole.indexOf('for ('));
        for (const call of calls) expect(count(text, call)).toBe(1);
        expect(inOrder(text, [...calls, 'break;', 'depth(9.0)'])).toBe(true);
      }
    });
  }

  const loops: readonly (readonly [string, string, string])[] = [
    ['the call alone', 'while (more(p))', 'p += 1.;'],
    ['a negated call', 'while (!more(4. - p))', 'p += 1.;'],
    ['&&', 'while (p < 3. && more(p))', 'p += 1.;'],
    ['two calls', 'while (depth(p) < depth(p + 1.) + 2. && more(p))', 'p += 1.;'],
    ['a call in an argument', 'while (more(p + depth(p) / 8.))', 'p += 1.;'],
    ['a helper', 'while (halved() < 9 && more(p))', 'p += 1.;'],
    [
      'continue',
      'for (let i = 0; i < 6 && more(p); i++)',
      'if (i % 2 == 0) { continue; } p += depth(p);',
    ],
    [
      'break in a loop in a loop',
      'for (let i = 0; i < 3 && more(p); i++)',
      'for (let j = 0; more(f32(j)); j++) { if (j == 2) { break; } p += 0.5; }',
    ],
  ];
  for (const [name, head, inner] of loops) {
    it(`makes the calls of TypeScript with ${name}`, () => {
      const source = `${D}export function f(): f32 { let p: f32 = 0.; ${head} { ${inner} } return p; }\n`;
      const traced = (run: (host: Readonly<Record<string, unknown>>) => unknown): unknown => {
        const calls: string[] = [];
        const host = (call: string, value: (x: number) => unknown) => (x: number) => {
          calls.push(`${call}(${x})`);
          return value(x);
        };
        const value = run({
          more: host('more', (x) => x < 4),
          count: host('count', (x) => x + 5),
          depth: host('depth', (x) => x % 3),
        });
        return { value, calls };
      };
      const want = traced((host) => typescriptModule(source, host)['f']!());
      const { result } = bothTake(source, {
        allowedWarnings: ['Backend emit failed: the module needs host symbols'],
      });
      for (const level of LEVELS) {
        const module = optimizeAt(result.module, level);
        for (const run of [compileModule, compileModuleJs]) {
          const got = traced((host) => {
            const externs = host as Record<string, (x: number) => number | boolean>;
            const f = run(module, { precision: 'f32', externs }).fns['f'] as () => number;
            return f();
          });
          expect(got).toEqual(want);
        }
      }
    });
  }

  it('refuses it in a loop update', () => {
    bothRefuse(
      body('for (let i = 0; i < 4; i += step())'),
      'TS8006',
      'A loop update runs "step()", and a call that reaches a host function with no "@pure" is not ' +
        'supported yet there. Call it at the end of the body.',
    );
  });
});

describe('a for whose bound is a host global (Rule 7.5)', () => {
  const G = `declare const u_n: extern<i32>;\nfunction act(): void { step(); }\n`;
  const countedWith = (inner: string): boolean => {
    const source = body('for (let i = 0; i < u_n; i++)', inner).replace(D, D + G);
    const { result } = bothTake(source);
    const loop = result.module.funcs.at(-1)!.body.find((s) => s.s === 'for');
    return loop?.s === 'for' && loop.counted !== undefined;
  };

  it('is a counted loop when no host function runs in it', () => {
    expect(countedWith('p += 1.;')).toBe(true);
  });

  it('is not a counted loop when a host function can write the bound', () => {
    expect(countedWith('step();')).toBe(false);
    expect(countedWith('act();')).toBe(false);
  });
});
