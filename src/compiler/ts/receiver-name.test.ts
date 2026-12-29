import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';
import { at, stops } from '../../testing/debug-stops.js';

function values(source: string, bindings: Record<string, unknown> = {}): unknown[] {
  const { result } = bothTake(source);
  return [compileModule, compileModuleJs].map((make) => {
    const cpu = make(result.module);
    for (const [name, value] of Object.entries(bindings)) cpu.setBinding(name, value as never);
    return cpu.fns['f']!();
  });
}

const PRE = '"use typeshade";\n';
const APPLY = 'function apply(g: (a: f32) => f32): f32 { return g(1.); }\n';

describe("the receiver of a method gives way to the author's self_", () => {
  it('spares an arrow parameter in a method (#2685)', () => {
    const source = `${PRE}${APPLY}class B { v: f32 = 2.; w(): f32 { return apply((self_: f32) => self_ + this.v); } }
export function f(): f32 { return new B().w(); }
`;
    expect(values(source)).toEqual([3, 3]);
  });

  it('spares a module variable read in a method (#3247)', () => {
    const source = `${PRE}class V { n: f32 = 1.; get(): f32 { return this.n * 10. + self_.n; } }
let self_: V = { n: 0.5 };
export function f(): f32 { const v = new V(); return v.get(); }
`;
    expect(values(source)).toEqual([10.5, 10.5]);
    expect(bothTake(source).result.wgsl).toContain('self__1');
  });

  it('spares a uniform read in a method (#3247)', () => {
    const source = `${PRE}class V { n: f32 = 1.; get(): f32 { return this.n * 10. + self_.n; } }
declare const self_: uniform<V>;
export function f(): f32 { const v = new V(); return v.get(); }
`;
    expect(values(source, { self_: { n: 0.5 } })).toEqual([10.5, 10.5]);
    expect(bothTake(source).result.wgsl).toContain('self__1');
  });

  it('spares a module constant read in a method', () => {
    const source = `${PRE}const self_: f32 = 0.5;
class V { n: f32 = 1.; get(): f32 { return this.n * 10. + self_; } }
export function f(): f32 { return new V().get(); }
`;
    expect(values(source)).toEqual([10.5, 10.5]);
  });

  it.each([
    [
      'a method',
      'class C { n: f32 = 1.; m(self_: f32): f32 { return self_ + this.n * 10.; } }',
      'new C().m(2.)',
    ],
    [
      'a method that writes a field',
      'class C { n: f32 = 1.; m(self_: f32): f32 { this.n += self_; return this.n; } }',
      'new C().m(11.)',
    ],
    [
      'a setter',
      'class C { n: f32 = 1.; set v(self_: f32) { this.n = self_ + this.n * 10.; } }',
      'g()',
    ],
    [
      'a constructor',
      'class C { n: f32 = 1.; m: f32; constructor(self_: f32) { this.m = self_ + this.n * 10.; } }',
      'new C(2.).m',
    ],
    [
      'a static method',
      'class C { static k: f32 = 10.; static m(self_: f32): f32 { return self_ + this.k; } }',
      'C.m(2.)',
    ],
    [
      'a method of a generic class',
      'class C<T extends f32> { n: f32 = 1.; m(self_: f32): f32 { return self_ + this.n * 10.; } }',
      'new C<f32>().m(2.)',
    ],
  ])('takes a parameter of %s named self_', (_, declared, call) => {
    const setter = call === 'g()';
    const source = `${PRE}${declared}
${setter ? 'function g(): f32 { const c = new C(); c.v = 2.; return c.n; }\n' : ''}export function f(): f32 { return ${call}; }
`;
    expect(values(source)).toEqual([12, 12]);
  });

  it('spares a local in a method that writes a field', () => {
    const source = `${PRE}class C { n: f32 = 1.; m(): f32 { const self_ = 11.; this.n += self_; return this.n; } }
export function f(): f32 { return new C().m(); }
`;
    expect(values(source)).toEqual([12, 12]);
  });

  it('spares a local in a constructor', () => {
    const source = `${PRE}class C { n: f32 = 1.; constructor() { const self_ = 11.; this.n += self_; } }
export function f(): f32 { return new C().n; }
`;
    expect(values(source)).toEqual([12, 12]);
  });

  it('spares a parameter through super and inheritance', () => {
    const source = `${PRE}class A { n: f32 = 1.; m(self_: f32): f32 { return self_ + this.n; } }
class B extends A { m(self_: f32): f32 { return super.m(self_) * 10. + this.n; } }
export function f(): f32 { return new B().m(2.); }
`;
    expect(values(source)).toEqual([31, 31]);
  });

  it('spares a module variable reached by a nested closure that reads this', () => {
    const source = `${PRE}let self_: f32 = 100.;
class C { n: f32 = 1.; m(): f32 {
  const g = (): f32 => { const h = (): f32 => this.n + self_; return h(); };
  return g();
} }
export function f(): f32 { return new C().m(); }
`;
    expect(values(source)).toEqual([101, 101]);
  });

  it('spares a captured local that writes and reads with this', () => {
    const source = `${PRE}class C { n: f32 = 1.; m(): f32 {
  let self_ = 100.;
  const g = (): void => { self_ += this.n; this.n += 1.; };
  g();
  return self_ + this.n;
} }
export function f(): f32 { return new C().m(); }
`;
    expect(values(source)).toEqual([103, 103]);
  });

  it('spares a captured parameter handed to a function value', () => {
    const source = `${PRE}${APPLY}class C { n: f32 = 1.; m(self_: f32): f32 { return apply((a: f32) => a + self_ + this.n * 10.); } }
export function f(): f32 { return new C().m(2.); }
`;
    expect(values(source)).toEqual([13, 13]);
  });

  it('spares a parameter of an object literal method', () => {
    const source = `${PRE}export function f(): f32 {
  const o = { n: 1., m(self_: f32): f32 { return self_ + this.n * 10.; } };
  return o.m(2.);
}
`;
    expect(values(source)).toEqual([12, 12]);
  });

  it('spares an array parameter whose methods read this', () => {
    const source = `${PRE}class C { n: f32 = 2.; m(self_: array<f32, 3>): f32 {
  const g = self_.map((v) => v + this.n);
  return g[2] + self_.reduce((p, v) => p + v * this.n, 0.);
} }
export function f(): f32 { return new C().m([1., 2., 3.]); }
`;
    expect(values(source)).toEqual([17, 17]);
  });

  it('spares the array of a kernel function named self_', () => {
    const source = `${PRE}let self_k: f32 = 100.;
export function k(self_: array<f32>, o: array<f32>): void {
  o[0] = self_.reduce((p, w) => p + w + self_k, 0.);
}
`;
    const { result } = bothTake(source, { allowedWarnings: ['TS8070'] });
    const out = [0];
    compileModule(result.module).fns['k']!([1, 2] as never, out as never);
    expect(out).toEqual([203]);
  });

  it('keeps the name self_ where nothing clashes', () => {
    const source = `${PRE}class C { n: f32 = 1.; m(): f32 { this.n += 1.; return this.n; } }
export function f(): f32 { return new C().m(); }
`;
    expect(values(source)).toEqual([2, 2]);
    const { wgsl } = bothTake(source).result;
    expect(wgsl).toContain('fn C_m(self_: ptr<function, C>) -> f32');
    expect(wgsl).not.toContain('self__1');
  });
});

describe('a debugger pause in a method reads the authored self_', () => {
  it('lists and watches the parameter, not the object', () => {
    const source = `class C { n: f32 = 1.; m(self_: f32): f32 {
  this.n += self_; // A
  return this.n;
} }
export function f(a: f32): f32 { const c = new C(); return c.m(a); }`;
    const [, locals, watched] = at(stops(source, { watch: ['self_'] }))[0]!;
    expect((locals as Record<string, unknown>).self_).toBe(2);
    expect(watched).toEqual({ self_: 2 });
  });
});
