import { expect } from 'bun:test';
import { compileModuleJs } from '../core/cpu-codegen.js';
import { CpuTexture } from '../core/cpu-texture.js';
import type { ModuleDecl } from '../core/ir/index.js';
import { compileModule } from '../core/oracle.js';
import { optimizeAt } from '../core/passes/opt/optimize.js';
import { emitModuleAt } from '../core/backends/wgsl.js';
import { bothTake } from './both-halves.js';
import { typescriptModule } from './typescript-value.js';

export const RW = 'texture_storage_2d<"r32float", "read_write">';

const NAMES = ['tex', 'tex2', 'tex3'] as const;
const TEXELS = [
  [3, 1.5],
  [7, -2],
  [9, 8],
] as const;
const LEVELS = ['O0', 'O1', 'O2'] as const;

const HELPERS = `function rd(q: ${RW}, i: u32): f32 { return textureLoad(q, vec2u(i, 0)).x; }
function wr(q: ${RW}, i: u32, v: f32): f32 { textureStore(q, vec2u(i, 0), vec4(v)); return v; }
interface S { t: ${RW}; k: f32; }
`;

const spelled = (body: string): string => body.replace(/\bRW\b/g, RW);

export const textureEntry = (main: string, before = ''): string => `"use typeshade";
${NAMES.map((name) => `declare const ${name}: ${RW};\n`).join('')}declare const out: storage<array<f32>>;
${HELPERS}${spelled(before)}
@compute([1]) export function main(): void { ${spelled(main)} }`;

export const textureKernel = (body: string, before = ''): string => `"use typeshade";
${HELPERS}${spelled(before)}
export function main(out: array<f32>, a: ${RW}, b: ${RW}, xs: array<f32>, n: u32): void { ${spelled(body)} }`;

interface State {
  readonly out: readonly number[];
  readonly texels: readonly (readonly number[])[];
}

const INPUT = [0.5, 3, -1];

function inJavaScript(source: string, isSame: boolean): State {
  const texels = TEXELS.map((row) => [...row]);
  const out = [0, 0];
  const shims = {
    ...Object.fromEntries(NAMES.map((name, i) => [name, texels[i]])),
    out,
    vec2u: (i: number) => i,
    array: (...xs: unknown[]) => xs,
    vec4: (v: number) => v,
    textureLoad: (t: number[], i: number) => ({ x: t[i] }),
    textureStore: (t: number[], i: number, v: number) => {
      t[i] = v;
    },
  };
  const [a, b] = [texels[0], texels[isSame ? 0 : 1]];
  typescriptModule(source.replace(/@compute\([^)]*\)/, ''), shims)['main']!(
    ...(source.includes('declare const') ? [] : [out, a, b, [...INPUT], 3]),
  );
  return { out, texels };
}

function onTheCpu(m: ModuleDecl, engine: typeof compileModule, isSame: boolean): State {
  const textures = TEXELS.map((row) => {
    const t = new CpuTexture(row.length, 1, 'r32float');
    row.forEach((v, i) => t.store([i, 0], [v, 0, 0, 1]));
    return t;
  });
  const out = [0, 0];
  const program = engine(m);
  const isEntry = m.bindings.length > 0;
  if (isEntry) {
    NAMES.forEach((name, i) => program.setBinding(name, textures[i] as never));
    program.setBinding('out', out);
  }
  const [a, b] = [textures[0], textures[isSame ? 0 : 1]];
  program.fns['main']!(...((isEntry ? [] : [out, a, b, [...INPUT], 3]) as never[]));
  return { out, texels: textures.map((t) => [0, 1].map((i) => t.load([i, 0])[0]!)) };
}

const HANDLE_VALUE =
  /\b(?:var|let) \w+(?:: texture_\w+<[^>]*>)?(?: = tex\d?)?;|-> texture_|array<texture_|^\s+\w+: texture_|ptr<function, texture_/m;

export function agreesWithJavaScript(source: string, { isSame = false } = {}): ModuleDecl {
  const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
  const want = inJavaScript(source, isSame);
  for (const level of LEVELS) {
    const m = optimizeAt(module, level);
    for (const engine of [compileModule, compileModuleJs as typeof compileModule])
      expect([level, engine.name, onTheCpu(m, engine, isSame)]).toEqual([level, engine.name, want]);
    if (module.bindings.length > 0)
      expect(emitModuleAt(module, level).replace(/^@group.*$/gm, '')).not.toMatch(HANDLE_VALUE);
  }
  return module;
}
