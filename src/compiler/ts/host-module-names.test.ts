// Verifies: Rule 11.7 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { compileModuleJs, generateModuleJs } from '../../core/cpu-codegen.js';
import { dispatchPhased } from '../../core/debug/phased.js';
import { glslOverrideNames, pinOverrides } from '../../core/gl-overrides.js';
import { compileModule } from '../../core/oracle.js';
import { constantsOf } from '../../core/overrides.js';
import { bothTake } from '../../testing/both-halves.js';
import { splitForms } from './host-face/cpu-split.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(import.meta.dirname, '../../runtime/host/runtime.ts');
const SCRATCH = resolve(import.meta.dirname, '../../../.bun-test');
mkdirSync(SCRATCH, { recursive: true });
const dir = mkdtempSync(join(SCRATCH, 'host-module-names-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NAMES = ['plain', 'constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'];

let modules = 0;
async function hostModule(source: string): Promise<Record<string, unknown>> {
  bothTake(source);
  const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  const file = join(dir, `m${modules++}.ts`);
  writeFileSync(file, face.code!);
  return (await import(file)) as Record<string, unknown>;
}

const entry = (declaration: string, body: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
${declaration}
@compute([1]) export function main(id: builtin<"workgroup_id">): void {
  ${body}
}
`;

type Dispatch = (
  bindings: { out: Float32Array },
  workgroups: readonly number[],
  options?: { constants: Record<string, number> },
) => Promise<void>;

async function threeWorkgroups(
  source: string,
  constants?: Record<string, number>,
): Promise<number[]> {
  const main = (await hostModule(source))['main'] as Dispatch;
  const out = new Float32Array(3);
  await (constants === undefined ? main({ out }, [3]) : main({ out }, [3], { constants }));
  return [...out];
}

const only = (name: string, value: number): Record<string, number> =>
  JSON.parse(`{${JSON.stringify(name)}:${value}}`) as Record<string, number>;

describe.each(NAMES)('a declaration named %s', (name) => {
  it('is a workgroup variable that each workgroup starts at zero', async () => {
    const members = Object.getOwnPropertyNames(Object.prototype);
    const vector = entry(
      `let ${name}: workgroup<vec2>;`,
      `${name}.x += 1.; out[id.x] = ${name}.x;`,
    );
    const scalar = entry(`let ${name}: workgroup<f32>;`, `${name} += 1.; out[id.x] = ${name};`);
    expect(await threeWorkgroups(vector)).toEqual([1, 1, 1]);
    expect(await threeWorkgroups(scalar)).toEqual([1, 1, 1]);
    expect(Object.getOwnPropertyNames(Object.prototype)).toEqual(members);
  });

  it('is a private variable that each invocation starts at its initializer', async () => {
    const source = entry(`let ${name}: f32 = 5.;`, `${name} += 1.; out[id.x] = ${name};`);
    expect(await threeWorkgroups(source)).toEqual([6, 6, 6]);
  });

  it('is a constant and a member of an enum that a host reads', async () => {
    const m = await hostModule(
      `"use typeshade";\nexport const ${name}: f32 = 3.;\nexport enum E { ${name}, Other }\n`,
    );
    expect(m[name]).toBe(3);
    expect(Object.isFrozen(Object.prototype)).toBe(false);
    const members = m['E'] as Record<string, unknown>;
    expect(members[name]).toBe(0);
    expect(members['0']).toBe(name);
    expect(Object.keys(members)).toEqual(['0', '1', name, 'Other']);
  });

  it.each([
    ['a workgroup variable', `let ${name}: workgroup<f32>;`, [1, 1, 1]],
    ['a private variable', `let ${name}: f32 = 5.;`, [6, 6, 6]],
  ])(
    'is %s of every engine that dispatches, with a barrier and without',
    (_, declaration, want) => {
      for (const barrier of ['', 'workgroupBarrier(); ']) {
        const module = bothTake(entry(declaration, `${name} += 1.; ${barrier}out[id.x] = ${name};`))
          .result.module!;
        const engines = [
          compileModule(module),
          compileModule(module, { precision: 'f32' }),
          compileModuleJs(module),
        ];
        for (const engine of engines) {
          const out = [0, 0, 0];
          engine.setBinding('out', out);
          engine.dispatch('main', 3);
          expect(out).toEqual(want);
        }
        const out = [0, 0, 0];
        dispatchPhased(module, 'main', 3, { out });
        expect(out).toEqual(want);
      }
      expect(Object.keys(Object.prototype)).toEqual([]);
    },
  );

  it('is a function whose body goes to the CPU-tier form of a build', () => {
    const { result } = bothTake(
      `"use typeshade";\nexport function ${name}(x: f32): f32 { return x * 2.; }\n`,
    );
    const form = splitForms(generateModuleJs(result.module!), new Set([name]), []);
    expect(form.host.fns).toEqual([]);
    expect(form.cpu.fns).toHaveLength(1);
  });

  it('is an override with its default, and with the value that a host gives', async () => {
    const source = entry(`const ${name}: override<f32> = 2.;`, `out[id.x] = ${name} + 1.;`);
    expect(await threeWorkgroups(source)).toEqual([3, 3, 3]);
    expect(await threeWorkgroups(source, only(name, 5))).toEqual([6, 6, 6]);
  });

  it('is a private variable that a helper reads in the oracle and in the generated code', () => {
    const { result } = bothTake(`"use typeshade";
let ${name}: f32 = 5.;
export function f(x: f32): f32 { return ${name} + x; }
`);
    expect(result.eval('f', [1])).toBe(6);
    expect(compileModuleJs(result.module!).fns['f']!(1)).toBe(6);
  });

  it('is an override that the oracle and the generated code read alike', () => {
    const source = `"use typeshade";
const ${name}: override<f32> = 2.;
export function f(x: f32): f32 { return ${name} + x; }
`;
    const { result } = bothTake(source);
    expect(result.eval('f', [1])).toBe(3);
    expect(compileModuleJs(result.module!).fns['f']!(1)).toBe(3);
    expect(compileModuleJs(result.module!, { overrides: only(name, 5) }).fns['f']!(1)).toBe(6);
  });

  it('is an override that a GLSL program pins under the name it declares', () => {
    const { result } = bothTake(`"use typeshade";
const ${name}: override<f32> = 2.;
@fragment export function fs(): vec4 { return vec4(${name}, 0., 0., 1.); }
`);
    const glsl = result.glsl!.fragment;
    expect(emitGlslModule(result.module!, 'fragment', { overrideValues: {} })).toBe(glsl);
    const declared = /#ifndef (\w+)\n#define \1 2\.0\n/.exec(glsl)![1]!;
    const manifest = {
      overrides: [{ name, emitted: name, emittedGlsl: declared, type: 'f32', default: 2 }],
    } as unknown as Parameters<typeof glslOverrideNames>[0];
    const { values } = constantsOf(manifest, only(name, 5))!;
    const pinned = pinOverrides(glsl, values, glslOverrideNames(manifest));
    expect(pinned.split('\n')[1]).toBe(`#define ${declared} 5.0`);
    if (declared === name)
      expect(pinOverrides(glsl, values).split('\n')[1]).toBe(`#define ${name} 5.0`);
  });
});
