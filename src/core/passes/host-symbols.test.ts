import { describe, expect, it } from 'bun:test';
import {
  constDecl,
  externFn,
  externVar,
  fn,
  f32T,
  location,
  module,
  vec2fT,
  vec4,
  vec4fT,
  voidT,
  Let,
  sin as sinOf,
  type Expr,
  type ModuleDecl,
} from '../ir/index.js';
import { compile } from '../../compiler/ts/compile.js';
import { mapStmt } from './opt/ir-transform.js';
import { grad } from './grad.js';
import { semanticDiff } from '../semantic-diff.js';
import { startDebugSession } from '../../debug/session.js';
import { callFn } from '../ir/call-fn.js';
import { emitFragment, emitModule, wgslBackend } from '../backends/wgsl.js';
import { emitModuleAt } from '../emit.js';
import { emitGlslFragment, emitGlslModule } from '../backends/glsl.js';
import { mangle, obfuscate } from '../../emit-prod.js';
import { reflect } from '../reflect.js';
import { compileModule } from '../oracle.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { validate } from './validate.js';
import { toPortable, fromPortable } from '../ir/portable.js';

const plugins = [undefined, [mangle()], obfuscate()];

const texts = (m: ModuleDecl, p?: ReturnType<typeof obfuscate>): readonly string[] => [
  emitModule(m, { plugins: p }),
  emitGlslModule(m, 'fragment', { plugins: p }),
];

const fragmentOf = (
  name: string,
  body: () => ReturnType<typeof vec4>,
  externs: NonNullable<ModuleDecl['externs']>,
): ModuleDecl =>
  module({
    funcs: [
      fn(name, {}, vec4fT, () => body(), {
        stage: 'fragment',
        retAttr: '@location(0)',
      }),
    ],
    externs,
  });

const calls = (name: string): ModuleDecl => {
  const host = externFn(name, { x: f32T }, f32T);
  return fragmentOf('fs', () => vec4(host(1), 0, 0, 1), [host.decl]);
};

describe('a host function and a host global', () => {
  const project = externFn('hostProject', { p: vec2fT, height: f32T }, vec4fT);
  const gain = externVar('u_gain', f32T);
  const vs = fn('vs', { p: location(0, vec2fT) }, vec4fT, ({ p }) => project(p.mul(gain.node), 0), {
    stage: 'vertex',
    retAttr: { attr: '@builtin(position)', builtin: 'position' },
  });
  const m = module({ funcs: [vs], externs: [project.decl, gain.decl] });

  it('emits the call and the read with no declaration, under every plugin', () => {
    for (const p of plugins) {
      for (const text of [
        emitModule(m, { plugins: p }),
        emitGlslModule(m, 'vertex', { plugins: p }),
      ]) {
        expect(text).toContain('hostProject(');
        expect(text).toContain('u_gain');
        expect(text).not.toMatch(/(fn|vec4) hostProject/);
        expect(text).not.toMatch(/float u_gain|var.* u_gain/);
      }
    }
  });

  it('lists both in reflect() and in a fragment', () => {
    expect(reflect(m).requires).toEqual([
      {
        kind: 'function',
        name: 'hostProject',
        wgsl: 'hostProject',
        glsl: 'hostProject',
        params: [
          { name: 'p', type: 'vec2<f32>' },
          { name: 'height', type: 'f32' },
        ],
        result: 'vec4<f32>',
      },
      {
        kind: 'global',
        name: 'u_gain',
        wgsl: 'u_gain',
        glsl: 'u_gain',
        type: 'f32',
      },
    ]);
    expect(emitFragment(m, { entryPoints: true }).requires).toEqual(['hostProject', 'u_gain']);
    expect(emitGlslFragment(m, 'vertex', { entryPoints: true }).requires).toEqual([
      'hostProject',
      'u_gain',
    ]);
  });

  it('lists only what a function uses', () => {
    const idle = externVar('u_idle', f32T);
    const unused = externFn('hostIdle', {}, f32T);
    const n = module({
      funcs: [vs],
      externs: [project.decl, gain.decl, idle.decl, unused.decl],
    });
    expect(reflect(n).requires.map((r) => r.name)).toEqual(['hostProject', 'u_gain']);
    expect(emitFragment(n, { entryPoints: true }).requires).toEqual(['hostProject', 'u_gain']);
  });

  it('keeps the mark and the declarations through the portable form', () => {
    const back = fromPortable(toPortable(m, '1'));
    expect(emitModule(back)).toBe(emitModule(m));
    expect(reflect(back).requires).toEqual(reflect(m).requires);
  });

  it('gives the result of a function with no value as void', () => {
    const log = externFn('hostLog', {}, voidT);
    const host = fn('fs', {}, vec4fT, () => vec4(0, 0, 0, 1), {
      stage: 'fragment',
      retAttr: '@location(0)',
    });
    const withCall = {
      ...host,
      body: [{ s: 'call' as const, expr: log().expr }, ...host.body],
    };
    const n = module({ funcs: [withCall], externs: [log.decl] });
    expect(reflect(n).requires).toMatchObject([{ result: 'void', params: [] }]);
    expect(emitModule(n)).toContain('hostLog();');
  });
});

describe('the spelling of a host symbol', () => {
  it('takes "_" after a name the target reserves or predeclares (G3)', () => {
    const cases = [
      ['ref', 'ref_', 'ref'],
      ['smooth', 'smooth_', 'smooth_'],
      ['sin', 'sin_', 'sin_'],
      ['main', 'main', 'main_'],
    ] as const;
    for (const [name, wgsl, glsl] of cases) {
      const m = calls(name);
      for (const p of plugins) {
        const [w, g] = texts(m, p);
        expect(w).toContain(`${wgsl}(1.`);
        expect(g).toContain(`${glsl}(1.`);
      }
      expect(reflect(m).requires).toMatchObject([{ name, wgsl, glsl }]);
    }
  });

  it('prefers an explicit spelling', () => {
    const v = externVar('sin', f32T, {
      spelling: { wgsl: 'u.gain', glsl: 'uGain' },
    });
    const m = fragmentOf('fs', () => vec4(v.node, 0, 0, 1), [v.decl]);
    const [w, g] = texts(m);
    expect(w).toContain('u.gain');
    expect(g).toContain('uGain');
  });

  it('leaves a name that is an expression of the host as it is written', () => {
    const v = externVar('terrain.delta', f32T);
    const m = fragmentOf('fs', () => vec4(v.node, 0, 0, 1), [v.decl]);
    for (const text of texts(m)) expect(text).toContain('terrain.delta');
    expect(reflect(m).requires).toMatchObject([{ wgsl: 'terrain.delta', glsl: 'terrain.delta' }]);
  });

  it('keeps a builtin id the target does not predeclare and calls the host (G4)', () => {
    for (const name of ['saturate', 'atan2']) {
      const m = calls(name);
      for (const p of plugins) expect(texts(m, p)[1]).toContain(`${name}(1.`);
      expect(emitGlslFragment(m, 'fragment', { entryPoints: true }).requires).toEqual([name]);
      expect(reflect(m).requires).toMatchObject([{ glsl: name, wgsl: `${name}_` }]);
    }
  });

  it('reaches no builtin on the CPU tier', () => {
    const m = calls('sin');
    expect(() => compileModule(m).fns.fs!()).toThrow(
      'it uses "sin", which the host supplies. Pass an implementation:',
    );
    expect(() => compileModuleJs(m).fns.fs!()).toThrow();
    const v = externVar('u_gain', f32T);
    const reads = fragmentOf('fs', () => vec4(v.node, 0, 0, 1), [v.decl]);
    expect(() => compileModule(reads).fns.fs!()).toThrow(
      'it uses "u_gain", which the host supplies',
    );
  });

  it('leaves a handle whose declaration is not listed as it was', () => {
    for (const name of ['sin', 'hostF']) {
      const host = externFn(name, { x: f32T }, f32T);
      const plain = fragmentOf('fs', () => vec4(callFn(name, f32T, 1), 0, 0, 1), []);
      const marked = fragmentOf('fs', () => vec4(host(1), 0, 0, 1), []);
      expect(texts(marked)).toEqual(texts(plain));
      expect(reflect(marked).requires).toEqual([]);
    }
    const host = externFn('hostF', { x: f32T }, f32T);
    const m = fragmentOf('fs', () => vec4(host(1), 0, 0, 1), []);
    expect(emitFragment(m, { entryPoints: true }).requires).toEqual(['hostF']);
  });
});

describe('another name of the module that meets a host spelling', () => {
  const clean = (text: string, name: string, declaration: RegExp): void => {
    expect(text).toContain(name);
    expect(text).not.toMatch(declaration);
  };

  it('a local gives way', () => {
    const host = externFn('hostF', { x: f32T }, f32T);
    const gain = externVar('u_gain', f32T);
    const m = fragmentOf(
      'fs',
      () => {
        const hostF = Let('hostF', host(1));
        const u_gain = Let('u_gain', gain.node.add(hostF));
        return vec4(u_gain, hostF, 0, 1);
      },
      [host.decl, gain.decl],
    );
    for (const text of texts(m)) {
      clean(text, 'hostF(1.', /(float|let) hostF\b(?!_)/);
      clean(text, '(u_gain + ', /(float|let) u_gain\b(?!_)/);
    }
  });

  it('a temporary gives way', () => {
    const host = externFn('_cse0', { x: f32T }, f32T);
    const v = externVar('u_x', f32T);
    const m = fragmentOf(
      'fs',
      () => {
        const a = v.node.mul(v.node).add(1);
        return vec4(a.mul(a), host(a), 0, 1);
      },
      [host.decl, v.decl],
    );
    for (const text of texts(m)) {
      expect(text).toContain('_cse0(');
      expect(text).not.toMatch(/(let|float) _cse0 =/);
    }
  });

  it('a helper, a constant and a struct field of the module give way', () => {
    const helper = fn('ref_', { x: f32T }, f32T, ({ x }) => x.mul(2));
    const k = constDecl('smooth_', f32T, { wgsl: 3, cpu: 3 });
    const host = externFn('ref', { x: f32T }, f32T);
    const other = externFn('smooth', { x: f32T }, f32T);
    const fs = fn('fs', {}, vec4fT, () => vec4(host(helper({ x: 1 })), other(k.node), 0, 1), {
      stage: 'fragment',
      retAttr: '@location(0)',
    });
    const m = module({
      consts: [k.decl],
      funcs: [helper, fs],
      externs: [host.decl, other.decl],
    });
    const [w, g] = texts(m);
    const unoptimized = emitModuleAt(m, wgslBackend, 'O0');
    expect(unoptimized).toContain('fn ref_1(');
    expect(unoptimized).toContain('ref_(ref_1(');
    expect(w).toContain('ref_(2.0)');
    expect(g).toContain('smooth_(smooth_1');
    for (const p of plugins) expect(texts(m, p)[0]).toContain('ref_(');
  });

  it('a mangled name is never a host name', () => {
    const names = ['a', 'b', 'c'];
    const hosts = names.map((n) => externFn(n, { x: f32T }, f32T));
    const helper = fn('helper', { x: f32T }, f32T, ({ x }) => {
      const y = Let('y', x.mul(x));
      return y.add(y);
    });
    const m = module({
      funcs: [
        helper,
        fn(
          'fs',
          {},
          vec4fT,
          () => {
            const q = Let('q', hosts[0]!(helper({ x: 1 })));
            return vec4(q, hosts[1]!(q), hosts[2]!(q), 1);
          },
          { stage: 'fragment', retAttr: '@location(0)' },
        ),
      ],
      externs: hosts.map((h) => h.decl),
    });
    for (const p of [[mangle()], obfuscate()]) {
      for (const text of texts(m, p)) {
        for (const n of names) {
          expect(text).toMatch(new RegExp(`\\b${n}\\(`));
          expect(text).not.toMatch(new RegExp(`(fn|float|let) ${n}\\b`));
        }
      }
    }
  });

  it('an entry input named like a host global gives way', () => {
    const gain = externVar('a_p', f32T);
    const vs = fn('vs', { p: location(0, f32T) }, vec4fT, ({ p }) => vec4(p, gain.node, 0, 1), {
      stage: 'vertex',
      retAttr: { attr: '@builtin(position)', builtin: 'position' },
    });
    const g = emitGlslModule(module({ funcs: [vs], externs: [gain.decl] }), 'vertex');
    expect(g).not.toMatch(/in float a_p;/);
  });
});

describe('what a module with a host symbol is refused for', () => {
  it('two symbols with one spelling', () => {
    const a = externFn('ref', {}, f32T);
    const b = externFn('ref_', {}, f32T);
    const m = fragmentOf('fs', () => vec4(a(), b(), 0, 1), [a.decl, b.decl]);
    expect(() => emitModule(m)).toThrow(/"ref" and "ref_" are both spelled "ref_"/);
  });

  it('a declaration of the module under the same name', () => {
    const own = fn('hostF', { x: f32T }, f32T, ({ x }) => x);
    const host = externFn('hostF', { x: f32T }, f32T);
    const fs = fn('fs', {}, vec4fT, () => vec4(host(1), own({ x: 1 }), 0, 1), {
      stage: 'fragment',
      retAttr: '@location(0)',
    });
    const m = module({ funcs: [own, fs], externs: [host.decl] });
    const sentence = /"hostF" names a host symbol and also a function of the module/;
    expect(() => validate(m)).toThrow(sentence);
    expect(() => emitModule(m)).toThrow(sentence);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(sentence);
  });

  it('a name a target cannot spell', () => {
    expect(() => emitModule(calls('a$b'))).toThrow(/wgsl: the host symbol "a\$b"/);
    expect(() => emitModule(calls('__x'))).toThrow(/cannot spell/);
    expect(() => emitGlslModule(calls('gl_x'), 'fragment')).toThrow(/glsl: the host symbol "gl_x"/);
    expect(emitModule(calls('gl_x'))).toContain('gl_x(');
    expect(() => emitGlslModule(calls('_idiv'), 'fragment')).toThrow(/not supported yet/);
  });

  it('a helper library the module pulls in', () => {
    const host = externFn('df64_add', {}, f32T);
    const v = externVar('u_x', f32T);
    const fs = fn(
      'fs',
      {},
      vec4fT,
      () => vec4(callFn('f32', f32T, callFn('f64', { kind: 'f64' }, v.node).add(1)), host(), 0, 1),
      { stage: 'fragment', retAttr: '@location(0)' },
    );
    const m = module({ funcs: [fs], externs: [host.decl, v.decl] });
    expect(() => emitModule(m)).toThrow(/df64_add.*not supported yet/);
  });
});

describe('the example of change 0209, D1', () => {
  const source = `"use typeshade";
interface VsOut { pos: builtin<"position">; }
declare const u_gain: uniform<f32>;
function hostProject(p: vec2, height: f32): vec4 { return vec4(p, height, 1.); }
@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}`;

  it('emits the call where it is written', () => {
    const m = compile(source).module;
    const host = m.funcs.find((f) => f.name === 'hostProject')!;
    const mark = (e: Expr): Expr => {
      if (e.op === 'varref' && e.name === 'u_gain') return { ...e, op: 'externref' };
      if (e.op !== 'call' || e.fn !== 'hostProject') return e;
      const { declRef: _declRef, ...rest } = e;
      return { ...rest, host: true };
    };
    const hosted: ModuleDecl = {
      ...m,
      externs: [
        {
          kind: 'function',
          name: host.name,
          params: host.params,
          ret: host.ret,
        },
        { name: 'u_gain', type: m.bindings[0]!.type },
      ],
      bindings: [],
      funcs: m.funcs
        .filter((f) => f !== host)
        .map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, mark)) })),
    };
    expect(emitModule(hosted)).toContain('return VsOut(hostProject((p * u_gain), 0.0));');
    expect(emitGlslFragment(hosted, 'vertex', { entryPoints: true }).source).toContain(
      'gl_Position = hostProject((p * u_gain), 0.0);',
    );
  });
});

describe('a local or a parameter that takes the spelling of a host symbol on GLSL', () => {
  const ref = (name: string): Expr => ({ op: 'varref', type: f32T, name });
  const q: Expr = { op: 'param', type: f32T, name: 'q' };
  const add = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: f32T, bop: '+', a, b });
  const emitted = (externs: ModuleDecl['externs'], read: Expr, local: string): string =>
    emitGlslFragment(
      {
        consts: [],
        structs: [],
        bindings: [],
        ...(externs === undefined ? {} : { externs }),
        funcs: [
          {
            name: 'fs',
            params: [{ name: 'q', type: f32T, location: 0, attr: '@location(0)' }],
            ret: f32T,
            stage: 'fragment',
            attrs: ['@fragment'],
            retAttr: '@location(0)',
            body: [
              { s: 'var', name: local, type: f32T, init: add(q, q) },
              { s: 'assign', target: ref(local), expr: add(ref(local), q) },
              { s: 'return', expr: add(ref(local), read) },
            ],
          },
        ],
      },
      'fragment',
      { entryPoints: true },
    ).source;

  it.each([
    ['half', 'half', 'half_'],
    ['sin', 'sin', 'sin_'],
    ['main', 'main', 'main_'],
    ['out', 'out_', 'out_'],
  ])('%s with a host %s', (local, host, spelled) => {
    const params = [{ name: 'x', type: f32T }];
    const call: Expr = { op: 'call', type: f32T, fn: host, args: [q], host: true };
    const read: Expr = { op: 'externref', type: f32T, name: host };
    for (const [externs, use, printed] of [
      [[{ kind: 'function' as const, name: host, params, ret: f32T }], call, `${spelled}(q)`],
      [[{ name: host, type: f32T }], read, spelled],
    ] as const) {
      const text = emitted(externs, use, local);
      const name = /float (\w+) = \(q \+ q\);/.exec(text)![1];
      expect(name).not.toBe(spelled);
      expect(text).toContain(`(${name} + ${printed})`);
    }
  });
});

describe('what reads a module with host symbols', () => {
  const host = externFn('hostF', {}, f32T);
  const gain = externVar('u_gain', f32T);
  const read = fragmentOf('fs', () => vec4(host(), gain.node, 0, 1), [host.decl, gain.decl]);

  it('refuses each CPU tier with one sentence that names the symbol', () => {
    const only = fragmentOf('fs', () => vec4(host(), 0, 0, 1), [host.decl]);
    const sentence =
      'Cannot evaluate "fs": it uses "hostF", which the host supplies. Pass an implementation: ' +
      'compileModule(module, { externs: { hostF: () => … } }).';
    expect(() => compileModule(only).fns.fs!()).toThrow(sentence);
    expect(() => compileModuleJs(only).fns.fs!()).toThrow(
      sentence.replace('compileModule(', 'compileModuleJs('),
    );
    expect(() => startDebugSession(only, 'fs', [])).toThrow(
      sentence.replace('compileModule(module', 'startDebugSession(module, entry, args'),
    );
  });

  it('names a host global the same way', () => {
    const only = fragmentOf('fs', () => vec4(gain.node, 0, 0, 1), [gain.decl]);
    const sentence =
      'Cannot evaluate "fs": it uses "u_gain", which the host supplies. Pass a value: ' +
      'compileModule(module, { externs: { u_gain: … } }).';
    expect(() => compileModule(only).fns.fs!()).toThrow(sentence);
    expect(() => compileModuleJs(only).fns.fs!()).toThrow(
      sentence.replace('compileModule(', 'compileModuleJs('),
    );
  });

  it('semanticDiff names the authored symbols', () => {
    const other = externFn('hostG', {}, f32T);
    const changed = fragmentOf('fs', () => vec4(other(), gain.node, 0, 1), [other.decl, gain.decl]);
    const lines = semanticDiff(read, changed).controlFlow.join('\n');
    expect(lines).toContain('hostF');
    expect(lines).toContain('hostG');
    expect(lines).not.toContain('#host');
  });

  it('keeps every declared symbol in requires when a body holds a raw statement', () => {
    const idle = externFn('hostIdle', {}, f32T);
    const n = fragmentOf('fs', () => vec4(0, 0, 0, 1), [host.decl, idle.decl, gain.decl]);
    const raw: ModuleDecl = {
      ...n,
      funcs: n.funcs.map((f) => ({
        ...f,
        body: [{ s: 'raw' as const, wgsl: '//', glsl: '//' }, ...f.body],
      })),
    };
    const all = ['hostF', 'hostIdle', 'u_gain'];
    expect(reflect(raw).requires.map((r) => r.name)).toEqual(all);
    expect(emitFragment(raw, { entryPoints: true }).requires).toEqual(all);
    expect(emitGlslFragment(raw, 'fragment', { entryPoints: true }).requires).toEqual(all);
  });

  it('grad differentiates a function that calls the builtin of a listed name', () => {
    const sin = externFn('sin', { x: f32T }, f32T);
    const f = fn('f', { x: f32T }, f32T, ({ x }) => sinOf(x));
    const n = module({ funcs: [f], externs: [sin.decl] });
    expect(() => grad(n, 'f', 'x')).not.toThrow();
  });
});
