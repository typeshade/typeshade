// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitGlslFragment, emitModule } from '../../index.js';
import { minify, minifyShaderText, obfuscate } from '../../emit-prod.js';
import { COREDEF } from '../builtins/coredef.js';
import { bothTake } from '../../testing/both-halves.js';
import type { EmitPlugin } from '../emit.js';

const F32 = '1.5707000494003296';
const TENTH = '0.10000000149011612';

const text = (src: string): string => minifyShaderText(src, { numbers: 'f32' }).trim();

describe('a literal of an operation that WGSL computes as an abstract float keeps its value', () => {
  const kept = [
    `var<private>w:f32=tan(${F32});`,
    `var<private>w:f32=sin(tan(${F32}));`,
    `var<private>w:f32=atan2(.1,${TENTH});`,
    `var<private>w:f32=clamp(${TENTH},.1,.7);`,
    `var<private>w:f32=${TENTH}*3.;`,
    `var<private>w:f32=(${TENTH}+0.)+(${TENTH}-(${TENTH}));`,
    `var<private>w:f32=-(${F32})*.5;`,
    `var<private>w:f32=select(1.,2.,${TENTH}==.1);`,
    `var<private>w:f32=f32(i32(${F32}));`,
    `var<private>w:u32=u32(${F32});`,
    `var<private>w:f32=length(vec2(${TENTH},.1));`,
    `const K:f32=${TENTH}*3.;`,
    `const K=${TENTH};`,
    `const K:f32=2.;var<private>w:f32=ldexp(${TENTH},i32(K));`,
    `const K:i32=2;var<private>w:f32=ldexp(${TENTH},K);`,
    `override o:f32=${TENTH}*3.;`,
    `alias I=i32;var<private>w:i32=I(${F32});`,
    `fn f(){let y=tan(${F32});}`,
    `var<private>w:f32=max(1.5f,${TENTH}*3.);`,
    `fn f()->f32{return -${TENTH}+.7;}`,
    `fn f(x:f32)->f32{return x+${TENTH}*3.;}`,
    `var<private>w:f32=select(${TENTH},.1,true);`,
    `var<private>w:f32=vec2(1.,2.).x*${TENTH};`,
    `const K:f32=1.;var<private>w:f32=select(${F32},1.,K>2.);`,
    `fn f()->f32{return(${F32})*3.;}`,
    `var<private>w:f32=0x1f*${TENTH};`,
    `var<private>w:array<vec2<f32>,2> =array<vec2<f32>,2>(vec2(${TENTH},1.)*3.,vec2(1.));`,
    `const N=4;var<private>a:array<f32,(N>>1)>;var<private>w:f32=tan(${F32});`,
    `var<private>a:array<f32,i32(ceil(${TENTH}*10.))>;`,
    `const_assert(${TENTH})>.1;`,
    `fn f(){let ptr=1.;let b=ptr<1.;out[0]=tan(${F32});}`,
    `fn f(){for(var atomic=0;atomic<3;atomic++){out[0]=tan(${F32});}}`,
    `fn f(){for(const K=${F32};out[3]<1.;){}}`,
    `const K=false;fn q(K:bool){}var<private>w:f32=tan(select(${F32},1.,K));`,
    `fn a(){let K=1.;}const K:f32=1.;var<private>w:f32=K*${TENTH};`,
    `struct S{b:bool}const J:S=S(false);var<private>w:f32=tan(select(${F32},1.,J.b));`,
    `const K:vec2<bool>=vec2<bool>(false);fn z(x:f32){}var<private>w:f32=tan(select(${F32},1.,K.x));`,
    `var<private>w:f32=tan(select(${F32},1.,any(vec2(false,false))));`,
    `var<private>w:f32=tan(array(${F32},1.)[countTrailingZeros(1u)]);`,
    `var<private>w:f32=tan(host(.1,1.)+${F32});`,
    `var<private>w:f32=tan(K+${F32});`,
    `fn f(x:f32)->f32{return tan(select(${F32},1.,1.>2.&&x>.1));}`,
    `var<private>w:f32=tan(-(0.--${F32}));`,
    `var<private>w:f32=sin(1.)--${F32};`,
    `alias textureIndex=i32;var<private>w:f32=tan(select(${F32},1.,textureIndex(3)==2));`,
    `struct bufferS{b:bool}var<private>w:f32=tan(select(${F32},1.,bufferS(false).b));`,
    `alias quadB=vec2<bool>;var<private>w:f32=tan(select(${F32},1.,quadB(false,true).x));`,
    `fn f(){let ptr=in0;let b=ptr<1.;out[0]=tan(max(select(1.,1.,1.>2.),${F32}));}`,
    `var<private>a:array<f32,select(1,2,(1<2))>;var<private>w:f32=tan(max(select(1.,1.,1.>2.),${F32}));`,
    `fn f(x:f32)->f32{return ${F32}*.1*x;}`,
    `fn f(x:f32)->f32{return tan(select(${F32},1.,!(true||x>.1)));}`,
    `var<private>w:f32=tan(ldexp(${F32},frexp(1.5f).exp)*.5);`,
  ];
  for (const src of kept)
    it(src, () => {
      expect(text(src)).toBe(minifyShaderText(src).trim());
    });
});

describe('a literal that WGSL reads as an f32 once is still shortened', () => {
  const shortened: [string, string][] = [
    [`let y=${TENTH};`, 'let y=.1;'],
    [`const K:f32=${TENTH};`, 'const K:f32=.1;'],
    [`let y=-(${TENTH});`, 'let y=-(.1);'],
    [`fn f(x:f32)->f32{return x*${TENTH};}`, 'fn f(x:f32)->f32{return x*.1;}'],
    [`fn f(x:f32)->f32{return ${TENTH}+sin(x);}`, 'fn f(x:f32)->f32{return.1+sin(x);}'],
    [`fn f(x:f32)->f32{return max(x,${TENTH});}`, 'fn f(x:f32)->f32{return max(x,.1);}'],
    [`const K:f32=1.;var<private>w:f32=K*${TENTH};`, 'const K:f32=1.;var<private>w:f32=K*.1;'],
    [
      `var<private>w:vec2<f32> =vec2<f32>(${TENTH},1.);`,
      'var<private>w:vec2<f32> =vec2<f32>(.1,1.);',
    ],
    [`alias A=vec2<f32>;var<private>w:A=A(${TENTH});`, 'alias A=vec2<f32>;var<private>w:A=A(.1);'],
    [`let a=array<f32,2>(${TENTH},1.);`, 'let a=array<f32,2>(.1,1.);'],
    [`fn h(a:f32){}fn f(){h(${TENTH});}`, 'fn h(a:f32){}fn f(){h(.1);}'],
    [
      `fn tan(a:f32)->f32{return a;}var<private>w:f32=0.;fn f(){w=tan(${F32})*${TENTH};}`,
      'fn tan(a:f32)->f32{return a;}var<private>w:f32=0.;fn f(){w=tan(1.5707)*.1;}',
    ],
    [
      `fn i32(a:f32)->f32{return a;}fn f(){let y=i32(${TENTH});}`,
      'fn i32(a:f32)->f32{return a;}fn f(){let y=i32(.1);}',
    ],
    [`let y=f32(${TENTH});`, 'let y=f32(.1);'],
    [`let y=host(${TENTH},1.);`, 'let y=host(.1,1.);'],
    [`let y=max(1.5f,${TENTH});`, 'let y=max(1.5f,.1);'],
    [`let y=bitcast<u32>(${TENTH});`, 'let y=bitcast<u32>(.1);'],
    [`let y=host(${TENTH},1.)*2.;`, 'let y=host(.1,1.)*2.;'],
    [
      `@group(0)@binding(0)var<storage,read_write> o:f32;fn f(){o=o*${TENTH};}`,
      '@group(0)@binding(0)var<storage,read_write>o:f32;fn f(){o=o*.1;}',
    ],
    [
      `struct S{void:f32}fn f(s:S)->f32{return s.void*${TENTH};}`,
      'struct S{void:f32}fn f(s:S)->f32{return s.void*.1;}',
    ],
    [`override o:f32;var<private>w:f32=o*${TENTH};`, 'override o:f32;var<private>w:f32=o*.1;'],
    [`void main(){float y=tan(${F32});}`, 'void main(){float y=tan(1.5707);}'],
    [`float f(float x){return tan(${F32})+x;}`, 'float f(float x){return tan(1.5707)+x;}'],
  ];
  for (const [src, out] of shortened)
    it(src, () => {
      expect(text(src)).toBe(out);
    });
});

describe('every operation of core.def that takes an abstract float keeps its literal', () => {
  const NOT_WGSL = new Set(['print', 'bitcast']);
  const matchers: Readonly<Record<string, readonly string[] | undefined>> = COREDEF.matchers;
  const calls = new Map<string, string>();
  for (const row of COREDEF.rows) {
    if (row.kind !== 'fn' || row.stages.length > 0 || NOT_WGSL.has(row.name)) continue;
    const args = row.params.map(({ type }) => {
      const variable = /^(?:(?:vec\d?|mat[\dx]*)<(?:\w+, )*)?(\w+)>?$/.exec(type)?.[1] ?? '';
      const constraint = row.implicit[variable];
      if (constraint === undefined) return '1';
      return (matchers[constraint] ?? [constraint]).includes('f32') ? TENTH : '1';
    });
    if (args.includes(TENTH)) calls.set(row.name, args.join(','));
  }
  for (const row of COREDEF.rows)
    if (row.kind === 'ctor' && /^(vec\d|mat\dx\d)$/.test(row.name)) calls.set(row.name, TENTH);
  calls.set('array', TENTH);
  for (const conversion of ['i32', 'u32', 'bool']) calls.set(conversion, TENTH);

  it('finds the operations in the table', () => {
    for (const name of ['tan', 'select', 'ldexp', 'transpose', 'vec3', 'mat4x4'])
      expect(calls.has(name)).toBe(true);
  });
  for (const [name, args] of calls)
    it(name, () => {
      const src = `var<private>w:f32=${name}(${args});`;
      expect(text(src)).toBe(minifyShaderText(src).trim());
    });
});

describe('every const-evaluable built-in of core.def leaves the other operand constant', () => {
  const RUN_TIME =
    /^(texture|atomic|dpd|fwidth|subgroup|quad|workgroup|storageBarrier|arrayLength|buffer|inputAttachmentLoad|getResource|hasResource|print)/;
  const names = [...new Set(COREDEF.rows.filter((r) => r.kind === 'fn').map((r) => r.name))];
  for (const name of names.filter((n) => !RUN_TIME.test(n)))
    it(name, () => {
      const src = `var<private>w:f32=tan(select(${F32},1.,bool(${name}(1u))));`;
      expect(text(src)).toBe(minifyShaderText(src).trim());
    });
});

describe('the text pass stays safe on unusual shaders', () => {
  it('keeps every digit past the depth it can follow', () => {
    const src = `var<private>w:f32=${'('.repeat(10000)}${TENTH}${')'.repeat(10000)};`;
    expect(text(src)).toBe(minifyShaderText(src).trim());
  });

  it('writes no decimal above the largest f32', () => {
    expect(text('fn f(x:f32)->f32{return x+3.4028234663852886e38;}')).toBe(
      'fn f(x:f32)->f32{return x+34028234663852886e22;}',
    );
  });
});

describe('obfuscate() and minify() of a compiled program', () => {
  const emit = (body: string, plugins: EmitPlugin[]): string => {
    const source = `"use typeshade";\n${body}`;
    return emitModule(bothTake(source).result.module!, { plugins });
  };
  const fragment = `@fragment export function fs(q: location<0, f32>): location<0, vec4> {
    const t: f32 = 1.57 + 0.0007;
    return vec4(tan(t) + q * 0.1, 0., 0., 1.);
  }`;

  for (const [name, plugins] of [
    ['obfuscate', obfuscate()],
    ['minify f32', [minify({ numbers: 'f32' })]],
  ] as const)
    it(`${name} keeps the argument of tan and shortens the factor of q`, () => {
      const out = emit(fragment, [...plugins]);
      expect(out).toContain(`tan(${F32})`);
      expect(out).toContain('*.1');
    });

  it('shortens the literals of a GLSL fragment, which has no #version line', () => {
    const { module } = bothTake(
      `"use typeshade";\nexport function f(x: f32): f32 { return x * 0.1 + tan(1.5707000494003296); }`,
    ).result;
    const out = emitGlslFragment(module!, undefined, { plugins: obfuscate() }).source;
    expect(out).not.toContain(TENTH);
    expect(out).toContain('.1');
    expect(out).not.toContain(F32);
  });

  it('keeps the argument of tan beside a field named void', () => {
    const out = emit(
      `interface U { void: f32; }
      declare const u: uniform<U>;
      @fragment export function fs(): location<0, vec4> {
        const t: f32 = 1.57 + 0.0007;
        return vec4(tan(t) + u.void);
      }`,
      obfuscate(),
    );
    expect(out).toContain(`tan(${F32})`);
  });

  it('shortens a module variable that the compiler has computed, which is read once', () => {
    const out = emit(
      `let w: f32 = tan(1.5707000494003296);
      @fragment export function fs(): location<0, vec4> { return vec4(w); }`,
      obfuscate(),
    );
    expect(out).toContain('var<private>w:f32=10386.654;');
  });
});
