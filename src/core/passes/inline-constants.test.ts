import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { aliasTypes, mangle, minify, obfuscate } from '../../emit-prod.js';
import { emitFragment, emitGlslFragment, emitGlslModule, emitModule } from '../../index.js';
import type { EmitPlugin } from '../emit.js';
import type { Stmt } from '../ir/index.js';
import { mapExpr, mapStmt } from './opt/ir-transform.js';

const moduleOf = (body: string) => {
  const r = compile(`"use typeshade";\n${body}`);
  expect(r.diagnostics).toEqual([]);
  return r.module;
};

const fragment = (body: string) => `@fragment
export function fs(q: location<0, vec2>): vec4 {
  ${body}
}
`;

const ISSUE = moduleOf(`const EDGE: f32 = 0.5;
const WIDTH: f32 = EDGE * 3.;
${fragment('return vec4(q.x * WIDTH, q.y + EDGE, 0., 1.);')}`);

const wgsl = (m: typeof ISSUE, plugins: EmitPlugin[] = [minify()]): string =>
  emitModule(m, { plugins, parens: 'minimal' });
const glsl = (m: typeof ISSUE, plugins: EmitPlugin[] = [minify()]): string =>
  emitGlslModule(m, 'fragment', { plugins, parens: 'minimal' });

describe('minify() writes a scalar constant at its uses where that is shorter', () => {
  const orders: [string, () => EmitPlugin[]][] = [
    ['minify alone', () => [minify()]],
    ['mangle then minify', () => [mangle(), minify()]],
    ['minify then mangle', () => [minify(), mangle()]],
    ['obfuscate', () => obfuscate()],
  ];
  for (const [order, plugins] of orders) {
    it(`drops both declarations of the issue's program (${order})`, () => {
      expect(wgsl(ISSUE, plugins())).toBe(
        '@fragment fn fs(@location(0)q:vec2<f32>)->@location(0)vec4<f32>{return vec4<f32>(q.x*1.5,q.y+.5,0.,1.);}\n',
      );
      expect(glsl(ISSUE, plugins())).toContain('_ret=vec4(q.x*1.5,q.y+.5,0.,1.);');
      expect(glsl(ISSUE, plugins())).not.toContain('const ');
    });
  }

  it('leaves the development output as it was', () => {
    expect(emitModule(ISSUE)).toContain('const WIDTH: f32 = 1.5;');
    expect(emitModule(ISSUE, { plugins: [mangle()] })).toContain('const a: f32 = 0.5;');
  });

  it('spells each type, and a negative value after an operator', () => {
    const m = moduleOf(`const NEG: f32 = -1.;
const U: u32 = 7;
const ON: bool = true;
${fragment('if (ON && q.x > 0.) { return vec4(q.x - NEG, f32(u32(q.y) + U), 0., 1.); }\n  return vec4(0.);')}`);
    expect(wgsl(m)).toContain('if((true&&(q.x>0.)))');
    expect(wgsl(m)).toContain('q.x- -1.,f32(u32(q.y)+7u)');
    expect(glsl(m)).toContain('q.x- -1.,float(_f2u(q.y)+7u)');
  });

  it('keeps a constant whose literal would be longer in total', () => {
    const m = moduleOf(`const K: f32 = 123456.75;
${fragment('return vec4(q.x * K, q.y * K, q.x + K, q.y + K);')}`);
    expect(wgsl(m)).toContain('const K:f32=123456.75;');
    expect(glsl(m)).toContain('const float K=123456.75;');
    expect(wgsl(m, [mangle(), minify()])).toContain('const a:f32=123456.75;');
  });

  it('is never longer than the output with the constants kept', () => {
    const compact: EmitPlugin = { name: 'compact', transformText: minify().transformText };
    for (let uses = 1; uses <= 8; uses++) {
      const sum = Array.from({ length: uses }, () => 'q.x * KK').join(' + ');
      for (const value of ['0.5', '12.25', '123456.75']) {
        const m = moduleOf(`const KK: f32 = ${value};\n${fragment(`return vec4(${sum});`)}`);
        for (const emit of [wgsl, glsl])
          expect(emit(m).length).toBeLessThanOrEqual(emit(m, [compact]).length);
      }
    }
  });

  it('keeps in WGSL a constant that gives an expression of constants its type', () => {
    const m = moduleOf(`const N: i32 = -1;
const A: f32 = 0.25;
const B: f32 = 0.125;
${fragment('return vec4(q.x, A * B, f32(u32(N)), 1.);')}`);
    expect(wgsl(m)).toContain('const N:i32=-1;');
    expect(wgsl(m)).toContain('const A:f32=.25;');
    expect(wgsl(m)).toContain('A*B');
    expect(glsl(m)).toContain('.25*.125');
    expect(glsl(m)).toContain('uint(-1)');
  });

  it('keeps the lhs of a shift, also where the amount is not constant', () => {
    const m = moduleOf(`const ONE: i32 = 1;
${fragment('return vec4(f32(ONE << u32(q.x)));')}`);
    expect(wgsl(m)).toContain('f32((ONE<<u32(q.x)))');
  });

  it('keeps in WGSL the lhs of a shift by a constant amount, and by assignment', () => {
    const m = moduleOf(`const A: i32 = 4;
const N: i32 = -4;
const S: u32 = 20;
${fragment(`let a = (A << S) * 4096 / 4096;
  let b = u32(N >> 1);
  let c = select(A, A, q.x > 0.) << S;
  let d = i32(q.x);
  d <<= S;
  return vec4(f32(a), f32(b), f32(c), f32(d));`)}`);
    const out = wgsl(m);
    expect(out).toContain('const A:i32=4;');
    expect(out).toContain('const N:i32=-4;');
    expect(out).toContain('(A<<20u)');
    expect(out).toContain('u32((N>>1u))');
    expect(out).toContain('d<<=20u');
  });

  it('counts what GLSL prints twice for a float %, so the output never grows', () => {
    const compact: EmitPlugin = { name: 'compact', transformText: minify().transformText };
    const programs = ['q.x % K', 'K % q.x', '(q.x % K) % q.y', '(K % q.x) % q.y'];
    for (const program of programs) {
      for (const value of ['0.5', '12.25', '1234.5', '-12.25']) {
        const m = moduleOf(`const K: f32 = ${value};
${fragment(`let x = ${program};\n  x %= K;\n  return vec4(x, ${program}, 0., 1.);`)}`);
        for (const emit of [wgsl, glsl])
          expect(emit(m).length).toBeLessThanOrEqual(emit(m, [compact]).length);
      }
    }
  });

  it('keeps the proof that a GLSL divisor is safe when it writes the constant', () => {
    const m = moduleOf(`const K: i32 = 3;
${fragment('return vec4(f32((i32(q.x) & 31) % K), 0., 0., 1.);')}`);
    expect(glsl(m)).toContain('%3)');
    expect(glsl(m)).not.toContain('_irem');
  });

  it('keeps a constant that text outside the module can read', () => {
    const library = moduleOf(`export const HALF: f32 = 0.5;
export function f(x: f32): f32 { return x * HALF; }
`);
    expect(wgsl(library)).toContain('const HALF:f32=.5;');
    const host = moduleOf(`declare function tint(x: f32): f32;
const HALF: f32 = 0.5;
${fragment('return vec4(tint(q.x) * HALF);')}`);
    expect(wgsl(host)).toContain('const HALF:f32=.5;');
    for (const emit of [emitFragment, emitGlslFragment]) {
      const out = emit(ISSUE, undefined, { plugins: [minify()], entryPoints: true });
      expect(out.declares.consts).toEqual(['EDGE', 'WIDTH']);
      expect(out.source).toContain('WIDTH');
    }
  });

  it('leaves a field or a local that carries the name of a constant', () => {
    const m = moduleOf(`class P { a: f32 }
declare const p: uniform<P>;
const a: f32 = 0.5;
function g(x: f32): f32 { let ab = x + 1.; return ab * ab; }
${fragment('return vec4(p.a + a, g(q.x), g(q.y), 1.);')}`);
    expect(wgsl(m)).toContain('p.a+.5');
    expect(wgsl(m)).toContain('_ab*_');
    expect(wgsl(m)).not.toContain('const a:');
  });
});

const source = (decls: string, body: string) => moduleOf(`${decls}\n${fragment(body)}`);

const kConsts = (value: string, body: string, type = 'f32') =>
  source(`const K: ${type} = ${value};`, body);

describe('the constants minify() must not write', () => {
  it('keeps one that another constant or a module variable reads', () => {
    const inConstant = source(
      'const EDGE: f32 = 0.5;\nconst V: vec2 = vec2(EDGE, 1.);',
      'return vec4(V.x + EDGE, q.x, 0., 1.);',
    );
    const inVariable = source(
      'const EDGE: f32 = 0.5;\nlet p: f32 = EDGE;',
      'return vec4(p + EDGE, q.x, 0., 1.);',
    );
    for (const m of [inConstant, inVariable])
      for (const emit of [wgsl, glsl]) expect(emit(m)).toMatch(/const (float )?EDGE/);
  });

  it('keeps one that an attribute names', () => {
    const m = moduleOf(`const N: u32 = 4;
declare const out: storage<array<u32>, "read_write">;
@compute([N])
export function main(): void {
  out[0] = N;
}
`);
    expect(wgsl(m)).toContain('const N:u32=4u;');
    expect(wgsl(m)).toContain('@workgroup_size(N)');
  });

  it('keeps one that is read by name, or that a placeholder may name', () => {
    const m = kConsts('0.5', 'return vec4(q.x + K, q.y + K, 0., 1.);');
    let first = true;
    const byName = {
      ...m,
      funcs: m.funcs.map((f) => ({
        ...f,
        body: f.body.map((s) =>
          mapStmt(s, (e) =>
            mapExpr(e, (x) => {
              if (x.op !== 'constref' || !first) return x;
              first = false;
              return { op: 'varref' as const, type: x.type, name: x.name };
            }),
          ),
        ),
      })),
    };
    expect(wgsl(byName)).toContain('const K:f32=.5;');
    const prefixed = (first: Stmt) => ({
      ...m,
      funcs: m.funcs.map((f) => ({ ...f, body: [first, ...f.body] })),
    });
    expect(wgsl(prefixed({ s: 'placeholder', tag: 'x' }))).toContain('const K:f32=.5;');
  });

  it('keeps the least i32, and one that nothing reads', () => {
    const least = kConsts('-2147483648', 'return vec4(f32(i32(q.x) + K));', 'i32');
    for (const emit of [wgsl, glsl]) expect(emit(least)).toContain('=-2147483648;');
    const unread = kConsts('0.5', 'return vec4(q, 0., 1.);');
    expect(wgsl(unread)).toContain('const K:f32=.5;');
  });

  it('keeps in WGSL the constants of a comparison or a select that only constants type', () => {
    const compared = source(
      'const A: i32 = 1;\nconst B: i32 = 2;',
      'if (A < B && q.x > 0.) {\n    return vec4(1.);\n  }\n  return vec4(0.);',
    );
    expect(wgsl(compared)).toContain('A<B');
    const selected = source(
      'const A: f32 = 1.5;\nconst B: f32 = 2.5;',
      'return vec4(select(A, B, q.x > 0.), 0., 0., 1.);',
    );
    expect(wgsl(selected)).toContain('select(A,B,');
  });

  it('writes one that goes to a function of the module, or under a minus', () => {
    const passed = source(
      'const K: f32 = 0.5;\nfunction g(x: f32): f32 {\n  for (let i = 0; i < 4; i++) {\n    if (x > 1.) {\n      return 2.;\n    }\n  }\n  return x;\n}',
      'return vec4(g(K), q.x, 0., 1.);',
    );
    expect(wgsl(passed)).not.toContain('const K');
    const negated = kConsts('0.5', 'return vec4(-K, q.x, 0., 1.);');
    expect(wgsl(negated)).not.toContain('const K');
  });
});

describe('minify() and ldexp, whose exponent does not type its value', () => {
  it('writes a constant value whose exponent runs, also in a vector', () => {
    const scalar = kConsts('1.5', 'return vec4(ldexp(K, i32(q.x)), 0., 0., 1.);');
    expect(wgsl(scalar)).toContain('ldexp(1.5,i32(q.x))');
    const vector = kConsts(
      '1.5',
      'const v = ldexp(vec2(K), vec2i(i32(q.x)));\n  return vec4(v, v);',
    );
    expect(wgsl(vector)).toContain('ldexp(vec2<f32>(1.5),vec2<i32>(i32(q.x)))');
  });

  it('keeps both constants where only constants type the call', () => {
    const m = source(
      'const K: f32 = 1.5;\nconst E: i32 = 3;',
      'return vec4(ldexp(K, E), q.x, 0., 1.);',
    );
    expect(wgsl(m)).toContain('ldexp(K,E)');
  });
});

describe('the length that minify() counts for a constant', () => {
  const thrice = 'return vec4(q.x * K, q.y * K, q.x + K, 1.);';

  it('counts an aliased type name', () => {
    const m = kConsts('12.3125', thrice);
    expect(wgsl(m)).not.toContain('const ');
    expect(wgsl(m, [aliasTypes(), minify()])).toContain('const K:');
  });

  it('counts the parentheses a negative value can take', () => {
    expect(wgsl(kConsts('-12.5', thrice))).toContain('const K:f32=-12.5;');
  });

  it('counts both operands of a WGSL mod, and one of a GLSL mod', () => {
    const m = kConsts('12.3125', 'return vec4(mod(q.x, K), mod(q.y, K), mod(q.x + q.y, K), 1.);');
    expect(wgsl(m)).toContain('const K:f32=12.3125;');
    expect(glsl(m)).not.toContain('const ');
  });

  it('counts each component of a GLSL vector select', () => {
    const m = kConsts(
      '12345678',
      'const v = select(vec3i(K), vec3i(i32(q.y)), q.x > 0.);\n  return vec4(f32(v.x), f32(v.y), f32(v.z), 1.);',
      'i32',
    );
    expect(glsl(m)).toContain('const int K=12345678;');
  });

  it('counts what a GLSL compound assignment prints again', () => {
    const remainder = kConsts(
      '12.3125',
      'let x = q.x;\n  x %= K;\n  x %= K;\n  x %= K;\n  return vec4(x, 0., 0., 1.);',
    );
    expect(glsl(remainder)).toContain('const float K=12.3125;');
    for (const op of ['%=', '/=']) {
      const target = op === '%=' ? 'f32' : 'i32';
      const assign = `a[((i32(q.x) + K) ^ K) & 1] ${op} ${target}(q.y);`;
      const m = kConsts(
        '1234567',
        `const a: array<${target}, 2> = [${target}(q.x), ${target}(q.y)];\n  ${assign}\n  return vec4(f32(a[0]));`,
        'i32',
      );
      expect(glsl(m)).toContain('const int K=1234567;');
    }
  });
});
