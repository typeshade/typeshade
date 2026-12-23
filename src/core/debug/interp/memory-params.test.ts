import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import type { CpuValue } from '../../cpu-runtime.js';
import { compileModule } from '../../oracle.js';
import { dispatchCompute } from '../dispatch.js';
import { dispatchPhased } from '../phased.js';
import { lowerKernel } from '../../passes/kernel-lower.js';
import { proveKernels } from '../../passes/parallel-loop.js';
import { runKernelPlan } from '../../testing/kernel-plan.js';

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
  ({
    p: 1,
    v: [0, 0],
    env: { a: 1, b: 2 },
    tail: [0, 0, 0],
  }) as unknown as CpuValue;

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

const SMALL = `class In { a: f32 = 0.; inc(): void { this.a = this.a + 1.; } }
class Body {
  v: vec2 = vec2(0., 0.);
  env: In = new In();
  push(d: f32): void { this.v = this.v + vec2(d, 0.); }
  limit(): void { this.v = max(this.v, vec2(0., 0.)); }
  put(x: f32): void { this.env = new In(); this.env.a = x; }
  twice(x: f32): void { this.put(x); this.env.inc(); }
}
`;

function small(body: string, order: (typeof ORDERS)[number], size: number) {
  const m = bothTake(`"use typeshade";
${SMALL}declare const b: storage<array<Body>, "read_write">;
declare const out: storage<array<f32>, "read_write">;
@compute([${size}]) export function main(id: builtin<"global_invocation_id">): void { ${body} }`)
    .result.module;
  const memory = {
    b: [
      { v: [1, 1], env: { a: 0 } },
      { v: [1, 1], env: { a: 0 } },
    ] as unknown as CpuValue,
    out: [-1, -1] as CpuValue,
  };
  dispatchCompute(m, 'main', 1, memory, { precision: 'f32', order });
  return memory;
}

const REPLACES: readonly (readonly [string, string, unknown])[] = [
  [
    'a field write between two calls that assign the vector',
    'b[0].push(3.); b[0].v.x = 5.; b[0].limit();',
    { v: [5, 1], env: { a: 0 } },
  ],
  [
    'a field write between two calls that put a new object',
    'b[0].put(4.); b[0].env.a = 5.; b[0].put(5.);',
    { v: [1, 1], env: { a: 5 } },
  ],
  [
    'a method that calls two methods',
    'b[0].env.a = 9.; b[0].twice(4.); b[0].env.inc();',
    { v: [1, 1], env: { a: 6 } },
  ],
];

describe('dispatch follows a call that replaces what a field holds (issue 2579)', () => {
  for (const order of ORDERS)
    it.each(REPLACES)(`${order}: %s`, (_label, body, expected) => {
      const { b } = small(body, order, 1);
      expect((b as unknown as unknown[])[0]).toEqual(expected);
    });

  it.each([
    ['a vector', 'b[0].v.x = 5.; b[0].push(3.);', 'b[0].v.x', 1],
    ['an object', 'b[0].env.a = 2.; b[0].put(4.);', 'b[0].env.a', 0],
  ])('shows no other invocation the write to %s in the same phase', (_l, writes, read, before) => {
    const body = `if (id.x == 0) { ${writes} } else { out[1] = ${read}; }`;
    expect(small(body, 'phased', 2).out).toEqual([-1, before]);
  });

  it('keeps the write of the last invocation, also when it is the value from before', () => {
    for (const order of ORDERS) {
      const { b } = small('b[0].put(1. - f32(id.x));', order, 2);
      expect((b as unknown as unknown[])[0]).toEqual({
        v: [1, 1],
        env: { a: 0 },
      });
    }
  });
});

const SHARED = `"use typeshade";
class In {
  a: f32 = 0.; b: f32 = 0.;
  maybe(x: f32): void { if (x > 0.) { this.a = x; } }
  inc(): void { this.a = this.a + 1.; }
}
class S {
  env: In = new In(); t: array<f32, 2> = [0., 0.];
  put(x: f32): void { this.env = new In(); this.env.a = x; }
  touch(x: f32): void { this.env.maybe(x); }
  bump(): void { this.env.inc(); }
  fill(): void { this.t = [5., 6.]; }
}
function some(t: array<f32, 2>, x: f32): void { if (x > 0.) { t[0] = x; } }
declare const g: storage<array<S>, "read_write">;
`;

function shared(body: string, order: (typeof ORDERS)[number], size: number): unknown {
  const source = `${SHARED}@compute([${size}]) export function main(id: builtin<"global_invocation_id">): void { ${body} }`;
  const g = [{ env: { a: 1, b: 2 }, t: [1, 2] }];
  const memory = { g: g as unknown as CpuValue };
  dispatchCompute(bothTake(source).result.module, 'main', 1, memory, {
    precision: 'f32',
    order,
  });
  return (memory.g as unknown as unknown[])[0];
}

describe('dispatch keeps a write beside a call that writes nothing (issue 2579)', () => {
  for (const order of ORDERS) {
    it.each([
      ['a method of the element', 'g[0].put(4.);', 'g[0].touch(-1.);', { a: 4, b: 0 }, [1, 2]],
      ['a method of the field', 'g[0].put(4.);', 'g[0].env.maybe(-1.);', { a: 4, b: 0 }, [1, 2]],
      ['a function of an array', 'g[0].fill();', 'some(g[0].t, -1.);', { a: 1, b: 2 }, [5, 6]],
    ])(`${order}: %s`, (_label, writes, touches, env, t) => {
      const body = `if (id.x == 0) { ${writes} } else { ${touches} }`;
      expect(shared(body, order, 2)).toEqual({ env, t });
    });

    it(`${order}: a method that hands its field on to a method`, () => {
      const env = { a: 10, b: 2 };
      expect(shared('g[0].env.a = 9.; g[0].bump();', order, 1)).toEqual({
        env,
        t: [1, 2],
      });
    });
  }
});

const PAIR = `"use typeshade";
class V {
  v: vec2 = vec2(0., 0.); t: array<f32, 2> = [0., 0.];
  all(y: f32): void { this.v = vec2(y, y); }
  sety(y: f32): void { this.v.y = y; }
}
function put(t: array<f32, 2>, x: f32): void { t[1] = x; }
declare const g: storage<array<V>, "read_write">;
`;

describe('dispatch applies the writes of two invocations in their order (issue 2579)', () => {
  const SWAP = 'const t = g[0].v; g[0].v = g[1].v; g[1].v = t;';
  for (const order of ORDERS)
    it.each([
      ['a method after a method', 'g[0].all(9.);', 'g[0].sety(8.);', [9, 8], [1, 2]],
      ['a method after a write', 'g[0].v = vec2(9., 9.);', 'g[0].sety(8.);', [9, 8], [1, 2]],
      ['a write after a write', 'g[0].v = vec2(9., 9.);', 'g[0].v.y = 8.;', [9, 8], [1, 2]],
      [
        'a write after two',
        'g[0].v = vec2(7., 7.); g[0].v = vec2(9., 9.);',
        'g[0].v.y = 8.;',
        [9, 8],
        [1, 2],
      ],
      ['a write after a swap', SWAP, 'g[0].v.y = 8.;', [3, 8], [1, 2]],
      ['a function after an array', 'g[0].t = [5., 6.];', 'put(g[0].t, 8.);', [1, 2], [5, 8]],
    ])(`${order}: %s`, (_label, first, second, v, t) => {
      const source = `${PAIR}@compute([2]) export function main(id: builtin<"global_invocation_id">): void {
        if (id.x == 0) { ${first} } else { ${second} }
      }`;
      const g = [
        { v: [1, 2], t: [1, 2] },
        { v: [3, 4], t: [3, 4] },
      ] as unknown as CpuValue;
      const memory = { g };
      dispatchCompute(bothTake(source).result.module, 'main', 1, memory, {
        precision: 'f32',
        order,
      });
      expect((memory.g as unknown as unknown[])[0]).toEqual({ v, t });
    });
});

const DEEP = `"use typeshade";
class In {
  v: vec2 = vec2(0., 0.); b: f32 = 0.;
  setx(x: f32): void { this.v.x = x; }
}
class Mid { q: In = new In(); c: f32 = 0.; }
class S {
  m: Mid = new Mid(); r: array<vec2, 2> = [vec2(0., 0.), vec2(0., 0.)];
  vec(x: f32): void { this.m.q.v = vec2(x, x); }
  inner(x: f32): void { this.m.q = { v: vec2(x, x), b: x }; }
  outer(x: f32): void { this.m = { q: { v: vec2(x, x), b: x }, c: x }; }
  rows(x: f32): void { this.r = [vec2(x, x), vec2(x, x)]; }
}
function renew(m: Mid, x: f32): void { m.q = { v: vec2(x, x), b: x }; }
declare const g: storage<array<S>, "read_write">;
`;

describe('dispatch writes into what an earlier invocation put in place, at each level (issue 3059)', () => {
  const start = () => ({
    m: { q: { v: [1, 2], b: 3 }, c: 4 },
    r: [
      [5, 6],
      [7, 8],
    ],
  });
  type Element = ReturnType<typeof start>;
  const put = (x: number, v: number[]) => ({ v, b: x });

  const run = (
    order: (typeof ORDERS)[number],
    bodies: readonly string[],
    host: Element[] = [start(), start()],
  ): Element[] => {
    const source = `${DEEP}@compute([${bodies.length}])
export function main(id: builtin<"global_invocation_id">): void {
  ${bodies.map((b, i) => `if (id.x == ${i}) { ${b} }`).join('\n  ')}
}`;
    const memory = { g: host as unknown as CpuValue };
    const { module } = bothTake(source).result;
    if (order === 'phased')
      dispatchPhased(module, 'main', 1, memory, { precision: 'f32', logEntries: 64 });
    else dispatchCompute(module, 'main', 1, memory, { precision: 'f32', order });
    return memory.g as unknown as Element[];
  };

  const X = 'g[0].m.q.v.x = 8.;';
  const ONE = { m: { q: put(9, [8, 9]), c: 4 } };
  const TWO = { m: { q: put(9, [8, 9]), c: 9 } };
  const LAST = { m: { q: { v: [8, 9], b: 7 }, c: 7 } };
  const CASES: readonly (readonly [string, readonly string[], Partial<Element>])[] = [
    ['two levels, a method', ['g[0].inner(9.);', X], ONE],
    ['two levels, a function', ['renew(g[0].m, 9.);', X], ONE],
    ['two levels, then a method', ['g[0].inner(9.);', 'g[0].m.q.setx(8.);'], ONE],
    [
      'two levels of an array',
      ['g[0].rows(9.);', 'g[0].r[1].y = 8.;'],
      {
        r: [
          [9, 9],
          [9, 8],
        ],
      },
    ],
    ['three levels, a method', ['g[0].outer(9.);', X], TWO],
    [
      'three levels, then two',
      ['g[0].outer(7.);', 'g[0].inner(9.);', X],
      { m: { q: put(9, [8, 9]), c: 7 } },
    ],
    ['two levels, then three', ['g[0].inner(7.);', 'g[0].outer(9.);', X], TWO],
    ['an inner replacement before the outer one', ['g[0].vec(7.); g[0].outer(9.);', X], TWO],
    ['an inner replacement after the outer one', ['g[0].outer(7.); g[0].vec(9.);', X], LAST],
    [
      'a part and the whole, in each of two invocations',
      ['g[0].vec(7.); g[0].inner(6.);', 'g[0].vec(5.); g[0].inner(9.);', X],
      ONE,
    ],
    [
      'a part and the whole, one invocation for each',
      ['g[0].vec(7.);', 'g[0].inner(6.);', 'g[0].vec(5.);', 'g[0].inner(9.);', X],
      ONE,
    ],
    [
      'two levels and three, in each of two invocations',
      ['g[0].inner(7.); g[0].outer(6.);', 'g[0].inner(5.); g[0].outer(9.);', X],
      TWO,
    ],
  ];

  for (const order of ORDERS)
    it.each(CASES)(`${order}: %s`, (_label, bodies, expected) => {
      expect(run(order, bodies)).toEqual([{ ...start(), ...expected }, start()]);
    });

  const sharedVector = (): Element[] => {
    const [a, b] = [start(), start()];
    b.m.q.v = a.m.q.v;
    return [a, b];
  };
  const sharedStruct = (): Element[] => {
    const [a, b] = [start(), start()];
    b.m.q = a.m.q;
    return [a, b];
  };
  const HOSTS: readonly (readonly [string, () => Element[]])[] = [
    ['a vector', sharedVector],
    ['a struct', sharedStruct],
  ];
  for (const order of ORDERS)
    describe.each(HOSTS)(`${order}: host elements that share %s`, (_label, host) => {
      it('a write into the other element stays there', () => {
        const [a, b] = run(order, ['g[0].inner(9.);', 'g[1].m.q.v.x = 8.;'], host());
        expect(a!.m).toEqual({ q: put(9, [9, 9]), c: 4 });
        expect(b!.m).toEqual({ q: put(3, [8, 2]), c: 4 });
      });

      it('two invocations that each write their own element do not meet', () => {
        const bodies = ['g[0].vec(7.); g[0].inner(9.);', 'g[1].m.q.v.x = 8.; g[1].inner(6.);'];
        const [a, b] = run(order, bodies, host());
        expect(a!.m).toEqual({ q: put(9, [9, 9]), c: 4 });
        expect(b!.m).toEqual({ q: put(6, [6, 6]), c: 4 });
      });

      it('a write after two replacements reaches the last one', () => {
        const [a, b] = run(order, ['g[0].inner(9.);', 'g[0].vec(7.);', X], host());
        expect(a!.m).toEqual({ q: put(9, [8, 7]), c: 4 });
        expect(b!.m).toEqual(start().m);
      });
    });
});

describe('a kernel whose methods write a nested struct (issue 2579)', () => {
  it('gives the value of TypeScript for a call after a loop of calls', () => {
    const source = `"use typeshade";
class Env { a: f32 = 0.; b: f32 = 0.; step(g: f32): void { this.a = this.a + g; this.b = this.b + this.a; } }
class Cue { p: f32 = 0.; env: Env = new Env(); tick(): f32 { this.p = this.p + 1.; this.env.step(1.); return this.p; } }
export function k(out: array<f32>, lanes: array<Cue>): void {
  for (let v: u32 = 0; v < lanes.length; v++) {
    for (let n: u32 = 0; n < 4; n++) { lanes[v].tick(); lanes[v].tick(); }
    out[v] = lanes[v].tick();
  }
}`;
    const { module } = bothTake(source).result;
    const kernel = module.funcs.find((f) => f.name === 'k')!;
    const plan = lowerKernel(kernel, module, proveKernels(module)[0]!);
    if ('noGpu' in plan) throw new Error(plan.noGpu);
    const start = [[0], [{ p: 0, env: { a: 0, b: 0 } }]] as unknown as CpuValue[];
    const { arrays } = runKernelPlan(module, 'k', plan, start);
    expect(arrays as unknown).toEqual([[9], [{ p: 9, env: { a: 9, b: 45 } }]]);
  });
});

describe('an object in memory with the name of a member of Object.prototype (issues 2579 and 2719)', () => {
  for (const order of ORDERS)
    it(`keeps what a method writes across a barrier: ${order}`, () => {
      const { module } = bothTake(`"use typeshade";
class Env { a: f32 = 0.; b: f32 = 0.; step(g: f32): void { this.a = this.a + g; this.b = this.b + this.a; } }
declare const out: storage<array<f32>, "read_write">;
let __proto__: workgroup<Env>;
@compute([2]) export function main(id: builtin<"local_invocation_id">): void {
  if (id.x === 0) { __proto__.a = 2.; __proto__.step(5.); }
  workgroupBarrier();
  out[id.x] = __proto__.a * 10. + __proto__.b;
}`).result;
      const memory = { out: [0, 0] };
      dispatchCompute(module, 'main', 1, memory, { precision: 'f32', order });
      expect(memory.out).toEqual([77, 77]);
    });
});
