// Verifies: Rule 6.2, Rule 8.21, Rule 10.1, Rule 10.2, Rule 11.10, Rule 12.5, Rule 12.7 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { packModule } from './pack.js';
import { reflect } from '../../core/reflect.js';
import { capabilityMatrix, hostFeaturesFor } from '../../core/backend.js';
import { glslEs300Backend } from '../../core/backends/glsl.js';
import { COREDEF } from '../../core/builtins/coredef.js';
import { OVERLAID_COREDEF, claimOf } from '../../core/builtins/overlay.js';
import { wgslBackend } from '../../core/backends/wgsl.js';
import { WGSL_CAP_PROFILE } from '../../core/backends/wgsl/capability-profile.js';

const KEYS = 'declare const vis: storage<array<atomic<vec2u>>, "read_write">;\n';
const compute = (body: string, declarations = KEYS): string =>
  `"use typeshade";\n${declarations}@compute([64])\nexport function main(g: builtin<"global_invocation_id">): void {\n${body}\n}\n`;
const MAX = compute('  atomicStoreMax(vis[g.x % 64], vec2u(g.x, g.x * 7));');
const IN_STORAGE =
  'declare "kind" lives in storage memory only: declare it inside a storage binding';

describe('atomic<vec2u> in a storage binding (change 0194)', () => {
  it('is taken by both halves as an array element, a struct field and a bare binding', () => {
    bothTake(MAX);
    bothTake(
      compute(
        '  atomicStoreMax(k.best, vec2u(1, 2));\n  atomicStoreMin(one, vec2u(3, 4));\n  atomicAdd(k.n, 1);',
        'class Keys { best: atomic<vec2u>; n: atomic<u32>; }\n' +
          'declare const k: storage<Keys, "read_write">;\n' +
          'declare const one: storage<atomic<vec2u>, "read_write">;\n',
      ),
    );
  });

  it('is taken in a fragment entry and refused in a vertex entry', () => {
    const fragment = bothHalves(
      `"use typeshade";\n${KEYS}@fragment export function fs(): vec4 {\n  atomicStoreMin(vis[0], vec2u(1, 2));\n  return vec4(0.);\n}\n`,
    );
    expect(fragment.result.wgsl).toContain('atomicStoreMin(&vis[0], vec2<u32>(1u, 2u));');
    expect(fragment.compiler.filter((d) => !d.includes('TS8015'))).toEqual([]);
    expect(fragment.editor.filter((d) => !d.includes('TS8015'))).toEqual([]);
    bothRefuse(
      `"use typeshade";\n${KEYS}@vertex export function vs(): builtin<"position"> {\n  atomicStoreMax(vis[0], vec2u(1, 2));\n  return vec4(0.);\n}\n`,
      'TS8099',
      '"atomicStoreMax" is only valid in a fragment or compute shader; "vs" is a vertex entry. WGSL allows an atomic built-in in a fragment or compute stage only.',
    );
  });

  it('shows both parameter types on hover', () => {
    const halves = bothTake(MAX);
    expect(halves.hover('atomicStoreMax')).toContain(
      'function atomicStoreMax(location: atomic<vec2u>, value: vec2u): void',
    );
    expect(
      bothTake(MAX.replace('atomicStoreMax', 'atomicStoreMin')).hover('atomicStoreMin'),
    ).toContain('function atomicStoreMin(location: atomic<vec2u>, value: vec2u): void');
  });

  it('refuses every other atomic function with the existing atomic sentence', () => {
    const sentence = (fn: string): string =>
      `${fn} takes an atomic<u32> or atomic<i32> location, got atomic<vec2u>: an atomic<vec2u> takes atomicStoreMax and atomicStoreMin only.`;
    bothRefuse(compute('  atomicAdd(vis[0], vec2u(1, 2));'), 'TS8003', sentence('atomicAdd'));
    bothRefuse(compute('  const v = atomicLoad(vis[0]);'), 'TS8003', sentence('atomicLoad'));
    bothRefuse(compute('  atomicStore(vis[0], vec2u(1, 2));'), 'TS8003', sentence('atomicStore'));
    bothRefuse(compute('  atomicMax(vis[0], vec2u(1, 2));'), 'TS8003', sentence('atomicMax'));
  });

  it('refuses the two functions on an atomic<u32> and on a wrong operand', () => {
    bothRefuse(
      compute(
        '  atomicStoreMax(b[0], 1);',
        'declare const b: storage<array<atomic<u32>>, "read_write">;\n',
      ),
      'TS8003',
      'atomicStoreMax takes an atomic<vec2u> location (an element of a storage<array<atomic<vec2u>>>, a field of a storage struct, or a storage<atomic<vec2u>> binding), got atomic<u32>.',
    );
    bothRefuse(
      compute('  atomicStoreMax(vis[0], g.x);'),
      'TS8003',
      'atomicStoreMax value must be vec2u to match the atomic<vec2u>, got u32.',
    );
  });

  it('infers read_write from the call when the binding names no mode (Rule 6.2)', () => {
    const halves = bothTake(
      compute(
        '  atomicStoreMin(vis[0], vec2u(1, 2));',
        'declare const vis: storage<array<atomic<vec2u>>>;\n',
      ),
    );
    expect(halves.result.wgsl).toContain('var<storage, read_write> vis: array<atomic<vec2u>>;');
  });

  it('refuses a write to a read binding, as for an atomic<u32>', () => {
    bothRefuse(
      compute('  atomicStoreMax(vis[0], vec2u(1, 2));', KEYS.replace('"read_write"', '"read"')),
      'TS8005',
      'atomicStoreMax needs read_write access to "vis", which is declared read. Write "declare const vis: storage<array<atomic<vec2u>>, "read_write">" to write to it.',
    );
  });

  it('refuses it as a local, a parameter, a return type, in workgroup and in uniform memory', () => {
    const where = (what: string): string =>
      IN_STORAGE.replace('declare "kind"', 'atomic<vec2u>') +
      ' (declare const keys: storage<array<atomic<vec2u>>, "read_write">), not as ' +
      what +
      '.';
    bothRefuse(compute('  let q: atomic<vec2u>;'), 'TS8099', where('a local'));
    bothRefuse(
      `"use typeshade";\n${KEYS}function f(a: atomic<vec2u>): void {}\n@compute([64])\nexport function main(): void {}\n`,
      'TS8099',
      where('a parameter'),
    );
    bothRefuse(
      `"use typeshade";\n${KEYS}function f(): atomic<vec2u> { return vis[0]; }\n@compute([64])\nexport function main(): void {}\n`,
      'TS8099',
      where('a return type'),
    );
    const memory = (decl: string, shown: string): void => {
      bothRefuse(
        `"use typeshade";\n${decl}\n@compute([64])\nexport function main(): void {}\n`,
        'TS8099',
        `"t" cannot be ${shown}: an atomic<vec2u> lives in storage memory only (WGSL's atomic_vec2u_min_max admits it in a storage buffer, not in workgroup memory).`,
      );
    };
    memory('let t: workgroup<array<atomic<vec2u>, 4>>;', 'a workgroup<array<atomic<vec2u>, 4>>');
    memory('class Keys { best: atomic<vec2u>; }\nlet t: workgroup<Keys>;', 'a workgroup<Keys>');
    bothRefuse(
      `"use typeshade";\ndeclare const t: uniform<array<atomic<vec2u>, 4>>;\n@compute([64])\nexport function main(): void {}\n`,
      'TS8099',
      '"t" holds an atomic<vec2u>, which lives in storage memory only: write "declare const t: storage<array<atomic<vec2u>, 4>, "read_write">".',
    );
  });

  it('names the three element types in the refusal of another element', () => {
    bothRefuse(
      compute('', 'declare const b: storage<array<atomic<f32>>, "read_write">;\n'),
      'TS8002',
      'atomic<T> T must be u32, i32 or vec2u.',
    );
  });

  it('keeps the string directive refused (TS8050): the type turns the extension on', () => {
    bothRefuse(
      `"use typeshade"\n"enable atomic_vec2u_min_max"\n${KEYS}@compute([64])\nexport function main(): void {}\n`,
      'TS8050',
      'The WGSL extension "atomic_vec2u_min_max" is turned on by the type that needs it: write the type, not the directive.',
    );
  });
});

describe('the overlay rewrites the two u64 rows of core.def (change 0194)', () => {
  const named = (rows: readonly { readonly name: string }[]): string[] =>
    rows
      .filter((r) => r.name === 'atomicStoreMax' || r.name === 'atomicStoreMin')
      .map((r) => JSON.stringify(r));

  it('leaves the generated table as Tint wrote it', () => {
    for (const row of named(COREDEF.rows)) {
      expect(row).toContain('atomic<u64>');
      expect(row).not.toContain('capability');
    }
  });

  it('reads them over atomic<vec2<u32>> and vec2<u32>, with the capability, as SUPPORTED rows', () => {
    const rows = OVERLAID_COREDEF.rows.filter(
      (r) => r.name === 'atomicStoreMax' || r.name === 'atomicStoreMin',
    );
    expect(rows.map((r) => r.signature)).toEqual([
      'fn atomicStoreMax(ptr<storage, atomic<vec2<u32>>, read_write>, vec2<u32>)',
      'fn atomicStoreMin(ptr<storage, atomic<vec2<u32>>, read_write>, vec2<u32>)',
    ]);
    for (const row of rows) {
      expect(row.capability).toBe('atomicVec2uMinMax');
      expect(claimOf(row, OVERLAID_COREDEF.matchers)?.status).toBe('SUPPORTED');
    }
  });
});

describe('the emit and the capability of an atomic<vec2u> (Rule 10.1)', () => {
  it('begins with the enable directive and spells the array of atomic<vec2u>', () => {
    const wgsl = bothTake(MAX).result.wgsl!;
    expect(wgsl.startsWith('enable atomic_vec2u_min_max;\n')).toBe(true);
    expect(wgsl).toContain('array<atomic<vec2u>>');
    expect(wgsl).toContain('atomicStoreMax(&vis[(g.x % 64u)], vec2<u32>(g.x, (g.x * 7u)));');
  });

  it('writes neither the directive nor the type for a module without it', () => {
    const wgsl = bothTake(
      compute(
        '  atomicAdd(b[0], 1);',
        'declare const b: storage<array<atomic<u32>>, "read_write">;\n',
      ),
    ).result.wgsl!;
    expect(wgsl).not.toContain('atomic_vec2u_min_max');
    expect(wgsl).not.toContain('vec2u');
  });

  it('is derived and never declarable, with its directive and host feature in the profile', () => {
    expect(WGSL_CAP_PROFILE.atomicVec2uMinMax).toEqual({
      directive: 'atomic_vec2u_min_max',
      hostFeature: 'atomic-vec2u-min-max',
    });
    expect(hostFeaturesFor(wgslBackend, ['atomicVec2uMinMax'])).toEqual(['atomic-vec2u-min-max']);
    const row = capabilityMatrix([wgslBackend, glslEs300Backend]).find(
      (r) => r.capability === 'atomicVec2uMinMax',
    );
    expect(row?.declarable).toBe(false);
    expect(row?.support).toEqual({ wgsl: 'directive', 'glsl-es300': 'unsupported' });
  });

  it('is listed by reflect() as an optional feature, apart from requiredFeatures', () => {
    const r = reflect(compile(MAX).module);
    expect(r.optionalFeatures).toEqual(['atomicVec2uMinMax']);
    expect(r.requiredFeatures).toEqual(['compute', 'storageBuffer']);
    const plain = reflect(
      compile(
        compute(
          '  atomicAdd(b[0], 1);',
          'declare const b: storage<array<atomic<u32>>, "read_write">;\n',
        ),
      ).module,
    );
    expect(plain.optionalFeatures).toEqual([]);
  });

  it('is carried by the manifest as an optional feature, and only when the program has one', () => {
    const pack = packModule(compile(MAX).module);
    expect(pack.features).toEqual([]);
    expect(pack.optionalFeatures).toEqual(['atomic-vec2u-min-max']);
    const plain = packModule(
      compile(
        compute(
          '  atomicAdd(b[0], 1);',
          'declare const b: storage<array<atomic<u32>>, "read_write">;\n',
        ),
      ).module,
    );
    expect('optionalFeatures' in plain).toBe(false);
  });

  it('gives the host layout of an element as a vec2u: 8 bytes, x first (Rule 8.21)', () => {
    const pack = packModule(compile(MAX).module);
    expect(pack.bindings[0]!.layout).toEqual({
      kind: 'array',
      length: null,
      stride: 8,
      element: { kind: 'vector', size: 2, type: 'u32' },
    });
  });
});

describe('the WebGL2 pass program of an atomic<vec2u> (change 0194, milestone c)', () => {
  it('has a pass program whose request is of the element kind vec2u', () => {
    const pack = packModule(compile(MAX).module);
    const program = pack.gl?.computes?.['main'];
    expect(program).toBeDefined();
    expect(program).not.toHaveProperty('none');
    expect(
      Object.values((program as { requests: Record<number, { elem: string }> }).requests),
    ).toEqual([expect.objectContaining({ elem: 'vec2u', fn: 'atomicStoreMax' })]);
  });

  it('has a pass program for a request in a loop, as it has for any atomic in a loop', () => {
    const loop = compute(
      '  for (let i = 0; i < 3; i++) {\n    atomicStoreMin(vis[g.x % 4], vec2u(g.x, u32(i)));\n  }',
      'declare const vis: storage<array<atomic<vec2u>>, "read_write">;\n',
    );
    const pack = packModule(compile(loop).module);
    expect(pack.gl?.computes?.['main']).not.toHaveProperty('none');
  });

  it('is not supported yet in a fragment entry, and the sentence names the stage and #2338', () => {
    const fragment = `"use typeshade";\n${KEYS}@fragment export function fs(): vec4 {\n  atomicStoreMin(vis[0], vec2u(1, 2));\n  return vec4(0.);\n}\n`;
    const pack = packModule(compile(fragment).module);
    const none = (pack.gl?.draws?.['fs'] as { none: string }).none;
    expect(none).toBe(
      'an atomic<vec2u> store in the fragment entry "fs" is not supported yet on the WebGL2 tier: the fragment stage has no request log (issue #2338)',
    );
    expect(none).not.toContain('atomic-vec2u-min-max');
  });
});

describe('the compile() option for the fallback form (change 0194)', () => {
  it('gives the fallback form of a module with an atomic<vec2u>, which the editor takes as it takes the source', () => {
    bothTake(MAX);
    const r = compile(MAX, { atomicFallback: true });
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).not.toContain('enable');
    expect(r.wgsl).not.toContain('atomic<vec2');
  });

  it('leaves a module without the type as it was', () => {
    const plain = compute(
      '  atomicAdd(b[0], 1);',
      'declare const b: storage<array<atomic<u32>>, "read_write">;\n',
    );
    expect(compile(plain, { atomicFallback: true }).wgsl).toBe(compile(plain).wgsl);
  });
});
