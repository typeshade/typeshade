// Verifies: Rule 8.22
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { typescriptModule } from '../../../testing/typescript-value.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { CpuTexture } from '../../cpu-texture.js';
import { compileModule } from '../../oracle.js';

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
          'calls "moved", which stores into "t" at a texel its arguments do not give. Give "moved" the texel, or store it in the loop.',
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
});
