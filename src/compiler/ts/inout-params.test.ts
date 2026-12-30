// Verifies: Rule 8.10 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { dispatchCompute } from '../../core/debug/dispatch.js';
import { fnWrites } from '../../core/passes/effects.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { keepHelpers } from '../../core/testing/keep-helpers.js';

const LOCAL = `"use typeshade";
class P {
  v: f32;
  bump(d: f32): void {
    this.v = this.v + d;
  }
  doubled(): f32 {
    return this.v * 2.;
  }
}
@fragment export function fs(): vec4 {
  let p = new P();
  p.bump(0.25);
  p.bump(0.5);
  return vec4(p.doubled(), 0., 0., 1.);
}
`;

describe('WGSL spells it as a pointer, and reads through it', () => {
  it(
    'the parameter, the body and the argument',
    keepHelpers(() => {
      const r = compile(LOCAL);
      expect(r.diagnostics).toEqual([]);
      expect(r.wgsl).toContain('fn P_bump(self_: ptr<function, P>, d: f32) {');
      expect(r.wgsl).toContain('  (*self_).v = ((*self_).v + d);');
      expect(r.wgsl).toContain('  P_bump(&p, 0.25);');
      expect(r.wgsl).toContain('fn P_doubled(self_: ptr<function, P>) -> f32 {');
      expect(r.wgsl).toContain('P_doubled(&p)');
    }),
  );

  it('a pointer the function already holds is passed on, not addressed again', () => {
    const r = compile(`"use typeshade";
class P {
  v: f32;
  bump(d: f32): void {
    this.v = this.v + d;
  }
  twice(d: f32): void {
    this.bump(d);
    this.bump(d);
  }
}
@fragment export function fs(): vec4 {
  let p = new P();
  p.twice(0.25);
  return vec4(p.v, 0., 0., 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('  P_bump(self_, d);\n  P_bump(self_, d);');
    expect(r.wgsl).not.toContain('&(*self_)');
  });
});

describe('GLSL ES 3.00 reads a local object by name, with no pointer and one function', () => {
  it(
    'the parameter, the body and the argument',
    keepHelpers(() => {
      const r = compile(LOCAL);
      expect(r.diagnostics).toEqual([]);
      const g = r.glsl!.fragment;
      expect(g).toContain('void P_bump_fs_p(float d) {');
      expect(g).toContain('  fs_p.v = (fs_p.v + d);');
      expect(g).toContain('  P_bump_fs_p(0.25);');
      expect(g).toContain('float P_doubled_fs_p() {');
      expect(g.match(/void P_bump\w*\(/g)).toHaveLength(1);
      expect(g).not.toContain('&');
    }),
  );
});

describe('one WGSL function per address space its calls use', () => {
  const SPACES = `"use typeshade";
declare const ps: storage<array<P>, "read_write">;
let held: P = { v: 0. };
class P {
  v: f32;
  bump(d: f32): void {
    this.v = this.v + d;
  }
}
@compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  ps[gid.x].bump(0.25);
  held.bump(0.5);
  let local = new P();
  local.bump(1.);
  ps[gid.x].v = ps[gid.x].v + local.v + held.v;
}
`;

  it('three spaces, three copies, each with its own pointer type', () => {
    const r = compile(SPACES);
    expect(r.diagnostics).toEqual([]);
    const w = r.wgsl!;
    expect(w).toContain('fn P_bump_storage(self_: ptr<storage, P, read_write>, d: f32) {');
    expect(w).toContain('fn P_bump_private(self_: ptr<private, P>, d: f32) {');
    expect(w).toContain('fn P_bump_function(self_: ptr<function, P>, d: f32) {');
    expect(w).toContain('  P_bump_storage(&ps[gid.x], 0.25);');
    expect(w).toContain('  P_bump_private(&held, 0.5);');
    expect(w).toContain('  P_bump_function(&local, 1.0);');
  });

  it('one space and the function keeps its name, which is every other module', () => {
    const r = compile(LOCAL);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('fn P_bump(');
    expect(r.wgsl).not.toContain('P_bump_function');
  });

  it('GLSL writes one function for all three, since inout carries no space', () => {
    const r = compile(SPACES.replace('@compute([1, 1, 1])', '@compute([1, 1, 1])'));
    expect(r.diagnostics).toEqual([]);
    expect(r.module.funcs.filter((f) => f.name.startsWith('P_bump'))).toHaveLength(1);
    expect(r.module.funcs.find((f) => f.name === 'P_bump')!.params[0]!.mode).toBe('inout');
  });
});

describe('a write through a reference is an effect', () => {
  it('the call statement is not dropped as dead', () => {
    const r = compile(LOCAL);
    expect(r.wgsl).toContain('P_bump(&p, 0.25);');
    expect(fnWrites(r.module).get('P_bump')).toEqual({ outside: new Set(), params: new Set([0]) });
  });

  it("the caller writes what the argument is rooted at, not the callee's word for it", () => {
    const r = compile(`"use typeshade";
declare const ps: storage<array<P>, "read_write">;
class P {
  v: f32;
  bump(d: f32): void {
    this.v = this.v + d;
  }
}
@compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  ps[gid.x].bump(0.25);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect([...fnWrites(r.module).get('k')!.outside]).toEqual(['ps']);
  });

  it('a write to a local through a reference is not a write the caller exports', () => {
    const r = compile(LOCAL);
    expect(fnWrites(r.module).get('fs')).toEqual({ outside: new Set(), params: new Set() });
  });
});

describe('both CPU backends see the write, as the GPU does', () => {
  it('the oracle and the codegen agree on a local receiver', () => {
    const r = compile(`"use typeshade";
class P {
  v: f32;
  bump(d: f32): void {
    this.v = this.v + d;
  }
}
export function probe(): f32 {
  let p = new P();
  p.bump(0.25);
  p.bump(0.5);
  return p.v;
}
@fragment export function fs(): vec4 {
  return vec4(probe(), 0., 0., 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(r.module).fns['probe']!()).toBeCloseTo(0.75, 6);
    }
  });

  it('a dispatch writes through to the storage buffer', () => {
    const r = compile(`"use typeshade";
declare const ps: storage<array<P>, "read_write">;
class P {
  v: f32;
  bump(d: f32): void {
    this.v = this.v + d;
  }
}
@compute([4, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= u32(ps.length)) {
    return;
  }
  ps[gid.x].bump(0.5);
}
`);
    expect(r.diagnostics).toEqual([]);
    const bindings = { ps: [{ v: 1 }, { v: 2 }, { v: 3 }, { v: 4 }] as unknown as CpuValue };
    dispatchCompute(r.module, 'k', 1, bindings);
    expect<unknown>(bindings.ps).toEqual([{ v: 1.5 }, { v: 2.5 }, { v: 3.5 }, { v: 4.5 }]);
  });
});
