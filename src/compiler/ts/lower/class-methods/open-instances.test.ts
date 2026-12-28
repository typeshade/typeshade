import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const program = (made: string, inside: string): string => `"use typeshade"
class K<T> { v: f32 = 1.; g(): f32 { return this.v; } }
${made}
${inside}
export function t(): f32 { return go(); }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const inMethod = (type: string): string =>
  `class L<T> { w: f32 = 1.; g(): f32 { return new K<${type}>().g(); } }
function go(): f32 { return new L<f32>().g(); }`;
const inFunction = (type: string): string =>
  `function f<T>(x: T): f32 { return new K<${type}>().g(); }
function go(): f32 { return f(1.); }`;

describe('a struct built at a type that only a type parameter gives (Rule 8.9)', () => {
  it.each([
    ['a method', inMethod('T | undefined'), 'T | undefined', 'f32 | undefined'],
    ['a function', inFunction('array<T, 1>'), 'array<T, 1>', 'array<f32, 1>'],
  ])(
    'in %s is refused in both halves, and the named type makes it compile',
    (_, inside, written, built) => {
      bothRefuse(
        program('', inside),
        'TS8002',
        `"new K<${written}>()" builds a "K<${built}>" here, from a type parameter, and no other place of the file writes that type. A struct is collected before a type parameter has a value: write the type once, as "type Made = K<${built}>;" (surface §32).`,
      );
      const { result } = bothTake(program(`type Made = K<${built}>;`, inside));
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const fns = compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns;
        expect((fns['t'] as () => number)()).toBe(1);
      }
    },
  );
});
