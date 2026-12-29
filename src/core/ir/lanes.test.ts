import { describe, expect, it } from 'bun:test';
import { emitModule } from '../backends/wgsl.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { compileModule } from '../oracle.js';
import { canonicalLanes } from '../passes/canonical-lanes.js';
import { mapExpr } from '../passes/opt/ir-transform.js';
import {
  fieldLanes,
  isCanonicalLane,
  laneAt,
  laneIndex,
  memberOn,
  readSwizzle,
  swizzle,
  writtenLanes,
} from './lanes.js';
import type { Expr, ModuleDecl } from './nodes.js';
import { f32T, f64T, vec2fT, vec3f64T, vec3fT, vec4fT, type ShaderType } from './types.js';

const vector = (type: ShaderType): Expr => ({ op: 'param', type, name: 'v' });
const member = (base: Expr, field: string, type: ShaderType): Extract<Expr, { op: 'member' }> => ({
  op: 'member',
  type,
  base,
  field,
});

describe('the lanes of a vector', () => {
  it('reads both letter families as the same lanes', () => {
    expect([...'xyzw'].map(laneIndex)).toEqual([0, 1, 2, 3]);
    expect([...'rgba'].map(laneIndex)).toEqual([0, 1, 2, 3]);
    expect(['', 'xy', 'q', 'length'].map(laneIndex)).toEqual([-1, -1, -1, -1]);
    expect(fieldLanes('bgr')).toEqual([2, 1, 0]);
  });

  it('names the fault of a swizzle that no vector has', () => {
    expect(readSwizzle('zyx', 3)).toEqual([2, 1, 0]);
    expect(readSwizzle('xyzwx', 4)).toMatchObject({ fault: 'count' });
    expect(readSwizzle('xg', 4)).toMatchObject({ fault: 'mixed', letter: 'g' });
    expect(readSwizzle('xq', 4)).toMatchObject({ fault: 'letter', letter: 'q' });
    expect(readSwizzle('xz', 2)).toMatchObject({ fault: 'range', letter: 'z' });
  });

  it('composes a swizzle of a swizzle into one step on the vector', () => {
    const v = vector(vec4fT);
    const inner = swizzle(v, [2, 1, 0]);
    expect(swizzle(inner, [2, 0])).toMatchObject({ base: v, field: 'xz', type: vec2fT });
    expect(laneAt(inner, 1)).toMatchObject({ base: v, field: 'y', type: f32T });
    expect(laneAt(swizzle(vector(vec3f64T), [1, 0]), 0)).toMatchObject({ field: 'y', type: f64T });
  });

  it('keeps the span and the marks of the swizzle that it composes', () => {
    const inner = Object.assign(swizzle(vector(vec4fT), [2, 1]), { __mark: true });
    expect(laneAt(inner, 0)).toMatchObject({ field: 'z', __mark: true });
  });

  it('refuses a lane that the vector does not have', () => {
    expect(() => laneAt(vector(vec2fT), 2)).toThrow('a vector of 2 has no lanes [2]');
    expect(() => laneAt(swizzle(vector(vec4fT), [2, 3]), 2)).toThrow('a vector of 2');
    expect(() => laneAt(vector(f32T), 0)).toThrow('a scalar has no lanes');
  });

  it('keeps the spelling of the author beside the lanes', () => {
    const v = vector(vec4fT);
    const written = swizzle(swizzle(v, [2, 1, 0], '.bgr'), [1], '[1]');
    expect([written.field, writtenLanes(written)]).toEqual(['y', '.bgr[1]']);
    expect(writtenLanes(laneAt(v, 0))).toBe('.x');
    expect(Object.keys(written).sort()).toEqual(['base', 'field', 'op', 'type']);
  });

  it('composes when a rewrite puts a swizzle under a swizzle', () => {
    const v = vector(vec4fT);
    const read = member({ op: 'varref', type: vec3fT, name: 'c' }, 'x', f32T);
    const put = mapExpr(read, (e) => (e.op === 'varref' ? swizzle(v, [2, 1, 0], '.bgr') : e));
    expect(put).toMatchObject({ op: 'member', base: v, field: 'z' });
    expect(put.op === 'member' && writtenLanes(put)).toBe('.bgr.x');
  });

  it('leaves the field of a struct alone, whatever its name', () => {
    const s = vector({ kind: 'struct', name: 'S' });
    expect(memberOn(member(s, 'r', f32T), s)).toEqual(member(s, 'r', f32T));
    expect(isCanonicalLane(member(member(s, 'rgb', vec3fT), 'x', f32T))).toBe(true);
  });
});

describe('a module that a host builds by hand with other lane names', () => {
  const v = vector(vec4fT);
  const nested = member(member(v, 'bgr', vec3fT), 'r', f32T);
  const module: ModuleDecl = {
    consts: [],
    structs: [],
    bindings: [],
    funcs: [
      {
        name: 'f',
        params: [{ name: 'v', type: vec4fT }],
        ret: f32T,
        body: [{ s: 'return', expr: nested }],
      },
    ],
  };

  it('has one meaning on each target', () => {
    expect(isCanonicalLane(nested)).toBe(false);
    expect(emitModule(module)).toContain('return v.z;');
    expect(compileModule(module).fns['f']!([1, 2, 3, 4])).toBe(3);
    expect(compileModuleJs(module).fns['f']!([1, 2, 3, 4])).toBe(3);
  });

  it('has one meaning in the value of a module constant and of a module variable', () => {
    const literal: Expr = {
      op: 'construct',
      type: vec4fT,
      args: [1, 2, 3, 4].map((value): Expr => ({ op: 'lit', type: f32T, value })),
    };
    const value = member(literal, 'b', f32T);
    const read = canonicalLanes({
      ...module,
      consts: [{ name: 'K', type: f32T, wgslValue: 0, cpuValue: 0, valueExpr: value }],
      vars: [{ name: 'v0', space: 'private', type: f32T, init: value }],
    });
    expect(read.consts[0]!.valueExpr).toMatchObject({ field: 'z' });
    expect(read.vars![0]!.init).toMatchObject({ field: 'z' });
    expect(canonicalLanes(read)).toBe(read);
  });
});
