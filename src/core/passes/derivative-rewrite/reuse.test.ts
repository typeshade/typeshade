import { describe, expect, it } from 'bun:test';
import ts from 'typescript';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { emitModule } from '../../backends/wgsl.js';
import type { ModuleDecl } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { keepHelpers } from '../../testing/keep-helpers.js';
import { optimizeAt, type OptLevel } from '../opt/optimize.js';
import { walkExprs } from './walk.js';

const HELPERS = `class Look {
  height: f32;
  foam: f32;
  constructor(height: f32, foam: f32) { this.height = height; this.foam = foam; }
}
function look(p: vec2, scale: f32): Look {
  let h = 0.;
  for (let i = 0; i < 4; i++) { h += p.x * scale + p.y; }
  return new Look(h, h * h + scale);
}
function edge(l: Look): f32 { return l.foam * 2. - l.height; }
`;

const HEAD = `declare const t: texture_2d<f32>;
declare const s: sampler;
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
`;

const program = (body: string, extra = ''): string =>
  `"use typeshade";\n${HEAD}${HELPERS}${extra}@fragment export function fs(v: VsOut): vec4 {\n${body}\n}`;

const compiled = (body: string, extra = ''): ModuleDecl =>
  bothTake(program(body, extra), {
    allowedWarnings: [`Backend emit failed: glsl-es300 storage-emul: storage binding 'hits'`],
  }).result.module;

const callsInFs = (m: ModuleDecl, name: string): number => {
  let calls = 0;
  walkExprs(m.funcs.find((f) => f.name === 'fs')!.body, (e) => {
    if (e.op === 'call' && e.fn === name) calls++;
  });
  return calls;
};

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const POINTS: readonly (readonly [number, number])[] = [
  [0.25, 0.5],
  [0.75, 0.5],
  [0.5, -2],
];

const valuesOnTheCpu = (
  m: ModuleDecl,
  level: OptLevel,
  uv: readonly [number, number],
): unknown[] => {
  const cpu = compileModule(optimizeAt(m, level), { gpuStubs: true, precision: 'f32' });
  const hits = [0, 0];
  for (const name of ['t', 's']) cpu.setBinding(name, 0);
  if (m.bindings.some((b) => b.name === 'hits')) cpu.setBinding('hits', hits);
  return [cpu.fns['fs']!({ pos: [0, 0, 0, 1], uv: [...uv] }), hits];
};

const valuesInTypeScript = (
  body: string,
  extra: string,
  uv: readonly [number, number],
): unknown[] => {
  const source = `${HELPERS}${extra}function fs(v: VsOut): vec4 {\n${body}\n}`;
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true },
  });
  const hits = [0, 0];
  const fs = new Function(
    'vec2',
    'vec4',
    'dpdx',
    'hits',
    `${outputText.replace('export {};', '')}\nreturn fs;`,
  )(
    (x: number, y: number) => ({ x, y }),
    (...c: number[]) => c,
    () => 0,
    hits,
  ) as (v: unknown) => unknown;
  return [fs({ uv: { x: uv[0], y: uv[1] } }), hits];
};

const holdsTypeScriptsValue = (body: string, extra = ''): void => {
  const m = compiled(body, extra);
  for (const uv of POINTS)
    for (const level of LEVELS)
      expect(valuesOnTheCpu(m, level, uv)).toEqual(valuesInTypeScript(body, extra, uv));
};

const RETURNS = 'if (v.uv.x > 0.6) { return vec4(0., 0., 0., 1.); }\n';

describe('a value computed before the early return is not computed again (issue 2334)', () => {
  const once = `${RETURNS}const froth = look(v.uv, 1.5);
const slope = dpdx(froth.height);
return vec4(slope, froth.height, froth.foam, 1.);`;

  it('calls a helper that returns a class once', () => {
    expect(callsInFs(compiled(once), 'look')).toBe(1);
    holdsTypeScriptsValue(once);
  });

  it('writes the call once in the WGSL and in the GLSL', () => {
    const { wgsl, glsl } = keepHelpers(() => bothTake(program(once)).result)();
    const body = (text: string, from: string): string => text.slice(text.indexOf(from));
    expect(body(wgsl!, 'fn fs(').match(/look\w*\(/g)).toHaveLength(1);
    expect(body(glsl!.fragment!, 'vec4 fs_impl(').match(/look\w*\(/g)).toHaveLength(1);
  });

  it('reuses each value of a chain', () => {
    const chain = `${RETURNS}const p = vec2(v.uv.x * 2., v.uv.y);
const froth = look(p, 1.5);
const e = edge(froth);
const slope = dpdx(e);
return vec4(slope, froth.height, froth.foam, e);`;
    const m = compiled(chain);
    expect([callsInFs(m, 'look'), callsInFs(m, 'edge')]).toEqual([1, 1]);
    holdsTypeScriptsValue(chain);
  });

  it('reuses a value where a branch holds the derivative', () => {
    const branch = `let c = vec4(0., 0., 0., 1.);
if (v.uv.x > 0.3) { const froth = look(v.uv, 1.5); c = vec4(dpdx(froth.height), froth.foam, froth.height, 1.); }
return c;`;
    expect(callsInFs(compiled(branch), 'look')).toBe(1);
    holdsTypeScriptsValue(branch);
  });
});

describe('a value that differs after the early return is computed there (issue 2334)', () => {
  const TWICE: readonly (readonly [string, string])[] = [
    [
      'the author writes a field of the object',
      `${RETURNS}let froth = look(v.uv, 1.5);
const slope = dpdx(froth.height);
froth.height = froth.height + 1.;
return vec4(slope, froth.height, froth.foam, 1.);`,
    ],
    [
      'an argument is written before the call',
      `let scale = 1.5;
${RETURNS}scale = scale + v.uv.y;
const froth = look(v.uv, scale);
const slope = dpdx(froth.height);
return vec4(slope, froth.height, froth.foam, 1.);`,
    ],
    [
      'an argument is written after the call',
      `let scale = 1.5;
${RETURNS}const froth = look(v.uv, scale);
const slope = dpdx(froth.height);
scale = scale * 2.;
return vec4(slope, froth.height, froth.foam, scale);`,
    ],
  ];

  it.each(TWICE)('%s', (_label, body) => {
    expect(callsInFs(compiled(body), 'look')).toBe(2);
    holdsTypeScriptsValue(body);
  });

  it('a helper that samples a texture keeps its own call, with the gradients inside', () => {
    const m = compiled(
      `${RETURNS}const c = tint(v.uv);
return vec4(dpdx(c.x), c.x, c.y, 1.);`,
      'function tint(p: vec2): vec4 { return textureSample(t, s, p); }\n',
    );
    expect(emitModule(m)).toMatch(/textureSampleGrad\(/);
  });
});

describe('a value that depends on where it is computed keeps its place (issue 2334)', () => {
  const ACC = 'declare const acc: texture_storage_2d<"r32float", "read_write">;\n';
  const READS: readonly (readonly [string, string])[] = [
    ['a number', 'function get(): f32 { return textureLoad(acc, vec2i(0, 0)).x; }\n'],
    ['a class', 'function get(): Look { return new Look(textureLoad(acc, vec2i(0, 0)).x, 1.); }\n'],
  ];

  it.each(READS)('a helper that reads a written storage texture as %s', (label, get) => {
    const height = label === 'a class' ? 'c.height' : 'c';
    const source = program(
      `${RETURNS}textureStore(acc, vec2i(0, 0), vec4(v.uv.y, 0., 0., 1.));
const c = get();
return vec4(dpdx(${height}), ${height}, 0., 1.);`,
      `${ACC}${get}`,
    );
    const m = bothTake(source, { allowedWarnings: ['Backend emit failed: '] }).result.module;
    const body = m.funcs.find((f) => f.name === 'fs')!.body;
    const store = body.findIndex((s) => s.s === 'call');
    const readsAfter = body.slice(store).filter((s) => s.s === 'let' && s.name === 'c');
    expect(readsAfter).toMatchObject([{ expr: { op: 'call', fn: 'get' } }]);
  });

  it.each([
    ['in the entry', 'const c = subgroupAdd(v.uv.x);', ''],
    [
      'in a helper',
      'const c = sum(v.uv.x);',
      'function sum(x: f32): f32 { return subgroupAdd(x); }\n',
    ],
  ])('a subgroup operation %s after the return is refused in both halves', (_l, line, extra) => {
    const { compiler, editor } = bothHalves(
      program(`${RETURNS}${line}\nreturn vec4(dpdx(c), c, 1., 1.);`, extra),
    );
    expect(compiler.some((d) => d.includes('TS8052') && d.includes('subgroupAdd()'))).toBe(true);
    expect(editor.filter((d) => d.includes('TS8052'))).toEqual(
      compiler.filter((d) => d.includes('TS8052')),
    );
  });
});

describe('an effect runs as often as the author wrote it (issue 2334)', () => {
  const HITS = 'declare const hits: storage<array<f32>, "read_write">;\n';
  const COUNT = 'function count(x: f32): f32 { hits[0] = hits[0] + 1.; return x * 2.; }\n';
  const EXTRA = `${HITS}${COUNT}`;

  it('a helper that writes a binding is not moved and not dropped', () => {
    const body = `${RETURNS}const froth = look(v.uv, 1.5);
const n = count(froth.height);
const slope = dpdx(froth.height);
return vec4(slope, n, froth.foam, 1.);`;
    const m = compiled(body, EXTRA);
    expect([callsInFs(m, 'look'), callsInFs(m, 'count')]).toEqual([1, 1]);
    holdsTypeScriptsValue(body, EXTRA);
  });
});
