// Verifies: Rule 8.22
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { typescriptModule } from '../../../testing/typescript-value.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { CpuTexture } from '../../cpu-texture.js';
import { compileModule } from '../../oracle.js';
import { proveKernels } from '../parallel-loop.js';

const TEXTURE = 'texture_storage_2d<"r32float", "read_write">';
const HEAD = `"use typeshade";
let m: i32 = 0;
let ga: array<f32, 4> = [0., 0., 0., 0.];
function rd(): i32 { return m; }
function deep(): i32 { return rd() + 1; }
function first(): f32 { return ga[0]; }
function load(t: ${TEXTURE}, p: vec2u): f32 { return textureLoad(t, p).x; }
function corner(k: f32, t: ${TEXTURE}): f32 { return k + textureLoad(t, vec2u(0, 0)).x; }
function width(t: ${TEXTURE}): f32 { return f32(textureDimensions(t).x); }
function putAt(t: ${TEXTURE}, i: u32, w: u32): f32 { const p = vec2u(i % w, i / w); textureStore(t, p, vec4(5.)); return textureLoad(t, p).x; }
function through(i: i32, t: ${TEXTURE}): f32 { return putAt(t, u32(i), 2); }
function moved(t: ${TEXTURE}, p: vec2u): f32 { let q = p; q = vec2u(0, 0); textureStore(t, q, vec4(5.)); return 1.; }
function put(t: ${TEXTURE}, v: f32): f32 { textureStore(t, vec2u(0, 0), vec4(v)); return v; }
`;

const kernel = (body: string): string =>
  `${HEAD}export function k(out: array<f32>, t: ${TEXTURE}, n: i32): i32 { ${body} }`;

function warningsOf(source: string): string[] {
  const { result, editor } = bothHalves(source);
  const messages = result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);
  expect(editor).toEqual(messages);
  return messages;
}

const runsOnTheCpu = (why: string): string =>
  `typeshade TS8070: This loop runs on the CPU because line 15 ${why}`;
const REMEDY = 'Read it after the loop, or read one the loop does not write.';
const reads = (callee: string, name: string): string =>
  runsOnTheCpu(
    `calls "${callee}", which reads "${name}", and the other iterations write it. ${REMEDY}`,
  );

describe('a kernel loop whose body calls a function', () => {
  it.each([
    ['reads the variable that the loop reduces', 'm += 1; out[i] = f32(rd());', reads('rd', 'm')],
    ['reads it through another function', 'm += 1; out[i] = f32(deep());', reads('deep', 'm')],
    ['reads it in the reduction', 'm += rd() + 1;', reads('rd', 'm')],
    [
      'reads an array that the loop writes',
      'ga[i] = f32(i + 1); out[i] = first();',
      reads('first', 'ga'),
    ],
  ])('stays in order where the function %s', (_, body, message) => {
    const source = kernel(`m = 0;\nfor (let i: i32 = 0; i < n; i++) { ${body} } return m;`);
    expect(warningsOf(source)).toEqual([message]);
    const want = [0, 0, 0, 0];
    const result = typescriptModule(source)['k']!(want as never, undefined as never, 4);
    for (const engine of [compileModule, compileModuleJs]) {
      const out = [0, 0, 0, 0];
      const texture = new CpuTexture(2, 1, 'r32float');
      const { result: compiled } = bothHalves(source);
      expect(engine(compiled.module!).fns['k']!(out, texture as never, 4), engine.name).toBe(
        result as never,
      );
      expect(out, engine.name).toEqual(want);
    }
  });

  const STORE = 'textureStore(t, vec2u(u32(i) % 2, u32(i) / 2), vec4(5.));';
  it.each([
    ['loads another texel', `${STORE} out[i] = corner(1., t);`, [reads('corner', 't')]],
    [
      'stores into one texel',
      'out[i] = put(t, 1.);',
      [
        runsOnTheCpu(
          'stores into "t" at a texel two iterations can share. Store at vec2u(i % W, i / W), with the same W at every store to the texture.',
        ),
      ],
    ],
    [
      'stores into a texel that its body changes',
      'out[i] = moved(t, vec2u(u32(i) % 2, u32(i) / 2));',
      [
        runsOnTheCpu(
          'calls "moved", which may store into "t" at a texel the call does not tell. In "moved", name the texture and the texel with const, or store in the loop.',
        ),
      ],
    ],
    ['stores into the texel of the iteration and loads it', 'out[i] = putAt(t, u32(i), 2);', []],
    ['hands the texture to such a function', 'out[i] = through(i, t);', []],
    [
      'loads the texel that the iteration stores',
      `${STORE} out[i] = load(t, vec2u(u32(i) % 2, u32(i) / 2));`,
      [],
    ],
    ['reads the size of the texture', `${STORE} out[i] = width(t);`, []],
    ['reads a variable that no iteration writes', 'out[i] = f32(rd());', []],
  ])('answers for a function that %s', (_, body, messages) => {
    const source = kernel(`\nfor (let i: i32 = 0; i < n; i++) { ${body} } return 0;`);
    expect(warningsOf(source)).toEqual(messages);
  });

  it('asks a later loop too, whose function reads what an earlier loop reduces', () => {
    const loop = (body: string): string => `\nfor (let i: i32 = 0; i < n; i++) { ${body} }`;
    const source = kernel(`m = 0;${loop('m += 1;')}${loop('out[i] = f32(rd());')} return m;`);
    expect(warningsOf(source)).toEqual([
      'typeshade TS8070: This loop runs on the CPU because line 16 reads "m", which the loop on line 15 combines. Split the function: return "m" from one kernel function and pass it to the next.',
    ]);
  });

  it('tells an array of the kernel from a module variable of the same name', () => {
    const source = `${HEAD}export function k(m: array<i32>, n: i32): void { for (let i: i32 = 0; i < n; i++) { m[i] = rd() + i; } }`;
    expect(warningsOf(source)).toEqual([]);
  });

  it('says so where the function chooses the texture', () => {
    const source = `${HEAD}function either(a: ${TEXTURE}, b: ${TEXTURE}, i: u32): f32 { let q = a; if (i > 2) { q = b; } textureStore(q, vec2u(i % 2, i / 2), vec4(1.)); return 1.; }
export function k(out: array<f32>, t: ${TEXTURE}, u: ${TEXTURE}): void { for (let i: u32 = 0; i < 4; i++) { out[i] = either(t, u, i); } }`;
    expect(warningsOf(source)).toEqual([
      'typeshade TS8070: This loop runs on the CPU because line 15 calls "either", which may store into "t" at a texel the call does not tell. In "either", name the texture and the texel with const, or store in the loop.',
    ]);
  });

  it('reads each function once, however many calls lead to it', () => {
    const chain = Array.from(
      { length: 40 },
      (_, k) =>
        `function f${k + 1}(t: ${TEXTURE}, x: f32): f32 { return f${k}(t, x) + f${k}(t, x); }\n`,
    );
    const source = `${HEAD}function f0(t: ${TEXTURE}, x: f32): f32 { return textureLoad(t, vec2u(0, 0)).x + x; }\n${chain.join('')}`;
    const loop = `for (let i: i32 = 0; i < n; i++) { out[i] = f40(t, f32(i)); }`;
    const { module } = bothHalves(
      `${source}export function k(out: array<f32>, t: ${TEXTURE}, n: i32): void { ${loop} }`,
    ).result;
    expect(proveKernels(module!)[0]!.loops[0]!.ok).toBe(true);
  });
});

describe('a function that a kernel loop calls', () => {
  it('is read where its name begins with the name of a builtin', () => {
    const own =
      `function textureDimensionsSum(t: ${TEXTURE}): f32 { return textureLoad(t, vec2u(0, 0)).x; }\n` +
      `function plus(t: ${TEXTURE}): f32 { return textureDimensionsSum(t) + 1.; }\n`;
    const body = 'textureStore(t, vec2u(u32(i) % 2, u32(i) / 2), vec4(5.)); out[i] = plus(t);';
    const loop = `for (let i: i32 = 0; i < n; i++) { ${body} }`;
    const messages = warningsOf(
      `"use typeshade";\n${own}export function k(out: array<f32>, t: ${TEXTURE}, n: i32): void { ${loop} }`,
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]).toStartWith('typeshade TS8070: This loop runs on the CPU because line');
  });

  it('may load any number of texels of another texture before it stores its own', () => {
    const taps = Array.from(
      { length: 25 },
      (_, at) => `textureLoad(src, vec2u(i % w + ${at % 5}, i / w + ${Math.floor(at / 5)}), 0)`,
    ).join(' + ');
    const target = 'texture_storage_2d<"rgba8unorm", "write">';
    expect(
      warningsOf(`"use typeshade";
function blur(src: texture_2d<f32>, dst: ${target}, i: u32, w: u32): void {
  const sum = ${taps};
  textureStore(dst, vec2u(i % w, i / w), sum / 25.);
}
export function k(src: texture_2d<f32>, dst: ${target}, w: u32, h: u32): void {
  for (let i: u32 = 0; i < w * h; i++) { blur(src, dst, i, w); }
}`),
    ).toEqual([]);
  });
});
