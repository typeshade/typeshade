import { describe, expect, it } from 'bun:test';
import { ScriptTarget } from 'typescript/ast';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { emitModuleAt } from '../../emit.js';
import { wgslBackend } from '../../backends/wgsl.js';
import type { CpuValue } from '../../cpu-runtime.js';
import type { ModuleDecl } from '../../ir/index.js';
import { copy, runKernelPlan } from '../../testing/kernel-plan.js';
import { lowerKernel, type KernelPlan } from '../kernel-lower.js';
import { optimizeAt, type OptLevel } from '../opt/optimize.js';
import { proveKernels } from '../parallel-loop.js';
import { withSharedApi } from '../../../compiler/ts/program/session.js';

const CUE = `class Cue {
  t: u32 = 0;
  phase: f32 = 0.;
  gain: f32 = 0.;
  tick(x: f32): f32 {
    const t = this.t;
    this.t = t + 1;
    this.phase = this.phase + this.gain;
    if (t > 3) { return 0.; }
    return x * this.phase;
  }
}
`;

const kernel = (body: string, params = '', extra = ''): string =>
  `${CUE}${extra}export function k(out: array<f32>, lanes: array<Cue>, block: u32${params}): void {
  for (let v: u32 = 0; v < lanes.length; v++) { ${body} }
}`;

const FRAMES = 'for (let n: u32 = 0; n < block; n++)';

function lowered(source: string): { m: ModuleDecl; plan: KernelPlan } {
  const m = bothTake(`"use typeshade";\n${source}`).result.module;
  const plan = lowerKernel(
    m.funcs.find((f) => f.name === 'k')!,
    m,
    proveKernels(m)[0]!,
  );
  if ('noGpu' in plan) throw new Error(plan.noGpu);
  return { m, plan };
}

const holdsALocal = (source: string): boolean =>
  /var lanes_e\d+: /.test(emitModuleAt(lowered(source).plan.module, wgslBackend, 'O2'));

const LANES = (): CpuValue[] => [
  { t: 0, phase: 0.5, gain: 0.25 },
  { t: 2, phase: -1, gain: 2 },
  { t: 7, phase: 8, gain: 0 },
];

function valueInTypeScript(source: string, args: readonly CpuValue[]): CpuValue[] {
  const { outputText } = withSharedApi((api) =>
    api.transpileModule(source.replace('export function k', 'function k'), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  );
  const run = new Function(
    'args',
    `const f32 = Math.fround;
const f64 = Number;
${outputText}
const isLane = (x) => typeof x === 'object' && !Array.isArray(x);
const values = args.map((a) => Array.isArray(a) ? a.map((x) => isLane(x) ? Object.assign(new Cue(), x) : x) : a);
k(...values);
return values.map((a) => Array.isArray(a) ? a.map((x) => isLane(x) ? { ...x } : x) : a);`,
  ) as (a: readonly CpuValue[]) => CpuValue[];
  return run(args.map(copy)).filter((x) => Array.isArray(x));
}

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

function holdsTypeScriptsValue(source: string, block: number, more: readonly CpuValue[] = []) {
  const { m, plan } = lowered(source);
  const out = new Array<number>(3 * Math.max(block, 1)).fill(-1);
  const args = [out, LANES() as unknown as CpuValue, block, ...more];
  const expected = valueInTypeScript(source, args);
  for (const level of LEVELS) {
    const at = { ...plan, module: optimizeAt(plan.module, level) };
    expect(runKernelPlan(m, 'k', at, args).arrays).toEqual(expected);
  }
}

const TICKS = `${FRAMES} { out[v * block + n] = lanes[v].tick(f32(n)); }`;

describe('a loop over one element of a bank holds the element in a local (issue 1128)', () => {
  it('loads the element once before the loop and stores it once after it', () => {
    const wgsl = emitModuleAt(lowered(kernel(TICKS)).plan.module, wgslBackend, 'O2');
    const entry = wgsl.slice(wgsl.indexOf('fn k_loop0('));
    expect(entry.match(/\blanes\[v\]/g)).toHaveLength(2);
    expect(entry).toMatch(
      /var lanes_e0: Cue = lanes\[v\];\s+for \([^]*Cue_tick\(&lanes_e0, [^]*\}\s+lanes\[v\] = lanes_e0;/,
    );
  });

  const HELD: readonly (readonly [string, string])[] = [
    ['a method call', TICKS],
    [
      'a write of a field',
      `${FRAMES} { lanes[v].phase += lanes[v].gain; lanes[v].t += 1; out[v * block + n] = lanes[v].phase; }`,
    ],
    [
      'a break',
      `${FRAMES} { out[v * block + n] = lanes[v].tick(2.); if (lanes[v].t > 5) { break; } }`,
    ],
    [
      'a continue',
      `${FRAMES} { const y = lanes[v].tick(2.); if (n == 1) { continue; } out[v * block + n] = y; }`,
    ],
    [
      'an access before and after the loop',
      `lanes[v].gain = lanes[v].gain + 1.; ${TICKS} lanes[v].phase = lanes[v].phase * 2.;`,
    ],
    [
      'two loops one after the other',
      `${TICKS} ${FRAMES} { lanes[v].phase += lanes[v].tick(1.); }`,
    ],
    [
      'an inner loop',
      `${FRAMES} { for (let q: u32 = 0; q < 2; q++) { out[v * block + n] = lanes[v].tick(f32(q)); } }`,
    ],
    ['a loop in a branch', `if (v != 1) { ${TICKS} }`],
  ];

  it.each(HELD)('%s: the value of TypeScript at O0, O1 and O2', (_label, body) => {
    expect(holdsALocal(kernel(body))).toBe(true);
    for (const block of [0, 1, 5]) holdsTypeScriptsValue(kernel(body), block);
  });

  it.each(HELD)('%s, with doubles in the element (Rule 9.4)', (_label, body) => {
    const source = kernel(body)
      .replaceAll('f32', 'f64')
      .replace('+ this.gain', '+ this.gain * 0.1');
    expect(holdsALocal(source)).toBe(true);
    for (const block of [0, 1, 5]) holdsTypeScriptsValue(source, block);
  });
});

describe('a loop keeps the element in the bank where a local is no gain or no equal (issue 1128)', () => {
  it('a loop that only reads the element', () => {
    expect(
      holdsALocal(kernel(`${FRAMES} { out[v * block + n] = lanes[v].phase + lanes[v].gain; }`)),
    ).toBe(false);
  });

  it('a bound that is not the length of the bank, so an index may be out of range', () => {
    const source = `${CUE}export function k(out: array<f32>, lanes: array<Cue>, block: u32, count: u32): void {
  for (let v: u32 = 0; v < count; v++) { ${TICKS} }
}`;
    expect(holdsALocal(source)).toBe(false);
    holdsTypeScriptsValue(source, 2, [2]);
  });

  it('a kernel loop that pushes, whose counting step would read the element back', () => {
    const push = 'if (v > 0) { kept.push(f32(v)); }';
    const writes = `${FRAMES} { lanes[v].phase = f32(n); lanes[v].gain = 2.; lanes[v].t = n; }`;
    expect(holdsALocal(kernel(`${writes} ${push}`, ', kept: array<f32>'))).toBe(false);
  });

  it('an element that the loop also reaches through another name of the index', () => {
    const body = `const j = v; ${FRAMES} { lanes[v].phase += 1.; lanes[v].t += 1; out[v * block + n] = lanes[j].phase; }`;
    expect(holdsALocal(kernel(body))).toBe(false);
    holdsTypeScriptsValue(kernel(body), 3);
  });

  it('a kernel loop that counts one past the length', () => {
    const source = kernel(TICKS).replace('v < lanes.length', 'v <= lanes.length');
    expect(holdsALocal(source)).toBe(false);
  });

  it.each([
    ['vec4', 64],
    ['vec4f64', 32],
  ])('an element of more than 256 words: fields of %s', (vector, count) => {
    const names = Array.from({ length: count }, (_, i) => `f${i}`);
    const wide = (more: string): string => `class Wide {
  ${names.map((f) => `${f}: ${vector} = ${vector}(0., 0., 0., 0.);`).join('\n  ')}
  ${more}
}
export function k(out: array<f32>, lanes: array<Wide>, block: u32): void {
  for (let v: u32 = 0; v < lanes.length; v++) {
    ${FRAMES} { ${names.map((f) => `lanes[v].${f} *= 2.;`).join(' ')} out[v * block + n] = f32(lanes[v].f0.x); }
  }
}`;
    expect(holdsALocal(wide(''))).toBe(true);
    expect(holdsALocal(wide('one: f32 = 0.;'))).toBe(false);
  });

  it('a second bank of the same class', () => {
    const body = `${FRAMES} { out[v * block + n] = lanes[v].tick(others[v].gain); }`;
    expect(holdsALocal(kernel(body, ', others: array<Cue>'))).toBe(false);
  });

  it('a loop that touches the element in a branch only', () => {
    const body = `${FRAMES} { if (n == 100) { out[v * block + n] = lanes[v].tick(1.); } }`;
    expect(holdsALocal(kernel(body))).toBe(false);
  });

  it('a loop of few trips that touches a small part of a large element', () => {
    const extra = 'class Wide { head: f32 = 0.; tail: array<f32, 32> = fill<f32, 32>(0.); }\n';
    const source = `${extra}export function k(out: array<f32>, lanes: array<Wide>): void {
  for (let v: u32 = 0; v < lanes.length; v++) {
    for (let n: u32 = 0; n < 4; n++) { lanes[v].head += 1.; }
    out[v] = lanes[v].head;
  }
}`;
    expect(holdsALocal(source)).toBe(false);
  });
});

describe('no other invocation sees the element while a local holds it (issue 1128)', () => {
  const COUNTS = ', counts: array<u32>';
  const REFUSED: readonly (readonly [string, string, string, string])[] = [
    [
      'another invocation reads the element',
      `${FRAMES} { out[v * block + n] = lanes[v].tick(1.) + lanes[v + 1].gain; }`,
      '',
      'reads "lanes[v + 1].gain", which another iteration writes',
    ],
    [
      'each invocation reads one element',
      `${FRAMES} { out[v * block + n] = lanes[v].tick(1.) + lanes[0].gain; }`,
      '',
      'reads "lanes[0].gain", which another iteration writes',
    ],
    [
      'another invocation writes the element',
      `${FRAMES} { lanes[v].phase += 1.; lanes[v + 1].phase += 1.; }`,
      '',
      'writes "lanes[v].phase", an element two iterations can share',
    ],
    [
      'a barrier in the loop',
      'for (let n: u32 = 0; n < 4; n++) { out[v * 4 + n] = lanes[v].tick(1.); storageBarrier(); }',
      '',
      'calls storageBarrier(), and an iteration of a loop is not a workgroup',
    ],
    [
      'a barrier in a helper that the loop calls',
      'for (let n: u32 = 0; n < 4; n++) { out[v * 4 + n] = lanes[v].tick(1.); meet(); }',
      'function meet(): void { storageBarrier(); }\n',
      'calls storageBarrier(), and an iteration of a loop is not a workgroup',
    ],
    [
      'an atomic on a binding of the module',
      `${FRAMES} { out[v * block + n] = lanes[v].tick(1.); atomicAdd(hits, 1); }`,
      'declare const hits: storage<atomic<u32>, "read_write">;\n',
      'writes "hits", which the next iteration reads',
    ],
    [
      'a return out of the loop before the store',
      `${FRAMES} { out[v * block + n] = lanes[v].tick(1.); if (lanes[v].t > 2) { return; } }`,
      '',
      'returns from inside it',
    ],
    [
      'the counter of the inner loop as the index',
      `${FRAMES} { out[v * block + n] = lanes[n].tick(1.); }`,
      '',
      'writes "lanes[n]", an element two iterations can share',
    ],
    [
      'an index variable that the loop writes',
      `let w = v; ${FRAMES} { out[v * block + n] = lanes[w].tick(1.); w = w + 1; }`,
      '',
      'writes "lanes[w]", an element two iterations can share',
    ],
    [
      'a loop that writes the counter of the kernel loop',
      `${FRAMES} { out[v * block + n] = lanes[v].tick(1.); v = v + 1; }`,
      '',
      'writes "v"',
    ],
  ];

  it.each(REFUSED)('%s: the kernel is not lowered', (_label, body, extra, reason) => {
    const { result, compiler, editor } = bothHalves(`"use typeshade";\n${kernel(body, '', extra)}`);
    expect(compiler).toEqual([]);
    const warnings = result.diagnostics.filter((d) => d.code === 'TS8070').map((d) => d.message);
    expect(warnings.some((d) => d.includes(reason))).toBe(true);
    expect(editor.some((d) => d.includes(reason))).toBe(true);
    const m = result.module;
    const plan = lowerKernel(
      m.funcs.find((f) => f.name === 'k')!,
      m,
      proveKernels(m)[0]!,
    );
    expect('noGpu' in plan).toBe(true);
  });

  it('an atomic update of another array in the loop reads and writes no element', () => {
    const body = `${FRAMES} { out[v * block + n] = lanes[v].tick(1.); counts[n % 4] += 1; }`;
    const source = kernel(body, COUNTS);
    const wgsl = emitModuleAt(lowered(source).plan.module, wgslBackend, 'O2');
    expect(wgsl).toMatch(/atomicAdd\(&counts/);
    expect(holdsALocal(source)).toBe(true);
    holdsTypeScriptsValue(source, 5, [[0, 0, 0, 0]]);
  });

  it('a break stores what the trips before it wrote', () => {
    const body = `${FRAMES} { lanes[v].phase += 1.; lanes[v].t += 1; if (n == 2) { break; } out[v * block + n] = lanes[v].phase; }`;
    expect(holdsALocal(kernel(body))).toBe(true);
    for (const block of [1, 3, 6]) holdsTypeScriptsValue(kernel(body), block);
  });

  it('a later kernel loop reads the stored elements of the other invocations', () => {
    const source = `${CUE}export function k(out: array<f32>, lanes: array<Cue>, block: u32): void {
  for (let v: u32 = 0; v < lanes.length; v++) { ${TICKS} }
  for (let v: u32 = 0; v < lanes.length; v++) { out[v] = lanes[(v + 1) % lanes.length].phase + lanes[0].gain; }
}`;
    expect(holdsALocal(source)).toBe(true);
    holdsTypeScriptsValue(source, 4);
  });
});
