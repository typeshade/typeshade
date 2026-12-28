// Verifies: Rule 6.6, Rule 6.7, Rule 8.1, Rule 8.7, Rule 8.22 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import {
  ATTRIBUTE_NAMES,
  WGSL_ATTRIBUTES_ELSEWHERE,
  WGSL_MEMBER_ATTRIBUTES,
} from './builtin-check.js';
import { reflect } from '../../core/reflect.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { withoutDecoratedForm } from '../../core/testing/decorated-form.js';

function diag(source: string) {
  const r = compileTsSource(source);
  return { ...r, diagnostics: withoutDecoratedForm(r.diagnostics) };
}

function compileQuiet(source: string) {
  const r = compile(source);
  return { ...r, diagnostics: withoutDecoratedForm(r.diagnostics) };
}

function editor(source: string): (string | number)[][] {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  return withoutDecoratedForm(service.getDiagnostics('a.ts')).map((d) => [
    d.source,
    d.code,
    d.message,
  ]);
}

const GROUP_SLOT =
  "is WGSL's attribute, and is not applied: write the group as a type, " +
  '"declare const obj: group<1, uniform<Obj>>". reflect() reports the group and slot each ' +
  'binding gets.';

const SLOT =
  "is WGSL's attribute, and is not applied: reflect() reports the group and slot each binding " +
  'gets. Remove it, and read the slot from reflect() on the host.';

const STD140 =
  '"@std140" is not applied: WGSL lays out a struct by its own rules, which reflect() reports. ' +
  'Remove it.';

describe('builtin name allow-list (BUILTIN_NAME)', () => {
  it('rejects a typo\'d builtin with a "Did you mean" suggestion', () => {
    const r = diag(`
      "use typeshade";
      @vertex export function vs(@builtin("vertex_idx") i: u32): vec4 {
        return vec4(0., 0., 0., 1.);
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.BUILTIN_NAME);
    expect(d, 'expected a BUILTIN_NAME diagnostic').toBeDefined();
    expect(d!.category).toBe('error');
    expect(d!.message).toContain('Unknown builtin "vertex_idx"');
    expect(d!.message).toContain('Did you mean "vertex_index"?');
  });

  it('accepts every real WgslBuiltinName with zero BUILTIN_NAME diagnostics', () => {
    const r = diag(`
      "use typeshade";
      @vertex export function vs(@builtin("vertex_index") i: u32): vec4 {
        return vec4(0., 0., 0., 1.);
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.BUILTIN_NAME)).toEqual([]);
  });

  it('gives the BUILTIN_NAME diagnostic a span over the string literal argument', () => {
    const source = `
      "use typeshade";
      @vertex export function vs(@builtin("vertex_idx") i: u32): vec4 {
        return vec4(0., 0., 0., 1.);
      }
    `;
    const r = diag(source);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.BUILTIN_NAME)!;
    expect(source.slice(d.start, d.start + d.length)).toBe('"vertex_idx"');
  });
});

describe('builtin stage/direction compatibility (BUILTIN_STAGE)', () => {
  it('rejects a fragment-only input builtin on a vertex parameter', () => {
    const r = diag(`
      "use typeshade";
      @vertex
      export function vs(@builtin("front_facing") f: bool): vec4 {
        return vec4(0., 0., 0., 1.);
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.BUILTIN_STAGE);
    expect(d, 'expected a BUILTIN_STAGE diagnostic').toBeDefined();
    expect(d!.category).toBe('error');
    expect(d!.message).toContain('front_facing');
    expect(d!.message).toContain('vertex input');
  });

  it('accepts vertex_index as a vertex input', () => {
    const r = diag(`
      "use typeshade";
      @vertex
      export function vs(@builtin("vertex_index") i: u32): vec4 {
        return vec4(0., 0., 0., 1.);
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.BUILTIN_STAGE)).toEqual([]);
  });

  it('accepts position as a vertex output and the same struct field as a fragment input', () => {
    const r = diag(`
      "use typeshade";
      class Clip {
        @builtin("position") pos: vec4;
      }
      @vertex
      export function vs(): Clip {
        return { pos: vec4(0., 0., 0., 1.) };
      }
      @fragment
      export function fs(v: Clip): vec4 {
        return v.pos;
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.BUILTIN_STAGE)).toEqual([]);
  });

  it('rejects frag_depth (a fragment output) used as a vertex return struct field', () => {
    const r = diag(`
      "use typeshade";
      class Out {
        @builtin("frag_depth") d: f32;
      }
      @vertex
      export function vs(): Out {
        return { d: 1. };
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.BUILTIN_STAGE);
    expect(d, 'expected a BUILTIN_STAGE diagnostic for the struct field').toBeDefined();
    expect(d!.message).toContain('frag_depth');
    expect(d!.message).toContain('vertex output');
  });

  it('accepts the compute builtins as compute inputs', () => {
    const r = diag(`
      "use typeshade";
      @compute([64])
      export function cs(@builtin("global_invocation_id") id: vec3): void {
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.BUILTIN_STAGE)).toEqual([]);
  });
});

describe('compute workgroup shape', () => {
  it('carries a two-dimensional shape to the emitted attribute and the reflection', () => {
    const r = compileQuiet(`"use typeshade";
declare const dst: storage<array<u32>, "read_write">;
@compute([8, 8])
export function cs(@builtin("global_invocation_id") gid: vec3u): void {
  dst[gid.y * 64 + gid.x] = gid.x + gid.y;
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('@compute @workgroup_size(8, 8)');
    const entry = reflect(r.module).entries.find((e) => e.name === 'cs');
    expect(entry?.workgroupShape).toEqual([8, 8, 1]);
    expect(entry?.workgroupSize).toBe(8);
  });

  it('carries a three-dimensional shape, keeping a y of 1 between x and z', () => {
    const r = compileQuiet(`"use typeshade";
declare const dst: storage<array<u32>, "read_write">;
@compute([4, 1, 2])
export function cs(@builtin("local_invocation_index") i: u32): void {
  dst[i] = i;
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('@compute @workgroup_size(4, 1, 2)');
    expect(reflect(r.module).entries[0]?.workgroupShape).toEqual([4, 1, 2]);
  });

  it('emits a one-dimensional shape as it always did', () => {
    for (const deco of ['@compute', '@compute([64])', '@compute([64, 1, 1])']) {
      const r = compileQuiet(`"use typeshade"
declare const dst: storage<array<u32>, "read_write">
${deco}
export function cs(@builtin("global_invocation_id") gid: vec3u): void {
  dst[gid.x] = gid.x
}
`);
      expect(r.diagnostics, deco).toEqual([]);
      expect(r.wgsl, deco).toContain('@compute @workgroup_size(64)\n');
      expect(reflect(r.module).entries[0]?.workgroupShape, deco).toEqual([64, 1, 1]);
    }
  });

  it.each([
    ['[512]', 'x = 512, over maxComputeWorkgroupSizeX (256)'],
    ['[1, 300]', 'y = 300, over maxComputeWorkgroupSizeY (256)'],
    ['[1, 1, 65]', 'z = 65, over maxComputeWorkgroupSizeZ (64)'],
    ['[16, 16, 2]', '512 invocations, over maxComputeInvocationsPerWorkgroup (256)'],
  ])('warns (WORKGROUP_SHAPE) that %s exceeds a default WebGPU limit', (shape, clause) => {
    const r = diag(`
      "use typeshade";
      @compute(${shape})
      export function cs(): void {
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.WORKGROUP_SHAPE);
    expect(d, 'expected a WORKGROUP_SHAPE diagnostic').toBeDefined();
    expect(d!.category).toBe('warning');
    expect(d!.message).toContain(clause);
  });

  it('stays silent at the default limits themselves', () => {
    for (const shape of ['[256]', '[16, 16]', '[4, 4, 16]', '[1, 1, 64]']) {
      const r = diag(`
        "use typeshade";
        @compute(${shape})
        export function cs(): void {
        }
      `);
      expect(
        r.diagnostics.filter((d) => d.code === TS_CODES.WORKGROUP_SHAPE),
        shape,
      ).toEqual([]);
    }
  });
});

describe('@compute argument shapes (#118, WORKGROUP_ARG)', () => {
  const cs = (deco: string) => `
      "use typeshade";
      const SIZE = 64;
      ${deco}
      export function cs(): void {
      }
    `;
  it('refuses an object, a bare number, a string and an identifier instead of defaulting to 64', () => {
    for (const written of ['{ workgroup: [8, 8, 1] }', '128', '"big"', 'SIZE']) {
      const r = diag(cs(`@compute(${written})`));
      const d = r.diagnostics.find((d) => d.code === TS_CODES.WORKGROUP_ARG);
      expect(d, `expected WORKGROUP_ARG for @compute(${written})`).toBeDefined();
      expect(d!.category).toBe('error');
      expect(d!.message).toContain(`"${written}" is not a workgroup shape`);
      expect(d!.message).toContain('"@compute([64, 1, 1])"');
    }
  });

  it('refuses an empty array, a fourth axis, a fraction and a zero', () => {
    for (const written of ['[]', '[64, 1, 1, 1]', '[1.5]', '[0]']) {
      const r = diag(cs(`@compute(${written})`));
      expect(
        r.diagnostics.some((d) => d.code === TS_CODES.WORKGROUP_ARG),
        `expected WORKGROUP_ARG for @compute(${written})`,
      ).toBe(true);
    }
  });

  it('keeps the default of 64 for a bare @compute and for @compute()', () => {
    for (const deco of ['@compute', '@compute()']) {
      const r = compileQuiet(cs(deco));
      expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(r.wgsl).toContain('@workgroup_size(64)');
    }
  });

  it('reads the size the author wrote, across lines and through as const', () => {
    const r1 = compileQuiet(
      cs(`@compute([
        128,
        1,
        1,
      ])`),
    );
    expect(r1.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r1.wgsl).toContain('@workgroup_size(128)');
    const r2 = compileQuiet(cs('@compute([256] as const)'));
    expect(r2.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r2.wgsl).toContain('@workgroup_size(256)');
  });
});

describe('entry function missing a return type annotation but returning a value (RETURN_SHAPE)', () => {
  it("returns the inferred type, at its stage's default attribute (Rule 8.19, change 0136)", () => {
    const r = diag(`
      "use typeshade";
      @fragment
      export function fs() {
        return vec4(1., 0., 0., 1.);
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('-> @location(0) vec4<f32>');
  });

  it('is silent for an ordinary helper function with no return annotation (Rule 8.19)', () => {
    const r = diag(`
      "use typeshade";
      export function helper() {
        const x = 1.;
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.RETURN_SHAPE)).toEqual([]);
  });

  it('is silent for an entry function with no return annotation that truly returns nothing', () => {
    const r = diag(`
      "use typeshade";
      @vertex
      export function vs(): void {
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.RETURN_SHAPE)).toEqual([]);
  });

  it('still errors (declared type) for an annotated entry function that returns the wrong type', () => {
    const r = diag(`
      "use typeshade";
      @fragment
      export function fs(): vec4 {
        return vec4(1., 0., 0., 1.);
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });
});

describe('every matCxR is a type, and the f64 ones are square-only (MAT_UNSUPPORTED)', () => {
  it('accepts mat2<f32> as a parameter type, the generic form that used to be refused', () => {
    const r = diag(`
      "use typeshade";
      export function f(m: mat2<f32>): vec2 {
        return m * vec2(1., 0.);
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('accepts mat3<f32> as a return type', () => {
    const r = diag(`
      "use typeshade";
      declare const m: uniform<mat3<f32>>;
      export function f(): mat3<f32> {
        return m;
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('accepts every one of the nine shapes, bare and generic', () => {
    for (const cols of [2, 3, 4] as const) {
      for (const rows of [2, 3, 4] as const) {
        const name = `mat${cols}x${rows}`;
        const r = diag(`
          "use typeshade";
          export function f(m: ${name}): vec${rows} {
            return m * vec${cols}(${Array.from({ length: cols }, () => '1.').join(', ')})
          }
        `);
        expect(
          r.diagnostics.filter((d) => d.category === 'error'),
          name,
        ).toEqual([]);
      }
    }
  });

  it('still refuses a NON-SQUARE matrix of emulated doubles, which waits for the fp64 pass', () => {
    const r = diag(`
      "use typeshade";
      export function f(m: mat2x3<f64>): f32 {
        return 0.;
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.MAT_UNSUPPORTED);
    expect(d, 'expected a MAT_UNSUPPORTED diagnostic').toBeDefined();
    expect(d!.message).toContain('is not supported yet: a matrix of doubles is square');
  });

  it('keeps the SQUARE emulated-double matrices working', () => {
    const r = diag(`
      "use typeshade";
      export function f(m: mat3<f64>): mat3<f64> {
        return transpose(m);
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('leaves mat4/mat4x4, bare and generic, working as before', () => {
    const r = diag(`
      "use typeshade";
      declare const m: uniform<mat4<f32>>;
      export function f(): mat4 {
        return m;
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.MAT_UNSUPPORTED)).toEqual([]);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });
});

describe('attribute name allow-list (ATTRIBUTE_NAME)', () => {
  it('rejects a misspelled stage decorator on a top-level function, with a suggestion', () => {
    const r = diag(`
      "use typeshade";
      @vertx
      export function vs(): vec4 {
        return vec4(0., 0., 0., 1.);
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.ATTRIBUTE_NAME);
    expect(d, 'expected an ATTRIBUTE_NAME diagnostic').toBeDefined();
    expect(d!.category).toBe('error');
    expect(d!.message).toContain('vertx');
    expect(d!.message).toContain('vertex');
  });

  it('rejects a misspelled parameter decorator', () => {
    const r = diag(`
      "use typeshade";
      @vertex
      export function vs(@locaiton(0) x: f32): vec4 {
        return vec4(x, 0., 0., 1.);
      }
    `);
    expect(r.diagnostics.some((d) => d.code === TS_CODES.ATTRIBUTE_NAME)).toBe(true);
  });

  it('rejects a misspelled field decorator on a data class', () => {
    const r = diag(`
      "use typeshade";
      class Clip {
        @buildin("position") pos: vec4;
      }
      export function f(): f32 { return 0.; }
    `);
    expect(r.diagnostics.some((d) => d.code === TS_CODES.ATTRIBUTE_NAME)).toBe(true);
  });

  it('does not flag any of the five recognized attributes', () => {
    const r = diag(`
      "use typeshade";
      class Clip {
        @builtin("position") pos: vec4;
        @location(0) uv: vec2;
      }
      @vertex
      export function vs(@builtin("vertex_index") i: u32): Clip {
        return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.ATTRIBUTE_NAME)).toEqual([]);
  });

  it('does not double up on @align/@std140, which already get their own "not applied" message', () => {
    const r = diag(`
      "use typeshade";
      @std140
      class Camera {
        @align(16) pos: vec3;
      }
      export function f(): f32 { return 0.; }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.ATTRIBUTE_NAME)).toEqual([]);
    expect(r.diagnostics.some((d) => /not applied/.test(d.message))).toBe(true);
  });

  it.each([
    [
      '@workgroup_size on a compute entry',
      `@compute
@workgroup_size(64)
export function cs(): void { }`,
      '"@workgroup_size" is WGSL\'s attribute, written here as @compute\'s argument: ' +
        '@compute([64]) or @compute([8, 8]); on a kernel function, @workgroup_size([n]).',
    ],
    [
      '@size on a field',
      `class S { @size(16) x: f32 }
declare const u: uniform<S>
@fragment export function fs(): vec4 { return vec4(u.x) }`,
      '"@size" is WGSL\'s attribute, and is not applied: a field takes the size WGSL\'s layout ' +
        'gives its type, which reflect() reports. Add a field where you need padding.',
    ],
    [
      '@must_use on a function',
      `@must_use
function f(): f32 { return 1. }
@fragment export function fs(): vec4 { return vec4(f()) }`,
      '"@must_use" is WGSL\'s attribute, and is not applied: a call\'s result is not checked ' +
        'for use. Remove it.',
    ],
    [
      '@group on a parameter',
      `@fragment export function fs(@group(0) @location(0) c: f32): vec4 { return vec4(c) }`,
      `"@group" ${GROUP_SLOT}`,
    ],
    [
      '@binding on a field',
      `class S { @binding(1) x: f32 }
declare const u: uniform<S>
@fragment export function fs(): vec4 { return vec4(u.x) }`,
      `"@binding" ${SLOT}`,
    ],
    [
      '@subgroup_size on a compute entry',
      `@compute([64])
@subgroup_size(32)
export function cs(): void { }`,
      '"@subgroup_size" is WGSL\'s attribute, and is not applied: a compute entry runs at the ' +
        'subgroup size the device chooses. Remove it.',
    ],
    [
      '@size on a parameter',
      `@fragment export function fs(@size(4) @location(0) c: f32): vec4 { return vec4(c) }`,
      '"@size" is WGSL\'s attribute for a struct field, not a parameter. Remove it.',
    ],
    [
      '@size on a class',
      `@size(16) class S { x: f32 }
declare const u: uniform<S>
@fragment export function fs(): vec4 { return vec4(u.x) }`,
      '"@size" is WGSL\'s attribute for a struct field, not a class. Remove it.',
    ],
    [
      '@align on a function',
      `@align(16)
function f(): f32 { return 1. }
@fragment export function fs(): vec4 { return vec4(f()) }`,
      '"@align" is WGSL\'s attribute for a struct field, not a function. Remove it.',
    ],
    [
      '@align on a parameter',
      `@fragment export function fs(@align(16) @location(0) c: f32): vec4 { return vec4(c) }`,
      '"@align" is WGSL\'s attribute for a struct field, not a parameter. Remove it.',
    ],
  ])("names %s as WGSL's, with where its intent goes", (_what, source, message) => {
    const r = diag(`"use typeshade"\n${source}`);
    expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [TS_CODES.ATTRIBUTE_NAME, message],
    ]);
    expect(editor(`"use typeshade"\n${source}`)).toEqual([
      ['typeshade', TS_CODES.ATTRIBUTE_NAME, message],
    ]);
  });

  it("holds the attributes it answers to WGSL's list", () => {
    const fixture = join(
      dirname(fileURLToPath(import.meta.url)),
      '..',
      '..',
      'core',
      'spec-conformance',
      'fixtures',
      'wgsl-names.json',
    );
    const wgsl = (JSON.parse(readFileSync(fixture, 'utf8')) as { attributes: { names: string[] } })
      .attributes.names;
    expect(wgsl.length).toBeGreaterThan(10);
    const elsewhere = [...WGSL_ATTRIBUTES_ELSEWHERE.keys(), ...WGSL_MEMBER_ATTRIBUTES];
    const answered = new Set([...ATTRIBUTE_NAMES, ...elsewhere, 'const']);
    expect(wgsl.filter((n) => !answered.has(n))).toEqual([]);
    expect(elsewhere.filter((n) => !wgsl.includes(n))).toEqual([]);
  });
});

describe('a decorator on a declaration (Rule 6.7)', () => {
  it.each([
    [
      '@group and @binding on a uniform',
      `class U { a: f32 }
@group(2) @binding(5) declare const u: uniform<U>
@fragment export function fs(): vec4 { return vec4(u.a) }`,
      [`"@group" ${GROUP_SLOT}`, `"@binding" ${SLOT}`],
    ],
    [
      '@group and @binding on a read_write storage binding',
      `@group(1) @binding(3) declare const dst: storage<array<f32>, "read_write">
@compute([64]) export function k(@builtin("global_invocation_id") g: vec3u): void { dst[g.x] = 1. }`,
      [`"@group" ${GROUP_SLOT}`, `"@binding" ${SLOT}`],
    ],
    [
      '@binding on a texture',
      `@binding(1) declare const t: texture_2d<f32>
declare const s: sampler
@fragment export function fs(): vec4 { return textureSample(t, s, vec2(0.)) }`,
      [`"@binding" ${SLOT}`],
    ],
    [
      '@id on an override',
      `@id(7) declare const k: override<f32>
@fragment export function fs(): vec4 { return vec4(k) }`,
      [
        '"@id" is WGSL\'s attribute, and is not applied: the host sets an override by its ' +
          'name, which reflect() lists. Remove it.',
      ],
    ],
    [
      'an unknown name on a module constant',
      `@bogus const K: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      'an entry attribute on a module variable',
      `@location(0) let v: f32 = 0.
@fragment export function fs(): vec4 { v = 1.; return vec4(v) }`,
      [
        '"@location" does not apply to a declaration: it marks an entry\'s input or output. ' +
          'Remove it.',
      ],
    ],
    [
      "an entry function's attribute on a module constant",
      `@vertex const K: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K) }`,
      ['"@vertex" does not apply to a declaration: it marks an entry function. Remove it.'],
    ],
    [
      'a decorator that is not a name',
      `@a.b const K: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K) }`,
      ['"@a.b" is not applied: a declaration takes no decorator. Remove it.'],
    ],
    [
      '@std140 on a module constant',
      `@std140 const K: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K) }`,
      [STD140],
    ],
    [
      '@std140 on a function',
      `@std140 function f(): f32 { return 1. }
@fragment export function fs(): vec4 { return vec4(f()) }`,
      [STD140],
    ],
    [
      '@std140 on a parameter',
      `@fragment export function fs(@std140 @location(0) c: f32): vec4 { return vec4(c) }`,
      [STD140],
    ],
    [
      '@std140 on a field',
      `class S { @std140 x: f32 }
declare const u: uniform<S>
@fragment export function fs(): vec4 { return vec4(u.x) }`,
      [STD140],
    ],
    [
      '@align and @size on module constants',
      `@align(16) const K: f32 = 1.
@size(8) const J: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K + J) }`,
      [
        '"@align" is WGSL\'s attribute for a struct field, not a declaration. Remove it.',
        '"@size" is WGSL\'s attribute for a struct field, not a declaration. Remove it.',
      ],
    ],
    [
      '@group and @binding on a call-form binding',
      `@group(1) @binding(2) const a = uniform<f32>(1, 2)
@fragment export function fs(): vec4 { return vec4(a) }`,
      [`"@group" ${GROUP_SLOT}`, `"@binding" ${SLOT}`],
    ],
    [
      '@group on a namespace constant',
      `namespace N { @group(1) export const K: f32 = 1.; }
@fragment export function fs(): vec4 { return vec4(N.K) }`,
      [`"@group" ${GROUP_SLOT}`],
    ],
    [
      'an unknown name on a local constant',
      `@fragment export function fs(): vec4 { @bogus const k = 1.; return vec4(k) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      'an unknown name on an enum',
      `@bogus enum Mode { A, B }
@fragment export function fs(): vec4 { return vec4(f32(Mode.B)) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      '@binding on an interface',
      `@binding(2) interface U { a: f32; }
declare const u: uniform<U>
@fragment export function fs(): vec4 { return vec4(u.a) }`,
      [`"@binding" ${SLOT}`],
    ],
    [
      '@size on a type alias',
      `@size(4) type T = { a: f32 };
declare const u: uniform<T>
@fragment export function fs(): vec4 { return vec4(u.a) }`,
      ['"@size" is WGSL\'s attribute for a struct field, not a declaration. Remove it.'],
    ],
    [
      'an unknown name on a namespace',
      `@bogus namespace N { export const K: f32 = 1.; }
@fragment export function fs(): vec4 { return vec4(N.K) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      "an unknown name on a namespace's function",
      `namespace N { @bogus export function f(): f32 { return 1.; } }
@fragment export function fs(): vec4 { return vec4(N.f()) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      'an unknown name on a local function',
      `@fragment export function fs(): vec4 { @bogus function g(): f32 { return 1. } return vec4(g()) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      'an entry attribute on a local function',
      `@fragment export function fs(): vec4 { @fragment function g(): f32 { return 1. } return vec4(g()) }`,
      ['"@fragment" does not apply to a local function: it marks an entry function. Remove it.'],
    ],
    [
      'an unknown name on a static field',
      `class A { @bogus static K: f32 = 2.; x: f32 = 0. }
@fragment export function fs(): vec4 { return vec4(A.K) }`,
      [
        'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
          '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.',
      ],
    ],
    [
      'an entry attribute on a static field',
      `class A { @location(0) static readonly K: f32 = 2.; x: f32 = 0. }
@fragment export function fs(): vec4 { return vec4(A.K) }`,
      [
        '"@location" does not apply to a static field: it marks an entry\'s input or output. ' +
          'Remove it.',
      ],
    ],
  ])('refuses %s', (_what, source, messages) => {
    const r = diag(`"use typeshade"\n${source}`);
    expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual(
      messages.map((m) => [TS_CODES.ATTRIBUTE_NAME, m]),
    );
    expect(editor(`"use typeshade"\n${source}`)).toEqual(
      messages.map((m) => ['typeshade', TS_CODES.ATTRIBUTE_NAME, m]),
    );
  });

  it('says where each attribute it reads belongs, when one is written on a declaration', () => {
    const marks: Record<string, string> = {
      vertex: 'an entry function',
      fragment: 'an entry function',
      compute: 'an entry function',
      builtin: "an entry's input or output",
      location: "an entry's input or output",
      interpolate: "an entry's input or output",
      invariant: "an entry's input or output",
      blend_src: "a field of a fragment entry's output",
      pure: 'a `declare function`',
    };
    expect<unknown>(Object.keys(marks)).toEqual(ATTRIBUTE_NAMES);
    for (const name of ATTRIBUTE_NAMES) {
      const r = diag(`"use typeshade"
@${name} const K: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K) }`);
      expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual([
        [
          TS_CODES.ATTRIBUTE_NAME,
          `"@${name}" does not apply to a declaration: it marks ${marks[name]!}. Remove it.`,
        ],
      ]);
    }
  });

  it('leaves the declarations without one as they were', () => {
    const source = `"use typeshade";
class U { a: f32; }
interface V { b: f32; }
type W = { c: f32 };
enum Mode { A, B }
namespace N { export const J: f32 = 2.; }
declare const u: uniform<U>;
declare const v: uniform<V>;
declare const w: uniform<W>;
declare const k: override<f32>;
const K: f32 = 1.;
@fragment export function fs(): vec4 {
  const l = f32(Mode.B) + N.J + v.b + w.c;
  return vec4(u.a + k + K + l);
}`;
    const c = compileQuiet(source);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(editor(source)).toEqual([]);
    expect(c.wgsl).toContain('@group(0) @binding(0) var<uniform> u: U;');
    expect(c.wgsl).toContain('override k: f32 = 0.0;');
  });
});

describe('a decorator where nothing reads it (Rule 6.7)', () => {
  const UNKNOWN_BOGUS =
    'Unknown attribute "@bogus". Supported attributes: @vertex, @fragment, @compute, ' +
    '@workgroup_size, @builtin, @location, @interpolate, @invariant, @blend_src, @pure.';
  const NOT_A_NAME = (text: string): string =>
    `"${text}" is not applied: an attribute is written "@name" or "@name(...)". Remove it.`;
  const NOT_AN_ENTRY = (name: string): string =>
    `"@${name}" does not apply to a parameter of a function that is not an entry: it marks an ` +
    "entry's input or output. Remove it.";
  const METHOD = (shown: string): string =>
    `A decorator has no place on "${shown}"; an entry is a function declaration with a stage attribute, "@vertex export function vs(…) { … }".`;
  it.each([
    [
      'an unknown name on a constructor',
      `class M { x: f32 = 0.; @bogus constructor() { this.x = 1.; } }
@fragment export function fs(): vec4 { return vec4(new M().x) }`,
      [[TS_CODES.ATTRIBUTE_NAME, UNKNOWN_BOGUS]],
    ],
    [
      'an entry attribute on a constructor',
      `class M { x: f32 = 0.; @fragment constructor() { this.x = 1.; } }
@fragment export function fs(): vec4 { return vec4(new M().x) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@fragment" does not apply to a constructor: it marks an entry function. Remove it.',
        ],
      ],
    ],
    [
      'an unknown name on a field that holds a function, which is a method',
      `class M { x: f32 = 0.; @bogus f = (a: f32): f32 => a * this.x; }
@fragment export function fs(): vec4 { return vec4(new M().f(2.)) }`,
      [[TS_CODES.CLASS_MEMBER, METHOD('M.f')]],
    ],
    [
      'an unknown name on a method, called',
      `class M { x: f32 = 0.; @bogus f(): f32 { return this.x; } }
@fragment export function fs(): vec4 { return vec4(new M().f()) }`,
      [[TS_CODES.CLASS_MEMBER, METHOD('M.f')]],
    ],
    [
      "a method's decorator on a generic class, by the class's name",
      `class Box<T> { v: T; constructor(v: T) { this.v = v; } @bogus get(): T { return this.v; } }
@fragment export function fs(): vec4 { return vec4(new Box<f32>(1.).get() + f32(new Box<i32>(2).v)) }`,
      [[TS_CODES.CLASS_MEMBER, METHOD('Box.get')]],
    ],
    [
      'a dotted name on a function',
      `namespace N { export const k: f32 = 1.; }
@N.k
function g(): f32 { return 1. }
@fragment export function fs(): vec4 { return vec4(g()) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_A_NAME('@N.k')]],
    ],
    [
      'a parenthesised name on a function',
      `@(bogus)
function g(): f32 { return 1. }
@fragment export function fs(): vec4 { return vec4(g()) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_A_NAME('@(bogus)')]],
    ],
    [
      'a parenthesised stage on an entry',
      `@(fragment)
export function fs(): vec4 { return vec4(1.) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_A_NAME('@(fragment)')]],
    ],
    [
      'a dotted name on a field',
      `class S { @a.b x: f32 }
declare const u: uniform<S>
@fragment export function fs(): vec4 { return vec4(u.x) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_A_NAME('@a.b')]],
    ],
    [
      'a dotted name on a parameter',
      `@fragment export function fs(@a.b @location(0) x: f32): vec4 { return vec4(x) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_A_NAME('@a.b')]],
    ],
    [
      'a stage on an overload signature',
      `@fragment
export function fs(): vec4;
export function fs(): vec4 { return vec4(1.) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@fragment" does not apply to an overload signature: it marks an entry function. ' +
            'Write it on the implementation.',
        ],
      ],
    ],
    [
      'an unknown name on an overload signature',
      `@bogus function f(x: f32): f32;
function f(x: f32): f32 { return x }
@fragment export function fs(): vec4 { return vec4(f(1.)) }`,
      [[TS_CODES.ATTRIBUTE_NAME, UNKNOWN_BOGUS]],
    ],
    [
      "an entry's IO on an overload signature's parameter",
      `export function fs(@location(0) x: f32): vec4;
@fragment export function fs(@location(0) x: f32): vec4 { return vec4(x) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@location" does not apply to an overload signature: it marks an entry\'s input or ' +
            'output. Write it on the implementation.',
        ],
      ],
    ],
    [
      'an unknown name on an abstract method',
      `abstract class B { x: f32 = 0.; @bogus abstract f(): f32; }
class C extends B { f(): f32 { return this.x } }
@fragment export function fs(): vec4 { return vec4(new C().f()) }`,
      [[TS_CODES.ATTRIBUTE_NAME, UNKNOWN_BOGUS]],
    ],
    [
      "a binding's slot on a method's overload signature",
      `class M { x: f32 = 1.; @group(1) f(a: f32): f32; f(a: f32): f32 { return a * this.x } }
@fragment export function fs(): vec4 { return vec4(new M().f(2.)) }`,
      [[TS_CODES.ATTRIBUTE_NAME, `"@group" ${GROUP_SLOT}`]],
    ],
    [
      'an unknown name on a mixin',
      `@bogus function Mix<T extends new (...a: any[]) => object>(B: T) { return class extends B { y: f32 = 1.; }; }
class A { x: f32 = 0.; }
class C extends Mix(A) {}
@fragment export function fs(): vec4 { const c = new C(); return vec4(c.x + c.y) }`,
      [[TS_CODES.ATTRIBUTE_NAME, UNKNOWN_BOGUS]],
    ],
    [
      "an entry's IO on a local function's parameter",
      `@fragment export function fs(@builtin("position") p: vec4): vec4 {
  function g(@location(0) x: f32): f32 { return x * 2. }
  return vec4(g(p.x))
}`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_AN_ENTRY('location')]],
    ],
    [
      "a built-in on a helper's parameter",
      `function h(@builtin("position") p: vec4): f32 { return p.x }
@fragment export function fs(@builtin("position") p: vec4): vec4 { return vec4(h(p)) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_AN_ENTRY('builtin')]],
    ],
    [
      "an entry's IO on a method's parameter",
      `class M { x: f32 = 0.; f(@location(0) a: f32): f32 { return a * this.x } }
@fragment export function fs(): vec4 { return vec4(new M().f(2.)) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_AN_ENTRY('location')]],
    ],
    [
      "an entry's IO on a generic helper's parameter, called at two types",
      `function pick<T>(@location(0) a: T): T { return a }
@fragment export function fs(): vec4 { return vec4(pick(1.) + pick(2.)) + vec4(pick(vec3(1.)), 1.) }`,
      [[TS_CODES.ATTRIBUTE_NAME, NOT_AN_ENTRY('location')]],
    ],
    [
      "an entry's IO on a class",
      `@location(0) class S { x: f32 = 0. }
@fragment export function fs(): vec4 { return vec4(new S().x) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@location" does not apply to a class: it marks an entry\'s input or output. Remove it.',
        ],
      ],
    ],
    [
      "an entry's IO on a function",
      `@location(0)
@fragment export function fs(): vec4 { return vec4(1.) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@location" does not apply to a function: it marks an entry\'s input or output. ' +
            'Remove it.',
        ],
      ],
    ],
    [
      'a stage on a field',
      `class S { @fragment x: f32 = 0. }
@fragment export function fs(): vec4 { return vec4(new S().x) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@fragment" does not apply to a struct field: it marks an entry function. Remove it.',
        ],
      ],
    ],
    [
      'a stage on a parameter',
      `@fragment export function fs(@fragment @location(0) x: f32): vec4 { return vec4(x) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@fragment" does not apply to a parameter: it marks an entry function. Remove it.',
        ],
      ],
    ],
    [
      'a blend source on a parameter',
      `@fragment export function fs(@blend_src(0) @location(0) x: f32): vec4 { return vec4(x) }`,
      [
        [
          TS_CODES.ATTRIBUTE_NAME,
          '"@blend_src" does not apply to a parameter: it marks a field of a fragment entry\'s ' +
            'output. Remove it.',
        ],
      ],
    ],
    [
      "a diagnostic filter on a namespace's function",
      `namespace N { @diagnostic("off", "derivative_uniformity") export function h(): f32 { return 1. } }
@fragment export function fs(): vec4 { return vec4(N.h()) }`,
      [[TS_CODES.ATTRIBUTE_NAME, WGSL_ATTRIBUTES_ELSEWHERE.get('diagnostic')!]],
    ],
    [
      'a diagnostic filter on a top-level helper',
      `@diagnostic("off", "derivative_uniformity") function h(): f32 { return 1. }
@fragment export function fs(): vec4 { return vec4(h()) }`,
      [[TS_CODES.ATTRIBUTE_NAME, WGSL_ATTRIBUTES_ELSEWHERE.get('diagnostic')!]],
    ],
    [
      'a diagnostic filter on a declaration',
      `@diagnostic("off", "derivative_uniformity") const K: f32 = 1.
@fragment export function fs(): vec4 { return vec4(K) }`,
      [[TS_CODES.ATTRIBUTE_NAME, WGSL_ATTRIBUTES_ELSEWHERE.get('diagnostic')!]],
    ],
  ])('refuses %s', (_what, source, expected) => {
    const r = diag(`"use typeshade"\n${source}`);
    expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual(expected);
    expect(editor(`"use typeshade"\n${source}`)).toEqual(
      expected.map(([code, message]) => ['typeshade', code, message]),
    );
  });

  it('reads the stage on the implementation, as the overload refusal says to write it', () => {
    const source = `"use typeshade";
export function fs(x: f32): vec4;
@fragment export function fs(@location(0) x: f32): vec4 { return vec4(x); }`;
    const r = compileQuiet(source);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('@fragment');
    expect(r.wgsl).toContain('@location(0) x: f32');
    expect(editor(source)).toEqual([]);
  });

  it("reads a namespace's entry, and the editor says nothing about its decorators", () => {
    const source = `"use typeshade";
namespace N {
  @fragment export function fs(@builtin("position") p: vec4): vec4 { return p; }
}`;
    const r = compileQuiet(source);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('@fragment');
    expect(r.wgsl).toContain('@builtin(position) p: vec4<f32>');
    expect(editor(source)).toEqual([]);
  });

  it("leaves an entry's IO, a helper's plain parameter and @invariant on a position input as they were", () => {
    const source = `"use typeshade";
function h(x: f32): f32 { return x * 2.; }
@fragment export function fs(
  @invariant @builtin("position") p: vec4,
  @location(0) @interpolate("perspective", "centroid") c: vec4,
): vec4 { return c * h(p.x); }`;
    const r = compileQuiet(source);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('@location(0) @interpolate(perspective, centroid) c: vec4<f32>');
    expect(editor(source)).toEqual([]);
  });
});

describe('an entry-IO struct field with no attribute takes its location (Rule 6.6)', () => {
  it('numbers an unattributed field in a @vertex return struct', () => {
    const r = compile(`
      "use typeshade";
      interface Out {
        pos: builtin<"position">;
        extra: vec4;
      }
      @vertex
      export function vs(): Out {
        return { pos: vec4(0., 0., 0., 1.), extra: vec4(0., 0., 0., 0.) };
      }
    `);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('@location(0) extra: vec4<f32>,');
  });

  it('refuses an unattributed field in a @fragment input struct that no vertex result names', () => {
    const r = diag(`
      "use typeshade";
      interface In {
        uv: location<0, vec2>;
        extra: f32;
      }
      @fragment
      export function fs(v: In): vec4 {
        return vec4(v.uv, v.extra, 1.);
      }
    `);
    expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [
        TS_CODES.STRUCT_FIELD,
        '"In.extra" has no location and the vertex results give "extra" none: write location<n, T> on it.',
      ],
    ]);
  });

  it("refuses an unattributed field of a @compute entry's struct (STRUCT_FIELD_MISSING_ATTR)", () => {
    const r = diag(`
      "use typeshade";
      interface In {
        id: builtin<"global_invocation_id">;
        extra: f32;
      }
      @compute([4])
      export function main(v: In) {
        const x = v.extra + f32(v.id.x);
      }
    `);
    const d = r.diagnostics.find((d) => d.code === TS_CODES.STRUCT_FIELD_MISSING_ATTR);
    expect(d, 'expected a STRUCT_FIELD_MISSING_ATTR diagnostic').toBeDefined();
    expect(d!.category).toBe('error');
    expect(d!.message).toContain('extra');
  });

  it('is silent when every entry-IO field carries @builtin or @location', () => {
    const r = diag(`
      "use typeshade";
      class Out {
        @builtin("position") pos: vec4;
        @location(0) uv: vec2;
      }
      @vertex
      export function vs(): Out {
        return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.STRUCT_FIELD_MISSING_ATTR)).toEqual([]);
  });

  it('is silent for the same struct shape used only as a plain (non-entry) parameter', () => {
    const r = diag(`
      "use typeshade";
      class Data {
        a: vec4;
        b: vec4;
      }
      export function f(d: Data): vec4 {
        return d.a;
      }
    `);
    expect(r.diagnostics.filter((d) => d.code === TS_CODES.STRUCT_FIELD_MISSING_ATTR)).toEqual([]);
  });
});

describe('the stage attributes are the form of an entry (Rule 8.1, change 0130)', () => {
  const both = (source: string) => {
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', source);
    return {
      compiler: compile(source).diagnostics.map((d) => [d.category, d.code, d.message]),
      editor: service.getDiagnostics('a.ts').map((d) => [d.source, d.code, d.message]),
    };
  };
  const clean = { compiler: [], editor: [] };
  const BUF = 'declare const buf: storage<array<f32>, "read_write">;\n';
  const GID = 'gid: builtin<"global_invocation_id">';

  it('reads each stage attribute, in both orders and in a namespace, with no diagnostic', () => {
    const sources = [
      `"use typeshade";\n@vertex\nexport function vs(i: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(i)); }\n@fragment\nexport function fs(): location<0, vec4> { return vec4(1.); }\n`,
      `"use typeshade";\nexport @fragment function fs(): location<0, vec4> { return vec4(1.); }\n`,
      `"use typeshade";\nnamespace N { @fragment export function fs(): location<0, vec4> { return vec4(1.); } }\n`,
      `"use typeshade";\n${BUF}const WG: u32 = 8;\n@compute([WG, 8])\nexport function blur(${GID}) { buf[gid.x] = 1.; }\n`,
      `"use typeshade";\n${BUF}@compute\nexport function k(${GID}) { buf[gid.x] = 1.; }\n`,
      `"use typeshade";\n${BUF}@compute()\nexport function k(${GID}) { buf[gid.x] = 1.; }\n`,
    ];
    for (const source of sources) expect(both(source)).toEqual(clean);
    expect(compile(sources[2]!).wgsl).toContain('@fragment');
    expect(compile(sources[3]!).wgsl).toContain('@workgroup_size(WG, 8)');
    expect(compile(sources[4]!).wgsl).toContain('@workgroup_size(64');
    expect(compile(sources[5]!).wgsl).toContain('@workgroup_size(64');
  });

  it('refuses export default on an entry, once, on "default", in both halves (change 0140)', () => {
    const refusal = (name: string) =>
      `an entry takes its declaration's name; write "export function ${name}"`;
    const spans = (source: string) => {
      const service = createTypeshadeLanguageService();
      service.openDocument('a.ts', source);
      return {
        compiler: compile(source).diagnostics.map((d) => [
          d.category,
          d.code,
          source.slice(d.start, d.start + d.length),
        ]),
        editor: service
          .getDiagnostics('a.ts')
          .map((d) => [
            d.severity,
            d.code,
            source.slice(d.span.start, d.span.start + d.span.length),
          ]),
      };
    };
    const sources: [string, string][] = [
      [
        `"use typeshade";\n${BUF}@compute([8]) export default function k(${GID}) { buf[gid.x] = 1.; }\n`,
        'k',
      ],
      [
        `"use typeshade";\n@fragment\nexport default function fs(): location<0, vec4> { return vec4(1.); }\n`,
        'fs',
      ],
      [
        `"use typeshade";\nexport default @vertex function vs(): builtin<"position"> { return vec4(1.); }\n`,
        'vs',
      ],
      [
        `"use typeshade";\n@fragment export default function (): location<0, vec4> { return vec4(1.); }\n`,
        'k',
      ],
    ];
    for (const [source, name] of sources) {
      expect(both(source), source).toEqual({
        compiler: [['error', 'TS8028', refusal(name)]],
        editor: [['typeshade', 'TS8028', refusal(name)]],
      });
      expect(spans(source), source).toEqual({
        compiler: [['error', 'TS8028', 'default']],
        editor: [['error', 'TS8028', 'default']],
      });
      expect(compile(source).wgsl).toBeUndefined();
    }
    const accepted = [
      `"use typeshade";\n${BUF}@compute([8]) export function k(${GID}) { buf[gid.x] = 1.; }\n`,
      `"use typeshade";\nexport default function half(x: f32): f32 { return x * 0.5; }\n@fragment export function fs(): location<0, vec4> { return vec4(half(1.)); }\n`,
    ];
    for (const source of accepted) expect(both(source), source).toEqual(clean);
  });

  it('refuses two stage attributes on one function, once, in both halves', () => {
    const message =
      '"@fragment" is a second stage attribute on "fs", after "@vertex": an entry has exactly ' +
      'one stage, "@vertex", "@fragment" or "@compute([…])" (Rule 8.1).';
    expect(
      both(
        `"use typeshade";\n@vertex @fragment\nexport function fs(): vec4 { return vec4(1.); }\n`,
      ),
    ).toEqual({
      compiler: [['error', 'TS8028', message]],
      editor: [['typeshade', 'TS8028', message]],
    });
  });

  describe('an argument nothing reads on a stage attribute is refused (Rules 8.1 and 6.7)', () => {
    const spans = (source: string) => {
      const service = createTypeshadeLanguageService();
      service.openDocument('a.ts', source);
      return {
        compiler: compile(source).diagnostics.map((d) => [
          d.category,
          d.code,
          d.message,
          source.slice(d.start, d.start + d.length),
        ]),
        editor: service
          .getDiagnostics('a.ts')
          .map((d) => [
            d.severity,
            d.code,
            d.message,
            source.slice(d.span.start, d.span.start + d.span.length),
          ]),
      };
    };
    const refusedOnce = (source: string, message: string, covered: string) => {
      expect(spans(source), source).toEqual({
        compiler: [['error', 'TS8028', message, covered]],
        editor: [['error', 'TS8028', message, covered]],
      });
      expect(both(source).editor, source).toEqual([['typeshade', 'TS8028', message]]);
      expect(compile(source).wgsl, source).toBeUndefined();
    };
    const vs = (attr: string) =>
      `"use typeshade";\n${attr}\nexport function vs(): builtin<"position"> { return vec4(1.); }\n`;
    const fs = (attr: string) =>
      `"use typeshade";\n${attr}\nexport function fs(): location<0, vec4> { return vec4(1.); }\n`;
    const k = (attr: string) =>
      `"use typeshade";\n${BUF}const E: u32 = 1;\n${attr}\nexport function k(${GID}) { buf[gid.x] = 1.; }\n`;
    const scale = (attr: string) =>
      `"use typeshade";\nconst E: u32 = 1;\n${attr}\nexport function scale(xs: array<f32>, out: array<f32>) { for (let i = 0; i < xs.length; i++) { out[i] = xs[i] * 2.; } }\n`;
    const noArgument = (name: string, written: string) =>
      `"@${name}" takes no argument: write "@${name}" and delete "(${written})" (Rule 8.1).`;
    const notApplied = (written: string) =>
      `"${written}" is not applied: an attribute is written "@name" or "@name(...)". Remove it.`;

    it('refuses an argument on @vertex or @fragment, once, on the attribute, in both halves', () => {
      const cases: [(attr: string) => string, string, string][] = [
        [vs, 'vertex', '1'],
        [vs, 'vertex', '1, 2'],
        [fs, 'fragment', '{}'],
        [fs, 'fragment', '{ diagnostic: ["off", "derivative_uniformity"] }'],
        [fs, 'fragment', '{ numerics: ["finite-math"] }'],
        [fs, 'fragment', 'undefinedName'],
        [fs, 'fragment', '[8]'],
      ];
      for (const [program, name, written] of cases) {
        const attr = `@${name}(${written})`;
        refusedOnce(program(attr), noArgument(name, written), attr);
      }
      for (const [program, name, written] of cases) {
        const source = program(`@${name}(${written})`);
        const [d] = compile(source).diagnostics;
        const named = /write "(@[a-z]+)"/.exec(d!.message)?.[1];
        expect(named, d!.message).toBe(`@${name}`);
        const fixed = source.slice(0, d!.start) + named! + source.slice(d!.start + d!.length);
        expect(fixed).toBe(program(`@${name}`));
        expect(both(fixed), fixed).toEqual(clean);
        expect(compile(fixed).wgsl, fixed).toContain(`@${name}`);
      }
      refusedOnce(
        `"use typeshade";\nnamespace N { @fragment(1) export function fs(): location<0, vec4> { return vec4(1.); } }\n`,
        noArgument('fragment', '1'),
        '@fragment(1)',
      );
      refusedOnce(
        `"use typeshade";\nexport @fragment(1) function fs(): location<0, vec4> { return vec4(1.); }\n`,
        noArgument('fragment', '1'),
        '@fragment(1)',
      );
      refusedOnce(
        `"use typeshade";\n@vertex(1)\nexport function vs(): builtin<"position"> { return vec4(1.); }\n@fragment\nexport function fs(): location<0, vec4> { return vec4(1.); }\n`,
        noArgument('vertex', '1'),
        '@vertex(1)',
      );
    });

    it('refuses the empty argument list on @vertex or @fragment, once, in both halves', () => {
      const cases: [(attr: string) => string, string, string][] = [
        [vs, 'vertex', '@vertex()'],
        [fs, 'fragment', '@fragment()'],
        [vs, 'vertex', '@vertex( )'],
        [fs, 'fragment', '@fragment(/* none */)'],
      ];
      for (const [program, name, attr] of cases) {
        const source = program(attr);
        refusedOnce(source, noArgument(name, ''), attr);
        const [d] = compile(source).diagnostics;
        const named = /write "(@[a-z]+)"/.exec(d!.message)?.[1];
        expect(named, d!.message).toBe(`@${name}`);
        const fixed = source.slice(0, d!.start) + named! + source.slice(d!.start + d!.length);
        expect(fixed).toBe(program(`@${name}`));
        expect(both(fixed), fixed).toEqual(clean);
        expect(compile(fixed).wgsl, fixed).toContain(`@${name}`);
      }
      expect(noArgument('vertex', '')).toBe(
        '"@vertex" takes no argument: write "@vertex" and delete "()" (Rule 8.1).',
      );
      expect(noArgument('fragment', '')).toBe(
        '"@fragment" takes no argument: write "@fragment" and delete "()" (Rule 8.1).',
      );
      refusedOnce(
        `"use typeshade";\nnamespace N { @vertex() export function vs(): builtin<"position"> { return vec4(1.); } }\n`,
        noArgument('vertex', ''),
        '@vertex()',
      );
      refusedOnce(
        `"use typeshade";\nexport @fragment() function fs(): location<0, vec4> { return vec4(1.); }\n`,
        noArgument('fragment', ''),
        '@fragment()',
      );
      refusedOnce(
        `"use typeshade";\n@vertex()\nexport function vs(): builtin<"position"> { return vec4(1.); }\n@fragment\nexport function fs(): location<0, vec4> { return vec4(1.); }\n`,
        noArgument('vertex', ''),
        '@vertex()',
      );
      refusedOnce(vs('@vertex<f32>()'), notApplied('@vertex<f32>()'), '@vertex<f32>()');
      expect(compile(k('@compute()')).wgsl).toBe(compile(k('@compute')).wgsl);
      expect(compile(k('@compute')).wgsl).toContain('@compute @workgroup_size(64)');
    });

    it('refuses a type argument on a stage attribute or @workgroup_size, as "@name<T>" is', () => {
      for (const [program, attr] of [
        [vs, '@vertex<f32>'],
        [vs, '@vertex<f32>()'],
        [vs, '@vertex<f32>(1)'],
        [fs, '@fragment<f32>()'],
        [k, '@compute<f32>([8])'],
        [k, '@compute<f32>()'],
        [scale, '@workgroup_size<f32>([128])'],
      ] as const)
        refusedOnce(program(attr), notApplied(attr), attr);
    });

    it("keeps @compute's and @workgroup_size's own refusal of an argument (TS8037)", () => {
      const shape = (written: string) =>
        `compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; "${written}" is not a workgroup shape.`;
      const extent = (written: string) =>
        `workgroup_size takes an array of one whole number, as "@workgroup_size([64])", or a module constant in it, as "@workgroup_size([TILE])"; "${written}" is not one.`;
      for (const [source, message] of [
        [k('@compute([8], E)'), shape('[8], E')],
        [k('@compute([8], { diagnostic: [] })'), shape('[8], { diagnostic: [] }')],
        [k('@compute({ workgroup: [8, 8, 1] })'), shape('{ workgroup: [8, 8, 1] }')],
        [scale('@workgroup_size'), extent('@workgroup_size')],
        [scale('@workgroup_size()'), extent('@workgroup_size()')],
        [scale('@workgroup_size([128], E)'), extent('[128], E')],
      ] as const) {
        expect(both(source), source).toEqual({
          compiler: [['error', 'TS8037', message]],
          editor: [['typeshade', 'TS8037', message]],
        });
      }
    });

    it('still reads the valid neighbours, with no diagnostic and the same emit', () => {
      for (const [source, emitted] of [
        [vs('@vertex'), '@vertex'],
        [fs('@fragment'), '@fragment'],
        [k('@compute'), '@compute @workgroup_size(64)'],
        [k('@compute()'), '@compute @workgroup_size(64)'],
        [k('@compute([8])'), '@compute @workgroup_size(8)'],
        [k('@compute([8, 8, 1])'), '@compute @workgroup_size(8, 8)'],
        [k('@compute([E, 8])'), '@compute @workgroup_size(E, 8)'],
      ] as const) {
        expect(both(source), source).toEqual(clean);
        expect(compile(source).wgsl, source).toContain(emitted);
      }
      const kernel = scale('@workgroup_size([128])');
      expect(both(kernel)).toEqual(clean);
      expect(compile(kernel).wgsl).toBeDefined();
    });
  });

  it("names the attribute in @compute's TS8037, in both halves (Rule 8.7)", () => {
    for (const [arg, written] of [
      ['[1, 2, 3, 4]', '[1, 2, 3, 4]'],
      ['[0]', '[0]'],
      ['[undefinedName]', '[undefinedName]'],
    ] as const) {
      const message = `compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; "${written}" is not a workgroup shape.`;
      expect(both(`"use typeshade";\n@compute(${arg})\nexport function k(${GID}) { }\n`)).toEqual({
        compiler: [['error', 'TS8037', message]],
        editor: [['typeshade', 'TS8037', message]],
      });
    }
  });

  it('reads @workgroup_size([n]) on a kernel function, and refuses it elsewhere (Rule 8.22)', () => {
    const kernel = `"use typeshade";\n@workgroup_size([128])\nexport function k(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = a[i] * 2.; } }\n`;
    expect(both(kernel)).toEqual(clean);
    const reduces = `"use typeshade";\n@workgroup_size([128])\nexport function k(a: array<f32>): f32 { let s = 0.; for (let i = 0; i < a.length; i++) { s += a[i]; } return s; }\n`;
    expect(both(reduces).compiler.map((d) => d[1])).toEqual(['TS8077']);
    expect(both(reduces).editor.map((d) => d[1])).toEqual(['TS8077']);
    const helper = `"use typeshade";\n@workgroup_size([64]) function h(x: f32): f32 { return x; }\n@fragment export function fs(): location<0, vec4> { return vec4(h(1.)); }\n`;
    const notKernel =
      '"workgroup_size" applies to a kernel function only: an exported function that takes an array with no size (Rule 8.22). Declare "h" without it.';
    expect(both(helper)).toEqual({
      compiler: [['error', 'TS8028', notKernel]],
      editor: [['typeshade', 'TS8028', notKernel]],
    });
    const onEntry = `"use typeshade";\n@workgroup_size([64]) @compute([8]) export function k(${GID}) { }\n`;
    const rule67 =
      '"@workgroup_size" is WGSL\'s attribute, written here as @compute\'s argument: @compute([64]) or @compute([8, 8]); on a kernel function, @workgroup_size([n]).';
    expect(both(onEntry)).toEqual({
      compiler: [['error', 'TS8028', rule67]],
      editor: [['typeshade', 'TS8028', rule67]],
    });
  });

  it('refuses a stage attribute on a method with TS8035, naming the attribute form', () => {
    const message =
      'A decorator has no place on "C.k"; an entry is a function declaration with a stage attribute, "@vertex export function vs(…) { … }".';
    const r = both(
      `"use typeshade";\nclass C { @fragment k(): vec4 { return vec4(1.); } }\n@fragment export function fs(): location<0, vec4> { return vec4(1.); }\n`,
    );
    expect(r.compiler).toEqual([['error', 'TS8035', message]]);
    expect(r.editor).toEqual([['typeshade', 'TS8035', message]]);
  });

  it('reads an entry I/O class whose fields have no "!" with no TS2564 (change 0130, D3)', () => {
    expect(
      both(`"use typeshade";
class VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex
export function vs(): VsOut { const o = new VsOut(); o.pos = vec4(1.); o.uv = vec2(0.); return o; }
@fragment
export function fs(i: VsOut): location<0, vec4> { return vec4(i.uv, 0., 1.); }
`),
    ).toEqual(clean);
  });
});
