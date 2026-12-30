import { expect } from 'bun:test';
import { compileModuleJs } from '../core/cpu-codegen.js';
import { CpuTexture } from '../core/cpu-texture.js';
import { stageOf, type ModuleDecl } from '../core/ir/index.js';
import { compileModule } from '../core/oracle.js';
import { optimizeAt } from '../core/passes/opt/optimize.js';
import { emitModuleAt } from '../core/backends/wgsl.js';
import { bothTake } from './both-halves.js';
import { localsReadOutOfScope } from './names-in-scope.js';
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

export const textureEntries = (entries: readonly string[], before = ''): string =>
  entries.reduceRight(
    (text, body, i) =>
      i === 0 ? text : `${text}\n@compute([1]) export function e${i}(): void { ${spelled(body)} }`,
    textureEntry(entries[0]!, before),
  );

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
  readonly logs: readonly unknown[];
}

const INPUT = [0.5, 3, -1];

interface Given {
  readonly isSame: boolean;
  readonly count: number;
}

function inJavaScript(source: string, name: string, { isSame, count }: Given): State {
  const texels = TEXELS.map((row) => [...row]);
  const out = [0, 0];
  const logs: unknown[] = [];
  const shims = {
    ...Object.fromEntries(NAMES.map((name, i) => [name, texels[i]])),
    out,
    vec2u: (i: number) => i,
    array: (...xs: unknown[]) => xs,
    vec4: (v: number) => v,
    console: { log: (v: unknown) => logs.push(v) },
    textureLoad: (t: number[], i: number) => ({ x: t[i] }),
    textureStore: (t: number[], i: number, v: number) => {
      t[i] = v;
    },
  };
  const [a, b] = [texels[0], texels[isSame ? 0 : 1]];
  typescriptModule(source.replace(/@compute\([^)]*\)/g, ''), shims)[name]!(
    ...(source.includes('declare const') ? [] : [out, a, b, [...INPUT], count]),
  );
  return { out, texels, logs };
}

function onTheCpu(
  m: ModuleDecl,
  name: string,
  engine: typeof compileModule,
  { isSame, count }: Given,
): State {
  const textures = TEXELS.map((row) => {
    const t = new CpuTexture(row.length, 1, 'r32float');
    row.forEach((v, i) => t.store([i, 0], [v, 0, 0, 1]));
    return t;
  });
  const out = [0, 0];
  const logs: unknown[] = [];
  const program = engine(m, { consoleSink: ({ args }) => logs.push(...args) });
  const isEntry = m.bindings.length > 0;
  if (isEntry) {
    NAMES.forEach((binding, i) => program.setBinding(binding, textures[i] as never));
    program.setBinding('out', out);
  }
  const [a, b] = [textures[0], textures[isSame ? 0 : 1]];
  program.fns[name]!(...((isEntry ? [] : [out, a, b, [...INPUT], count]) as never[]));
  return {
    out,
    texels: textures.map((t) => [0, 1].map((i) => t.load([i, 0])[0]!)),
    logs,
  };
}

const HANDLE_VALUE =
  /\b(?:var|let) \w+(?:: texture_\w+<[^>]*>)?(?: = tex\d?)?;|-> texture_|array<texture_|^\s+\w+: texture_|ptr<function, texture_/m;

export function agreesWithJavaScript(
  source: string,
  {
    isSame = false,
    count = 3,
    hosts = [],
  }: { isSame?: boolean; count?: number; hosts?: readonly string[] } = {},
): ModuleDecl {
  const given = { isSame, count };
  const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
  const entries = module.funcs.filter((f) => stageOf(f) !== undefined).map((f) => f.name);
  const names = [...(entries.length === 0 ? ['main'] : entries), ...hosts];
  const want = names.map((name) => inJavaScript(source, name, given));
  for (const level of LEVELS) {
    const m = optimizeAt(module, level);
    expect(m.funcs.flatMap(localsReadOutOfScope), `out of scope at ${level}`).toEqual([]);
    for (const engine of [compileModule, compileModuleJs as typeof compileModule])
      for (const [i, name] of names.entries())
        expect([level, engine.name, name, onTheCpu(m, name, engine, given)]).toEqual([
          level,
          engine.name,
          name,
          want[i],
        ]);
    if (module.bindings.length > 0)
      expect(emitModuleAt(module, level).replace(/^@group.*$/gm, '')).not.toMatch(HANDLE_VALUE);
  }
  return module;
}
