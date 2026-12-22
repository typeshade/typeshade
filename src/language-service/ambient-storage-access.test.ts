// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { SHADE_DTS, STORAGE_BUFFER_ACCESS } from './ambient.js';
import { ambientService } from './ambient-fixtures.js';

describe('a storage array is writable in the editor, as it is in the compiler', () => {
  const kernel = (body: string): string =>
    '"use typeshade"\n' +
    'declare const out: storage<array<f32>, "read_write">\n' +
    '@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {\n' +
    `  ${body}\n` +
    '}\n';

  it('out[gid.x] = value reports no TS2542, and nothing else either', () => {
    const service = ambientService();
    service.openDocument('a.ts', kernel('out[gid.x] = 1.'));
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.filter((d) => d.source === 'typescript' && d.code === 2542)).toEqual([]);
    expect(diagnostics.map((d) => `${d.source} ${d.code}: ${d.message}`)).toEqual([]);
  });

  it('keeps length read-only, so the change reaches the index signature only', () => {
    const service = ambientService();
    service.openDocument('a.ts', kernel('out.length = 2'));
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.some((d) => d.source === 'typescript' && d.code === 2540)).toBe(true);
  });
});

describe("a storage binding's access mode reaches the editor", () => {
  const program = (head: string, body: string): string =>
    `"use typeshade"
interface Item { p: vec2; q: f32 }
interface Bundle { w: array<f32, 4>; n: f32 }
${head}
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  ${body}
}
`;

  const typescriptDiagnostics = (head: string, body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', program(head, body));
    return service
      .getDiagnostics('a.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => `${d.code}: ${d.message}`);
  };

  const READ = 'declare const src: storage<array<f32>, "read">';
  const WRITE = 'declare const dst: storage<array<f32>, "read_write">';

  it('src[0] = 1. on a read binding reports TS2542', () => {
    const got = typescriptDiagnostics(READ, 'src[0] = 1.');
    expect(
      got.some((d) => d.startsWith('2542: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('src[gid.x] += 1. on a read binding reports TS2542 too', () => {
    const got = typescriptDiagnostics(READ, 'src[gid.x] += 1.');
    expect(
      got.some((d) => d.startsWith('2542: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('dst[0] = 1. on a storage<T, "read_write"> binding reports nothing', () => {
    expect(typescriptDiagnostics(WRITE, 'dst[0] = 1.')).toEqual([]);
  });

  it('a read binding still READS clean, which is what the view must not cost', () => {
    expect(
      typescriptDiagnostics(
        `${READ}
${WRITE}`,
        'dst[gid.x] = src[gid.x] + f32(src.length)',
      ),
    ).toEqual([]);
  });

  it('a field write through a uniform binding reports TS2540', () => {
    const got = typescriptDiagnostics('declare const u: uniform<Item>', 'u.q = 1.');
    expect(
      got.some((d) => d.startsWith('2540: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('keeps length read-only on both modes', () => {
    for (const [head, name] of [
      [READ, 'src'],
      [WRITE, 'dst'],
    ] as const) {
      const got = typescriptDiagnostics(head, `${name}.length = 2`);
      expect(
        got.some((d) => d.startsWith('2540: ')),
        `${head} => ${got.join('; ')}`,
      ).toBe(true);
    }
  });

  it('keeps the view deep: b.w[0] = 1. and xs[0].q = 1. on a read binding both report', () => {
    const bundle = typescriptDiagnostics('declare const b: storage<Bundle, "read">', 'b.w[0] = 1.');
    expect(
      bundle.some((d) => d.startsWith('2542: ')),
      bundle.join('; '),
    ).toBe(true);
    const items = typescriptDiagnostics('declare const x: storage<Item[], "read">', 'x[0].q = 1.');
    expect(
      items.some((d) => d.startsWith('2540: ')),
      items.join('; '),
    ).toBe(true);
  });

  it('a read_write binding is writable all the way down as well', () => {
    expect(
      typescriptDiagnostics('declare const b: storage<Bundle, "read_write">', 'b.w[0] = 1.'),
    ).toEqual([]);
    expect(
      typescriptDiagnostics('declare const xs: storage<array<Item>, "read_write">', 'xs[0].q = 1.'),
    ).toEqual([]);
  });

  it('passes the brand through, so a read view is still assignable to its own type', () => {
    expect(
      typescriptDiagnostics(
        `declare const xs: storage<array<Item>>
${WRITE}`,
        `const it: Item = xs[0]
  dst[gid.x] = length(it.p) + it.q`,
      ),
    ).toEqual([]);
  });

  it('refuses an access word outside the two with TS2344', () => {
    const got = typescriptDiagnostics(
      'declare const bad: storage<array<f32>, "write">',
      'bad[0] = 1.',
    );
    expect(
      got.some((d) => d.startsWith('2344: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('refuses a second type argument on a uniform with TS2314', () => {
    const got = typescriptDiagnostics('declare const cam: uniform<Item, "read">', 'cam.q');
    expect(
      got.some((d) => d.startsWith('2314: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('keeps a class-typed read binding callable, and its fields read-only', () => {
    const head = `class Camera {
  view: vec4 = vec4(0.)
  fov: f32 = 1.
  scaled(k: f32): f32 { return this.fov * k }
}
declare const cam: storage<Camera, "read">
${WRITE}`;
    expect(typescriptDiagnostics(head, 'dst[gid.x] = cam.scaled(2.)')).toEqual([]);
    const write = typescriptDiagnostics(head, 'cam.fov = 1.');
    expect(
      write.some((d) => d.startsWith('2540: ')),
      write.join('; '),
    ).toBe(true);
  });

  it('leaves a local array alone', () => {
    expect(
      typescriptDiagnostics(
        WRITE,
        `const xs: array<f32, 3> = array<f32, 3>(1., 2., 3.)
  xs[0] = 4.
  dst[gid.x] = xs[0]`,
      ),
    ).toEqual([]);
  });
});

describe('the two access words are one list', () => {
  const binding = (access: string): string =>
    `"use typeshade"
declare const dst: storage<array<f32>, ${access}>
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  dst[gid.x] = 1.
}
`;

  const diagnosticsOf = (source: string): string[] => {
    const service = ambientService();
    service.openDocument('access.ts', source);
    return service
      .getDiagnostics('access.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => `${d.code}: ${d.message}`);
  };

  it("generates the library's union from the compiler's array", () => {
    expect(SHADE_DTS).toContain(
      `type StorageBufferAccess = ${STORAGE_BUFFER_ACCESS.map((w) => `'${w}'`).join(' | ')}`,
    );
  });

  it('accepts every word in the array', () => {
    for (const word of STORAGE_BUFFER_ACCESS) {
      const got = diagnosticsOf(binding(`"${word}"`));
      expect(
        got.filter((d) => d.startsWith('2344: ')),
        `${word} => ${got.join('; ')}`,
      ).toEqual([]);
    }
  });

  it('refuses a word outside it, against the union by name', () => {
    const got = diagnosticsOf(binding('"write_only"'));
    expect(
      got.some((d) => d.startsWith('2344: ')),
      got.join('; '),
    ).toBe(true);
    expect(got.join('; ')).toContain("'StorageBufferAccess'");
  });
});
