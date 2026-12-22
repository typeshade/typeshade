import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import type { CpuValue } from '../../cpu-runtime.js';
import { compileModule } from '../../oracle.js';
import { dispatchCompute } from '../dispatch.js';

const CLASSES = `class Env {
  a: f32 = 0.;
  b: f32 = 0.;
  step(g: f32): void { this.a = this.a + g; this.b = this.b + this.a; }
  raise(): void { this.a = this.a + 100.; }
  lower(): void { this.b = this.b - 100.; }
}
class Cue {
  p: f32 = 0.;
  v: vec2 = vec2(0., 0.);
  env: Env = new Env();
  tail: array<f32, 3> = [0., 0., 0.];
  poke(): void { this.env.step(1.); this.p += 1.; this.v.y = 7.; this.tail[1] = this.p; }
}
function renew(c: Cue): void { c.env = new Env(); c.env.a = 4.; }
`;

const entry = (body: string, size = 1): string => `"use typeshade";
${CLASSES}declare const lanes: storage<array<Cue>, "read_write">;
declare const one: storage<Cue, "read_write">;
declare const out: storage<array<f32>, "read_write">;
@compute([${size}]) export function main(id: builtin<"global_invocation_id">): void { ${body} }`;

const cue = (): CpuValue =>
  ({ p: 1, v: [0, 0], env: { a: 1, b: 2 }, tail: [0, 0, 0] }) as unknown as CpuValue;

const ORDERS = ['phased', 'lockstep'] as const;

function dispatched(body: string, order: (typeof ORDERS)[number], size = 1) {
  const m = bothTake(entry(body, size)).result.module;
  const memory = {
    lanes: [cue(), cue()] as unknown as CpuValue,
    one: cue(),
    out: [0, 0] as CpuValue,
  };
  dispatchCompute(m, 'main', 1, memory, { precision: 'f32', order });
  return memory;
}

const PROGRAMS: readonly (readonly [string, string, unknown])[] = [
  [
    'a field write, then a method of the nested struct',
    'lanes[0].env.a = 2.; lanes[0].env.step(5.);',
    { p: 1, v: [0, 0], env: { a: 7, b: 9 }, tail: [0, 0, 0] },
  ],
  [
    'a method, then a field write',
    'lanes[0].env.step(5.); lanes[0].env.a = 9.;',
    { p: 1, v: [0, 0], env: { a: 9, b: 8 }, tail: [0, 0, 0] },
  ],
  [
    'two methods around a field write',
    'lanes[0].env.step(5.); lanes[0].env.a = 9.; lanes[0].poke();',
    { p: 2, v: [0, 7], env: { a: 10, b: 18 }, tail: [0, 2, 0] },
  ],
  [
    'a function that puts a new object in a field',
    'lanes[0].env.a = 2.; renew(lanes[0]); lanes[0].env.step(1.);',
    { p: 1, v: [0, 0], env: { a: 5, b: 5 }, tail: [0, 0, 0] },
  ],
];

describe('dispatch keeps what a method writes to memory (issue 2579)', () => {
  for (const order of ORDERS)
    it.each(PROGRAMS)(`${order}: %s`, (_label, body, expected) => {
      expect(dispatched(body, order).lanes).toEqual([expected, cue()] as unknown as CpuValue);
    });

  for (const order of ORDERS)
    it(`${order}: a binding that is the object`, () => {
      expect(dispatched('one.env.a = 2.; one.env.step(5.); one.poke();', order).one).toEqual({
        p: 2,
        v: [0, 7],
        env: { a: 8, b: 17 },
        tail: [0, 2, 0],
      } as unknown as CpuValue);
    });

  it('gives the same through compileModule, in the objects that the host bound', () => {
    const m = bothTake(entry('lanes[0].env.a = 2.; lanes[0].env.step(5.);')).result.module;
    const cpu = compileModule(m, { precision: 'f32' });
    const lanes = [cue(), cue()];
    const first = lanes[0];
    cpu.setBinding('lanes', lanes as unknown as CpuValue);
    cpu.setBinding('one', cue());
    cpu.setBinding('out', [0, 0]);
    cpu.dispatch('main', 1);
    expect(lanes[0]).toBe(first!);
    expect(lanes[0]).toEqual({
      p: 1,
      v: [0, 0],
      env: { a: 7, b: 9 },
      tail: [0, 0, 0],
    } as unknown as CpuValue);
  });

  it('keeps the fields that two invocations write to one element', () => {
    const body = 'if (id.x == 0) { lanes[0].env.raise(); } else { lanes[0].env.lower(); }';
    for (const order of ORDERS)
      expect(dispatched(body, order, 2).lanes).toEqual([
        { p: 1, v: [0, 0], env: { a: 101, b: -98 }, tail: [0, 0, 0] },
        cue(),
      ] as unknown as CpuValue);
  });

  it('shows no invocation what a method of another one writes before a barrier', () => {
    const body = `if (id.x == 0) { lanes[0].env.raise(); } else { out[1] = lanes[0].env.a; }`;
    expect(dispatched(body, 'phased', 2).out).toEqual([0, 1]);
  });
});
