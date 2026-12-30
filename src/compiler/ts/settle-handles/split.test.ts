import { describe, expect, it } from 'bun:test';
import { CpuTexture } from '../../../core/cpu-texture.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { f32T, type ShaderType, u32T } from '../../../core/ir/types.js';
import { namesInModule } from '../../../core/passes/fresh-names.js';
import { compileModule } from '../../../core/oracle.js';
import { RW, textureEntry } from '../../../testing/texture-programs.js';
import { bothTake } from '../../../testing/both-halves.js';
import { splitHolders } from './split.js';

const written = (before: string): ModuleDecl =>
  bothTake(textureEntry('out[0] = 1.;', before), { allowedWarnings: ['TS8070'] }).result.module;

const HELPERS = `function first(z: ${RW}, v: f32): ${RW} { return z; }
export function keep(o: array<f32>): void { const s: S = { t: first(tex, 1.), k: 1. }; o[0] = wr(s.t, 0, 1.) + rd(s.t, 0); }`;

function moduleWith(ret: ShaderType, body: (m: ModuleDecl) => Stmt[]): ModuleDecl {
  const m = written(HELPERS);
  const f: FuncDecl = { name: 'made', params: [], ret, body: [] };
  return { ...m, funcs: [...m.funcs, { ...f, body: body(m) }] };
}

const callOf = (m: ModuleDecl, fn: string, args: Expr[]): Expr => {
  const declRef = m.funcs.find((f) => f.name === fn)!;
  return { op: 'call', type: declRef.ret, fn, args, declRef };
};
const lit = (type: ShaderType, value: number): Expr => ({ op: 'lit', type, value });
const texture = (m: ModuleDecl, name: string): Expr => ({
  op: 'varref',
  type: m.bindings.find((b) => b.name === name)!.type,
  name,
});

function run(m: ModuleDecl): readonly number[] {
  const textures = [3, 7].map((v) => {
    const t = new CpuTexture(2, 1, 'r32float');
    t.store([0, 0], [v, 0, 0, 1]);
    return t;
  });
  const { fns, setBinding } = compileModule(m);
  setBinding('tex', textures[0] as never);
  setBinding('tex2', textures[1] as never);
  const result = fns['made']!() as unknown as number;
  return [result, ...textures.map((t) => t.load([0, 0])[0]!)];
}

function splitRunsAsBefore(m: ModuleDecl, want: readonly number[]): void {
  const names = { reserved: namesInModule(m), valueStructs: new Map() };
  expect(run(m)).toEqual([...want]);
  expect(run(splitHolders(m, names))).toEqual([...want]);
}

describe('splitHolders keeps what a function does', () => {
  it('where the index of a store into a list has an effect', () => {
    splitRunsAsBefore(
      moduleWith(f32T, (m) => {
        const tex = texture(m, 'tex');
        const type: ShaderType = { kind: 'array', elem: tex.type, size: 2 };
        const list: Expr = { op: 'varref', type, name: 'l' };
        const stored = callOf(m, 'wr', [texture(m, 'tex2'), lit(u32T, 0), lit(f32T, 1)]);
        const idx: Expr = { op: 'construct', type: u32T, args: [stored] };
        const read: Expr = { op: 'index', type: tex.type, base: list, idx: lit(u32T, 0) };
        return [
          { s: 'var', name: 'l', type, init: { op: 'construct', type, args: [tex, tex] } },
          { s: 'assign', target: { op: 'index', type: tex.type, base: list, idx }, expr: tex },
          { s: 'return', expr: callOf(m, 'rd', [read, lit(u32T, 0)]) },
        ];
      }),
      [3, 3, 1],
    );
  });

  it('where an object that it returns has an effect in it', () => {
    const type: ShaderType = { kind: 'struct', name: 'S' };
    const m = moduleWith(type, (of) => {
      const stored = callOf(of, 'wr', [texture(of, 'tex2'), lit(u32T, 0), lit(f32T, 5)]);
      const t = callOf(of, 'first', [texture(of, 'tex'), stored]);
      return [{ s: 'return', expr: { op: 'construct', type, args: [t, lit(f32T, 2)] } }];
    });
    const made = m.funcs.at(-1)!;
    const object: Expr = { op: 'call', type, fn: 'object', args: [], declRef: made };
    const body: Stmt[] = [
      { s: 'return', expr: { op: 'member', type: f32T, base: object, field: 'k' } },
    ];
    const funcs = m.funcs.map((f) => (f === made ? { ...f, name: 'object' } : f));
    splitRunsAsBefore(
      { ...m, funcs: [...funcs, { name: 'made', params: [], ret: f32T, body }] },
      [2, 3, 5],
    );
  });

  it('where a list has more textures than it counts', () => {
    const m = moduleWith(f32T, () => []);
    const tex = texture(m, 'tex');
    const type: ShaderType = { kind: 'array', elem: tex.type, size: 300 };
    const l: Expr = { op: 'param', type, name: 'l' };
    const read: Expr = { op: 'index', type: tex.type, base: l, idx: lit(u32T, 299) };
    const last: FuncDecl = {
      name: 'last',
      params: [{ name: 'l', type }],
      ret: f32T,
      body: [{ s: 'return', expr: callOf(m, 'rd', [read, lit(u32T, 0)]) }],
    };
    const args = Array.from({ length: 300 }, (_, i) => (i === 299 ? texture(m, 'tex2') : tex));
    const list: Expr = { op: 'construct', type, args };
    const call: Expr = { op: 'call', type: f32T, fn: 'last', args: [list], declRef: last };
    const made = { ...m.funcs.at(-1)!, body: [{ s: 'return', expr: call }] as Stmt[] };
    splitRunsAsBefore({ ...m, funcs: [...m.funcs.slice(0, -1), last, made] }, [7, 3, 7]);
  });
});
