import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler.js';
import { mangle, obfuscate, prune } from '../../emit-prod.js';
import { emitGlslModule } from '../backends/glsl.js';
import { emitFragment, emitModule } from '../backends/wgsl.js';
import type { Expr, ModuleDecl, ShaderType } from '../ir/index.js';
import { dropUnreadConstants, dropUnreadStructs } from './drop-unread-constants.js';

const moduleOf = (body: string): ModuleDecl => {
  const { module, diagnostics } = compile(`"use typeshade";\n${body}\n`);
  expect(diagnostics).toEqual([]);
  return module!;
};
const keptIn = (body: string): string[] =>
  dropUnreadConstants(moduleOf(body)).consts.map((c) => c.name);
const FRAGMENT = '@fragment export function fs(p: builtin<"position">): location<0, vec4f>';

const LAYOUT = `namespace LAYOUT {
  export const shift: u32 = 8;
  export const mask: u32 = 255;
  export const unusedA: u32 = 1;
  export const unusedB: u32 = 2;
}
${FRAGMENT} { return vec4f(f32((u32(p.x) >> LAYOUT.shift) & LAYOUT.mask)); }`;

describe('a production emit declares only the constants that the shader reads (#2626, C1)', () => {
  it('drops the members of a namespace that no function reads', () => {
    expect(keptIn(LAYOUT)).toEqual(['LAYOUT_shift', 'LAYOUT_mask']);
  });

  it('writes none of them in the obfuscated text of either target', () => {
    const m = moduleOf(LAYOUT);
    expect(emitModule(m, { plugins: [prune(), mangle()] }).match(/const /g)).toHaveLength(2);
    const glsl = emitGlslModule(m, 'fragment', { plugins: [prune(), mangle()] });
    expect(glsl.match(/const /g)).toHaveLength(2);
    expect(emitModule(m, { plugins: obfuscate() })).not.toContain('const ');
    expect(emitGlslModule(m, 'fragment', { plugins: obfuscate() })).not.toContain('const ');
  });

  it('gives a dropped constant no name in the map of a driver log', () => {
    const renames = new Map<string, string>();
    emitModule(moduleOf(LAYOUT), { plugins: [prune(), mangle({ renames })] });
    expect(renames.has('LAYOUT_mask')).toBe(true);
    expect(renames.has('LAYOUT_unusedA')).toBe(false);
  });

  it('leaves the readable text and the renamer alone as they were', () => {
    const m = moduleOf(LAYOUT);
    expect(emitModule(m)).toContain('LAYOUT_unusedA');
    expect(emitModule(m, { plugins: [mangle()] }).match(/const /g)).toHaveLength(4);
    expect(emitModule(m, { plugins: [prune()] })).not.toContain('LAYOUT_unusedA');
  });

  it('keeps a constant that a kept constant, a module variable or a loop reads', () => {
    const kept = keptIn(`const BASE = vec2f(1., 2.);
const TABLE: array<vec2f, 2> = [BASE, BASE];
const START: f32 = 3.;
const COUNT: i32 = 4;
const NOBODY: f32 = 5.;
let total: f32 = START;
${FRAGMENT} {
  for (let i = 0; i < COUNT; i++) { if (p.x > f32(i)) { total += TABLE[i % 2].x; } }
  return vec4f(total);
}`);
    expect(kept).toEqual(['BASE', 'TABLE', 'START', 'COUNT']);
  });

  it('keeps every constant beside a global of the host, whose text the module cannot read', () => {
    expect(
      keptIn(`declare const HOST: extern<f32>;
const NOBODY: f32 = 5.;
${FRAGMENT} { return vec4f(HOST + p.x); }`),
    ).toEqual(['NOBODY']);
  });

  it('keeps a constant that sizes a workgroup, which an attribute names', () => {
    const m = moduleOf(`const WG = 8;
const NOBODY: f32 = 5.;
declare const out: storage<array<f32>, "read_write">;
@compute([8]) export function cs(id: builtin<"global_invocation_id">): void { out[id.x] = 1.; }`);
    const named: ModuleDecl = {
      ...m,
      consts: [
        ...m.consts.filter((c) => c.name !== 'WG'),
        { name: 'WG', type: { kind: 'scalar', scalar: 'u32' }, wgslValue: 8, cpuValue: 8 },
      ],
      funcs: m.funcs.map((f) => ({ ...f, attrs: ['@compute @workgroup_size(WG)'] })),
    };
    expect(dropUnreadConstants(named).consts.map((c) => c.name)).toEqual(['WG']);
  });

  it('keeps a constant that a result attribute or a hand-built reference names', () => {
    const m = moduleOf(`const LOC: f32 = 0.;
const Q: f32 = 1.;
const NOBODY: f32 = 5.;
${FRAGMENT} { return vec4f(p.x); }`);
    const type = { kind: 'scalar', scalar: 'f32' } as const;
    const named: ModuleDecl = {
      ...m,
      funcs: m.funcs.map((f) => ({
        ...f,
        retAttr: '@location(LOC)',
        body: [{ s: 'let', name: 'q', type, expr: { op: 'varref', type, name: 'Q' } }, ...f.body],
      })),
    };
    expect(dropUnreadConstants(named).consts.map((c) => c.name)).toEqual(['LOC', 'Q']);
  });

  it('keeps every constant of a module with no entry point, whose text a host splices', () => {
    expect(keptIn('export const PI: f32 = 3.;')).toEqual(['PI']);
    const fragment = emitFragment(moduleOf('export const PI: f32 = 3.;'), { plugins: [prune()] });
    expect(fragment.declares.consts).toEqual(['PI']);
  });

  it('returns the same module when every constant is read', () => {
    const m = moduleOf(`const K: f32 = 5.;\n${FRAGMENT} { return vec4f(p.x * K); }`);
    expect(dropUnreadConstants(m)).toBe(m);
  });
});

const ROW = `class Row { a: f32 = 1.; b: f32 = 2.; }`;
const structsIn = (text: string): string[] =>
  [...text.matchAll(/struct (\w+)/g)].map((found) => found[1]!);

describe('a production emit declares only the structs that the shader names (#3254)', () => {
  it('drops a struct whose object the optimizer split, which the default emit keeps', () => {
    const m = moduleOf(`${ROW}
${FRAGMENT} { const r = new Row(); return vec4f(r.a + r.b + p.x); }`);
    expect(structsIn(emitModule(m))).toEqual(['Row']);
    expect(structsIn(emitModule(m, { plugins: [prune()] }))).toEqual([]);
  });

  it('keeps a struct that a binding, a field or a module variable names', () => {
    const m = moduleOf(`interface In { x: f32 }
interface Held { inner: In; y: f32 }
interface Kept { z: f32 }
declare const u: uniform<Held>;
interface Spare { w: f32 }
declare const spare: uniform<Spare>;
let k: Kept = { z: 2. };
${FRAGMENT} { return vec4f(u.y + k.z + p.x); }`);
    expect(structsIn(emitModule(m, { plugins: [prune()] })).sort()).toEqual([
      'Held',
      'In',
      'Kept',
      'Spare',
    ]);
  });

  it('keeps a struct that only a variable or an initializer of a built module names', () => {
    const m = moduleOf(`let k: f32 = 1.;\n${FRAGMENT} { return vec4f(k + p.x); }`);
    const f32: ShaderType = { kind: 'scalar', scalar: 'f32' };
    const type: ShaderType = { kind: 'struct', name: 'P' };
    const value: Expr = {
      op: 'member',
      type: f32,
      field: 'a',
      base: { op: 'construct', type, args: [{ op: 'lit', type: f32, value: 1 }] },
    };
    const built = { ...m, structs: [{ name: 'P', fields: [{ name: 'a', type: f32 }] }] };
    const [k] = m.vars!;
    const constant = { name: 'c', type: f32, wgslValue: 0, cpuValue: 0, valueExpr: value };
    for (const reading of [
      { ...built, vars: [{ ...k!, type, init: undefined }] },
      { ...built, vars: [{ ...k!, init: value }] },
      { ...built, consts: [constant] },
    ])
      expect(dropUnreadStructs(reading).structs).toHaveLength(1);
    expect(dropUnreadStructs(built).structs).toEqual([]);
  });

  it('keeps every struct of a module that the host joins to its own text', () => {
    const m = moduleOf(`export interface P { x: f32 }
export function lib(a: f32): f32 { const q: P = { x: a }; return q.x * q.x; }`);
    expect(structsIn(emitModule(m, { plugins: [prune()] }))).toEqual(['P']);
  });
});
