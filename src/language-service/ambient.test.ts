// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { analyzeSourceFile, createTypeshadeLanguageServiceWith } from './service.js';
import { TypeshadeHost, AMBIENT_LIB_URI } from './host.js';
import {
  ATTRIBUTE_NAMES,
  SHADE_DTS,
  STORAGE_BUFFER_ACCESS,
  WGSL_BUILTIN_NAMES,
} from './ambient.js';
import { exampleFile, SHADE_FILES } from '../../examples/_example-file.js';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSource } from '../compiler/ts/source-file.js';

const ambientService = () =>
  createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge: false });

const HERE = dirname(fileURLToPath(import.meta.url));
const SOT_FILE = join(HERE, '..', 'core', 'sot.ts');
const FUNCTION_FILE = join(HERE, '..', 'compiler', 'ts', 'lower', 'function.ts');
const STRUCTS_FILE = join(HERE, '..', 'compiler', 'ts', 'structs.ts');
const BUILTIN_CHECK_FILE = join(HERE, '..', 'compiler', 'ts', 'builtin-check.ts');

const SHADE_EXAMPLES = [...SHADE_FILES.entries()]
  .filter(([, f]) => !/^(?:hosts|path)\//.test(f))
  .map(([id]) => `${id}.shade.ts`)
  .sort();

const REQUIRED_EXAMPLES = [
  'compute-reduction-twin.shade.ts',
  'hello-camera.shade.ts',
  'hello-uniform-struct.shade.ts',
  'hello-uniform.shade.ts',
  'hello-vsin.shade.ts',
  'hello-vsout.shade.ts',
  'hello.shade.ts',
];

const EXPECTED_WARNINGS: Readonly<Record<string, readonly string[]>> = {
  'loop-on-cpu.shade.ts': [
    'typeshade TS8070: This loop runs on the CPU because it is an open loop',
    'typeshade TS8070: This loop runs on the CPU because line 23 returns from inside it',
    'typeshade TS8070: This loop runs on the CPU because line 34 writes "nearest"',
    'typeshade TS8070: This loop runs on the CPU because line 43 reads "out[i - 1]"',
    'typeshade TS8070: This loop runs on the CPU because line 50 calls "tally"',
    'typeshade TS8070: This loop runs on the CPU because line 57 calls console.log',
  ],
};

describe('SHADE_DTS: every .shade.ts example produces zero diagnostics', () => {
  it('reads a corpus that still holds every example this suite was built on', () => {
    for (const name of REQUIRED_EXAMPLES) {
      expect(SHADE_EXAMPLES, `${name} is missing from the examples corpus`).toContain(name);
    }
  });

  const readExample = (name: string): string | undefined => {
    try {
      return readFileSync(join(dirname(exampleFile('imported-noise')), name), 'utf8');
    } catch {
      return undefined;
    }
  };
  for (const name of SHADE_EXAMPLES) {
    it(`${name}: zero TypeScript diagnostics and zero TypeShade diagnostics`, () => {
      const text = readFileSync(exampleFile(name.replace('.shade.ts', '')), 'utf8');
      const service = createTypeshadeLanguageServiceWith(
        { readDocument: readExample },
        analyzeSourceFile,
        { merge: false },
      );
      service.openDocument(name, text);
      const diagnostics = service.getDiagnostics(name);
      const expected = EXPECTED_WARNINGS[name] ?? [];
      const got = diagnostics.map((d) => `${d.source} ${d.code}: ${d.message}`);
      expect(
        got.length,
        `${name} should compile clean under the ambient lib: ${got.join('; ')}`,
      ).toBe(expected.length);
      expected.forEach((start, i) => expect(got[i]).toContain(start));
    });
  }
});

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

describe("the library's prose says what its types do", () => {
  it('no longer calls a uniform or a read storage binding transparent', () => {
    expect(SHADE_DTS).not.toContain('Transparent for the same reason as `uniform<T>`');
    expect(SHADE_DTS).not.toContain('Transparent like `storage<T>`');
  });

  it('says what each wrapper resolves to now', () => {
    expect(SHADE_DTS).toContain('TRANSPARENT, which `uniform<T>` no longer is');
    expect(SHADE_DTS).toContain('TRANSPARENT, which `storage<T>` no longer is');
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

describe('a list initializes an array in the editor, as it does in the compiler', () => {
  const helper = (body: string): string =>
    '"use typeshade"\n' + 'export function f(): f32 {\n' + `  ${body}\n` + '  return xs[0]\n}\n';

  it('reports nothing on a list of the declared size', () => {
    const service = ambientService();
    service.openDocument('a.ts', helper('const xs: array<f32, 3> = [1., 2., 3.]'));
    expect(
      service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    ).toEqual([]);
  });

  it('still reports a list of the wrong size, which is what `length: N` buys', () => {
    const service = ambientService();
    service.openDocument('a.ts', helper('const xs: array<f32, 3> = [1., 2.]'));
    expect(
      service.getDiagnostics('a.ts').some((d) => d.source === 'typescript' && d.code === 2322),
    ).toBe(true);
  });
});

describe('a vector product used as a vector is clean in the editor (issue #43)', () => {
  const uniformStructFragment =
    '"use typeshade"\n' +
    'class Uniforms {\n' +
    '  tint: vec4\n' +
    '  gain: f32\n' +
    '}\n' +
    'declare const u: uniform<Uniforms>\n' +
    'interface VsOut {\n' +
    '  pos: builtin<"position">\n' +
    '  uv: location<0, vec2>\n' +
    '}\n' +
    '@fragment export function fs(vo: VsOut): vec4 {\n' +
    '  return vec4(u.tint.rgb * (vo.uv.y * u.gain), u.tint.a)\n' +
    '}\n';

  it('hello-uniform-struct.shade.ts (#18) without its annotated local has zero diagnostics', () => {
    const service = ambientService();
    service.openDocument('a.ts', uniformStructFragment);
    expect(
      service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    ).toEqual([]);
  });
});

describe('AMBIENT_LIB_URI: the bundled shade.d.ts itself must type-check cleanly', () => {
  it('produces zero TypeScript diagnostics against its own compiler options', () => {
    const host = new TypeshadeHost();
    host.openDocument('a.ts', '"use typeshade"\nexport function f(): void {}\n');
    const ls = ts.createLanguageService(host, ts.createDocumentRegistry());
    const diagnostics = [
      ...ls.getSyntacticDiagnostics(AMBIENT_LIB_URI),
      ...ls.getSemanticDiagnostics(AMBIENT_LIB_URI),
    ];
    expect(diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual(
      [],
    );
  });

  it('actually type-checks vector arguments (a vec2 does not satisfy a vec4 parameter)', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\n' +
      'function g(a: vec4): void {}\n' +
      'export function f(): void {\n' +
      '  g(vec2(1, 2))\n' +
      '}\n';
    service.openDocument('a.ts', source);
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.some((d) => d.source === 'typescript' && d.code === 2345)).toBe(true);
  });

  it('actually type-checks member access on a vector (no member named "nope")', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\n' + 'export function f(a: vec4): f32 {\n' + '  return a.nope\n' + '}\n';
    service.openDocument('a.ts', source);
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.some((d) => d.source === 'typescript' && d.code === 2339)).toBe(true);
  });
});

describe('scalar brands: an f32/u32/... annotation never false-positives on a plain number', () => {
  it('an f32 helper function with an f32 parameter and return has zero diagnostics', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\n' +
      'export function h(a: f32, b: f32): f32 {\n' +
      '  return a * b\n' +
      '}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('a bare float literal returned from an f32-annotated function has zero diagnostics', () => {
    const service = ambientService();
    const source = '"use typeshade"\nexport function h(a: f32): f32 {\n  return a + 1.\n}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('an f32-typed local initialized from a float literal has zero diagnostics', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\nexport function h(): f32 {\n  let t: f32 = 1.0\n  return t\n}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('dot(...), typed number in the ambient lib, satisfies an f32 return with zero diagnostics', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\nexport function h(a: vec4, b: vec4): f32 {\n  return dot(a, b)\n}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });
});

describe('vector-with-scalar math shapes: exactly the ones both backends accept', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };
  const reports = (body: string): boolean =>
    diagnosticsOf(body).some(
      (d) => d.startsWith('typescript 2345') || d.startsWith('typescript 2769'),
    );

  describe('mix(vecN, vecN, scalar) is clean, for every f32 arity', () => {
    for (const [type, ctor] of [
      ['vec2', 'vec2(1., 2.)'],
      ['vec3', 'vec3(1., 2., 3.)'],
      ['vec4', 'vec4(1., 2., 3., 4.)'],
    ]) {
      it(`${type} endpoints with an f32 blend factor`, () => {
        expect(
          diagnosticsOf(
            `export function f(a: ${type}, b: ${type}, t: f32): ${type} {\n  return mix(a, b, t)\n}`,
          ),
        ).toEqual([]);
      });
      it(`${type} endpoints with a literal blend factor`, () => {
        expect(
          diagnosticsOf(
            `export function f(a: ${type}, b: ${type}): ${type} {\n  return mix(a, b, 0.5)\n}`,
          ),
        ).toEqual([]);
      });
      it(`${type} constructors with a computed blend factor`, () => {
        expect(
          diagnosticsOf(
            `export function f(t: f32): ${type} {\n  return mix(${ctor}, ${ctor}, t * 0.5 + 0.5)\n}`,
          ),
        ).toEqual([]);
      });
    }

    it('a swizzle pair from a uniform struct with a uniform-driven t', () => {
      expect(
        diagnosticsOf(
          'class U {\n  top: vec4\n  bottom: vec4\n  mix_bias: f32\n}\n' +
            'declare const u: uniform<U>\n' +
            'export function f(uv: vec2): vec4 {\n' +
            '  const t = uv.y + u.mix_bias\n' +
            '  return vec4(mix(u.bottom.rgb, u.top.rgb, t), 1.)\n' +
            '}',
        ),
      ).toEqual([]);
    });

    it('keeps the same-shape form: mix(vecN, vecN, vecN) and mix(f32, f32, f32)', () => {
      expect(
        diagnosticsOf(
          'export function f(a: vec3, b: vec3, t: vec3): vec3 {\n  return mix(a, b, t)\n}',
        ),
      ).toEqual([]);
      expect(
        diagnosticsOf('export function f(a: f32, b: f32, t: f32): f32 {\n  return mix(a, b, t)\n}'),
      ).toEqual([]);
      expect(
        diagnosticsOf(
          'export function f(a: vec3i, b: vec3i, t: vec3i): vec3i {\n  return mix(a, b, t)\n}',
        ),
      ).toEqual(['typeshade TS8036: mix takes an f32, or a vector of them; got vec3i.']);
    });
  });

  describe('a literal beside an f32 no longer settles T to the literal type', () => {
    it('smoothstep(0.3, 0.55, h) on an f32 h', () => {
      expect(
        diagnosticsOf('export function f(h: f32): f32 {\n  return smoothstep(0.3, 0.55, h)\n}'),
      ).toEqual([]);
    });
    it('step(horizon, y) on a literal-typed const', () => {
      expect(
        diagnosticsOf(
          'export function f(y: f32): f32 {\n  const horizon = 0.58\n  return step(horizon, y)\n}',
        ),
      ).toEqual([]);
    });
    it('max(0.3, h) on an f32 h', () => {
      expect(diagnosticsOf('export function f(h: f32): f32 {\n  return max(0.3, h)\n}')).toEqual(
        [],
      );
    });
    it('the same call nested in mix, which is how the twins write it', () => {
      expect(
        diagnosticsOf(
          'export function f(a: vec3, b: vec3, h: f32): vec3 {\n  return mix(a, b, smoothstep(0.3, 0.55, h))\n}',
        ),
      ).toEqual([]);
    });
  });

  describe('every shape a GPU compiler rejects still reports', () => {
    const rejectedByTint: Readonly<Record<string, string>> = {
      'clamp(vec3, f32, f32)':
        'export function f(a: vec3, lo: f32, hi: f32): vec3 {\n  return clamp(a, lo, hi)\n}',
      'step(vec3, f32)': 'export function f(a: vec3, s: f32): vec3 {\n  return step(a, s)\n}',
      'mix(vec3i, vec3i, i32)':
        'export function f(a: vec3i, b: vec3i, t: i32): vec3i {\n  return mix(a, b, t)\n}',
      'mix(vec3u, vec3u, u32)':
        'export function f(a: vec3u, b: vec3u, t: u32): vec3u {\n  return mix(a, b, t)\n}',
    };
    for (const [name, body] of Object.entries(rejectedByTint)) {
      it(`${name}: reported, because Tint reports it too`, () => {
        expect(reports(body), body).toBe(true);
      });
    }

    const wrongShape: Readonly<Record<string, string>> = {
      'dot(vec3, vec2)': 'export function f(a: vec3, b: vec2): f32 {\n  return dot(a, b)\n}',
      'mix(vec3, vec2, f32)':
        'export function f(a: vec3, b: vec2, t: f32): vec3 {\n  return mix(a, b, t)\n}',
      'mix(vec3, vec3, vec2)':
        'export function f(a: vec3, b: vec3, t: vec2): vec3 {\n  return mix(a, b, t)\n}',
      'mix(vec2, vec2, vec3)':
        'export function f(a: vec2, b: vec2, t: vec3): vec2 {\n  return mix(a, b, t)\n}',
      'mix(f32, vec3, f32): a scalar where a vector is required':
        'export function f(a: f32, b: vec3, t: f32): vec3 {\n  return mix(a, b, t)\n}',
      'mix(vec3, vec3i, f32): same arity, different element kind':
        'export function f(a: vec3, b: vec3i, t: f32): vec3 {\n  return mix(a, b, t)\n}',
    };
    for (const [name, body] of Object.entries(wrongShape)) {
      it(`${name}: reported`, () => {
        expect(reports(body), body).toBe(true);
      });
    }
  });
});

describe('the ambient texture declarations match what the compiler lowers', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };
  const FS = (decls: string, body: string): string =>
    `${decls}\n@fragment export function fs(): vec4 {\n${body}\n}`;

  it('accepts an unsigned coordinate on textureLoad and textureStore', () => {
    expect(
      diagnosticsOf(
        FS('declare const t: texture_2d<f32>', '  return textureLoad(t, vec2u(u32(0), u32(0)), 0)'),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const d: texture_storage_2d<"rgba8unorm", "write">',
          '  textureStore(d, vec2u(u32(0), u32(0)), vec4(1., 0., 0., 1.))\n  return vec4(1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS('declare const t: texture_2d<f32>', '  return textureLoad(t, vec2i(0, 0), 0)'),
      ),
    ).toEqual([]);
  });

  it('constrains the element of every sampled texture type', () => {
    expect(
      diagnosticsOf(FS('declare const t: texture_2d<bool>', '  return vec4(0., 0., 0., 1.)')).some(
        (d) => d.startsWith('typescript 2344'),
      ),
    ).toBe(true);
    for (const elem of ['f32', 'i32', 'u32']) {
      expect(
        diagnosticsOf(
          FS(
            `declare const t: texture_2d<${elem}>`,
            '  const v = textureLoad(t, vec2i(0, 0), 0)\n  return vec4(f32(v.x), 0., 0., 1.)',
          ),
        ),
        elem,
      ).toEqual([]);
    }
  });

  it('types textureLoad by the element, as the compiler does', () => {
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<u32>',
          '  const v: vec4u = textureLoad(t, vec2i(0, 0), 0)\n  return vec4(f32(v.x), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<i32>',
          '  const v: vec4i = textureLoad(t, vec2i(0, 0), 0)\n  return vec4(f32(v.x), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<u32>',
          '  const v: vec4 = textureLoad(t, vec2i(0, 0), 0)\n  return v',
        ),
      ),
    ).not.toEqual([]);
  });

  it('declares the level query and the storage layer count the compiler now takes', () => {
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<f32>',
          '  const d = textureDimensions(t, 0)\n  return vec4(f32(d.x), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const a: texture_storage_2d_array<"r32float", "read">',
          '  return vec4(f32(textureNumLayers(a)), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
  });

  it('admits bgra8unorm at write and refuses it at the other two, as a device does', () => {
    expect(
      diagnosticsOf(
        FS(
          'declare const dst: texture_storage_2d<"bgra8unorm", "write">',
          '  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))\n  return vec4(0.)',
        ),
      ),
    ).toEqual([]);
    for (const access of ['read', 'read_write']) {
      expect(
        diagnosticsOf(
          FS(
            `declare const dst: texture_storage_2d<"bgra8unorm", "${access}">`,
            '  const v: vec4 = textureLoad(dst, vec2i(0, 0))\n  return v',
          ),
        ),
      ).not.toEqual([]);
    }
    expect(
      diagnosticsOf(
        FS(
          'declare const src: texture_storage_2d<"rgba8unorm", "read">',
          '  const v: vec4 = textureLoad(src, vec2i(0, 0))\n  return v',
        ),
      ),
    ).toEqual([]);
  });
});

describe('every texture shape a GPU compiler rejects is reported in the editor', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };
  const VS_HEAD = 'interface Clip { pos: builtin<"position"> }\n@vertex\n';

  const rejectedByTint: Readonly<
    Record<string, { readonly src: string; readonly from: readonly string[] }>
  > = {
    'textureSample(texture_cube_array) in a vertex entry': {
      from: ['typeshade TS8099'],
      src: `declare const envs: texture_cube_array<f32>
declare const smp: sampler
${VS_HEAD}export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: textureSample(envs, smp, vec3(0., 0., 1.), 0) }
}`,
    },
    'textureStore in a vertex entry': {
      from: ['typeshade TS8099'],
      src: `declare const dst: texture_storage_2d<"rgba8unorm", "write">
${VS_HEAD}export function vs(i: builtin<"vertex_index">): Clip {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))
  return { pos: vec4(0., 0., 0., 1.) }
}`,
    },
    'textureSampleLevel with an i32 level': {
      from: ['typeshade TS8041'],
      src: `declare const t: texture_2d<f32>
declare const s: sampler
@fragment export function fs(p: builtin<"position">): vec4 {
  const l: i32 = 2
  return textureSampleLevel(t, s, p.xy, l)
}`,
    },
    'textureLoad with a vec3 coordinate on a 2d storage texture': {
      from: ['typescript 2345', 'typeshade TS8041'],
      src: `declare const src: texture_storage_2d<"r32float", "read">
declare const out: storage<array<vec4>, "read_write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = textureLoad(src, vec3i(0, 0, 0))
}`,
    },
    'textureSampleCompare with an i32 depth_ref': {
      from: ['typeshade TS8041'],
      src: `declare const sh: texture_depth_2d
declare const cs2: sampler_comparison
@fragment export function fs(p: builtin<"position">): vec4 {
  const r: i32 = 1
  return vec4(textureSampleCompare(sh, cs2, p.xy, r))
}`,
    },
    'atomicAdd in a vertex entry': {
      from: ['typeshade TS8099'],
      src: `declare const total: storage<atomic<u32>, "read_write">
${VS_HEAD}export function vs(i: builtin<"vertex_index">): Clip {
  const n = atomicAdd(total, 1)
  return { pos: vec4(f32(n), 0., 0., 1.) }
}`,
    },
  };
  for (const [name, row] of Object.entries(rejectedByTint)) {
    it(`${name}: reported, because Tint reports it too`, () => {
      const got = diagnosticsOf(row.src);
      for (const prefix of row.from) {
        expect(
          got.some((d) => d.startsWith(prefix)),
          `${prefix} should answer:\n${row.src}\ngot: ${JSON.stringify(got)}`,
        ).toBe(true);
      }
    });
  }

  it('a literal layer on a storage array texture stays clean, in both layers', () => {
    expect(
      diagnosticsOf(`declare const dstArr: texture_storage_2d_array<"rgba8unorm", "write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dstArr, vec2i(0, 0), 0, vec4(1., 0., 0., 1.))
}`),
    ).toEqual([]);
  });
});

describe('vector arithmetic in a later argument stays clean (the callee-span TS2769)', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };

  it('max(a, b * 2.) with two vec3, the shape that measured this', () => {
    expect(
      diagnosticsOf('export function f(a: vec3, b: vec3): vec3 {\n  return max(a, b * 2.)\n}'),
    ).toEqual([]);
  });

  it('clamp(a, b * 2., c): arithmetic in the middle of three arguments', () => {
    expect(
      diagnosticsOf(
        'export function f(a: vec3, b: vec3, c: vec3): vec3 {\n  return clamp(a, b * 2., c)\n}',
      ),
    ).toEqual([]);
  });

  it('smoothstep(a, b, c * 2.): arithmetic in the last argument', () => {
    expect(
      diagnosticsOf(
        'export function f(a: vec3, b: vec3, c: vec3): vec3 {\n  return smoothstep(a, b, c * 2.)\n}',
      ),
    ).toEqual([]);
  });

  it('max(a, b * 2.) with a vec2 b still reports, so the span is not a licence', () => {
    expect(
      diagnosticsOf('export function f(a: vec3, b: vec2): vec3 {\n  return max(a, b * 2.)\n}'),
    ).not.toEqual([]);
  });

  const SAME_SHAPE_ARITY: Readonly<Record<string, number>> = {
    min: 2,
    max: 2,
    step: 2,
    mod: 2,
    atan2: 2,
    clamp: 3,
    smoothstep: 3,
    mix: 3,
    dot: 2,
    distance: 2,
    cross: 2,
    normalize: 1,
    abs: 1,
    sqrt: 1,
    floor: 1,
    fract: 1,
  };
  const SCALAR_RESULT: ReadonlySet<string> = new Set(['dot', 'distance']);

  it('every same-shape all-vector call is clean with arithmetic in any argument', () => {
    const reported: string[] = [];
    let calls = 0;
    for (const [name, arity] of Object.entries(SAME_SHAPE_ARITY)) {
      for (const vec of name === 'cross' ? ['vec3'] : ['vec2', 'vec3', 'vec4']) {
        for (let k = 0; k < arity; k++) {
          const params = Array.from({ length: arity }, (_, i) => `p${i}: ${vec}`).join(', ');
          const args = Array.from({ length: arity }, (_, i) =>
            i === k ? `p${i} * 2.` : `p${i}`,
          ).join(', ');
          const result = SCALAR_RESULT.has(name) ? 'f32' : vec;
          const body = `export function f(${params}): ${result} {\n  return ${name}(${args})\n}`;
          calls++;
          const diagnostics = diagnosticsOf(body);
          if (diagnostics.length > 0) reported.push(`${name}(${vec}) at ${k}: ${diagnostics[0]}`);
        }
      }
    }
    expect(calls).toBe(86);
    expect(reported).toEqual([]);
  });
});

describe('mix blend factors the GPU compilers refuse (#57)', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };

  const factor = (t: string): string =>
    `typeshade TS8036: mix takes this argument as vec3, the first argument's type, or as a scalar f32; got ${t}.`;
  const reported: Readonly<Record<string, readonly [string, readonly string[]]>> = {
    'mix(vec3, vec3, i32)': [
      'export function f(a: vec3, b: vec3, t: i32): vec3 {\n  return mix(a, b, t)\n}',
      [factor('i32')],
    ],
    'mix(vec3, vec3, u32)': [
      'export function f(a: vec3, b: vec3, t: u32): vec3 {\n  return mix(a, b, t)\n}',
      [factor('u32')],
    ],
    'mix(vec3, vec3, f64)': [
      'export function f(a: vec3, b: vec3, t: f64): vec3 {\n  return mix(a, b, t)\n}',
      [factor('f64')],
    ],
    'mix(vec3, vec3, vec2 * f32)': [
      'export function f(a: vec3, b: vec3, c: vec2): vec3 {\n  return mix(a, b, c * 2.)\n}',
      [factor('vec2')],
    ],
  };
  for (const [name, [body, expected]] of Object.entries(reported)) {
    it(`${name}: TS8036 on the factor`, () => {
      expect(diagnosticsOf(body)).toEqual(expected);
    });
  }
});

describe('mix on f64 vectors: declared, and it emits', () => {
  for (const [type, ctor] of [
    ['vec2f64', 'df64_v2_mix'],
    ['vec3f64', 'df64_v3_mix'],
    ['vec4f64', 'df64_v4_mix'],
  ]) {
    it(`mix(${type}, ${type}, f32) is clean and emits ${ctor}`, () => {
      const service = ambientService();
      service.openDocument(
        'a.ts',
        '"use typeshade"\n' +
          `export function blend(a: ${type}, b: ${type}, t: f32): ${type} {\n` +
          '  return mix(a, b, t)\n' +
          '}\n',
      );
      expect(
        service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
      ).toEqual([]);
      const output = service.getCompiledOutput('a.ts', 'wgsl');
      expect(output?.diagnostics).toEqual([]);
      expect(output?.text ?? '').toContain(ctor);
    });
  }
});

describe('WGSL_BUILTIN_NAMES stays in sync with core/sot.ts#WgslBuiltinName', () => {
  it('matches the type alias exactly', () => {
    const text = readFileSync(SOT_FILE, 'utf8');
    const sf = ts.createSourceFile(SOT_FILE, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    let names: string[] | undefined;
    sf.forEachChild((node) => {
      if (ts.isTypeAliasDeclaration(node) && node.name.text === 'WgslBuiltinName') {
        const type = node.type;
        if (ts.isUnionTypeNode(type)) {
          names = type.types.map((member) => {
            if (ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal)) {
              return member.literal.text;
            }
            throw new Error('WgslBuiltinName member is not a string literal');
          });
        }
      }
    });
    expect(names, 'WgslBuiltinName type alias not found in core/sot.ts').toBeDefined();
    expect([...WGSL_BUILTIN_NAMES].sort()).toEqual([...names!].sort());
  });
});

describe('ATTRIBUTE_NAMES matches what lower/function.ts and structs.ts actually parse', () => {
  it('every listed name is checked for by the two decorator readers', () => {
    const fn = readFileSync(FUNCTION_FILE, 'utf8');
    const structs = readFileSync(STRUCTS_FILE, 'utf8');
    const builtinCheck = readFileSync(BUILTIN_CHECK_FILE, 'utf8');
    const combined = fn + structs + builtinCheck;
    for (const name of ATTRIBUTE_NAMES) {
      expect(combined, `${name} should be a literal this pipeline checks for`).toContain(
        `'${name}'`,
      );
    }
  });

  it('does not list a name the compiler does not implement (align/size/ignore)', () => {
    const fn = readFileSync(FUNCTION_FILE, 'utf8');
    const structs = readFileSync(STRUCTS_FILE, 'utf8');
    for (const name of ['align', 'size', 'ignore']) {
      expect(ATTRIBUTE_NAMES, `${name} is not implemented by the compiler`).not.toContain(name);
    }
    expect(structs, '@interpolate is read by the struct collector now').toContain(
      'interpolateDecoratorArg',
    );
    expect(fn + structs).not.toContain("'ignore'");
  });
});

describe('every texture program a GPU compiler rejects reaches the editor', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };

  const FRAGMENT_TAIL = `interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}`;

  const reported: Readonly<Record<string, string>> = {
    'textureSample on a cube array in a vertex entry': `declare const envs: texture_cube_array<f32>
declare const smp: sampler
${FRAGMENT_TAIL}
@vertex export function vs(i: builtin<"vertex_index">): V {
  const c = textureSample(envs, smp, vec3(0., 0., 1.), 0)
  return { pos: c, uv: vec2(0., 0.) }
}`,
    'textureStore in a vertex entry': `declare const dst: texture_storage_2d<"rgba8unorm", "write">
${FRAGMENT_TAIL}
@vertex export function vs(i: builtin<"vertex_index">): V {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) }
}`,
    'a fractional layer on a storage array': `declare const dst: texture_storage_2d_array<"rgba8unorm", "write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), 1.5, vec4(1., 0., 0., 1.))
}`,
    'a three-wide coordinate on a 2d storage texture': `declare const acc: texture_storage_2d<"r32float", "read_write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const v = textureLoad(acc, vec3i(0, 0, 0))
  textureStore(acc, vec2i(0, 0), v)
}`,
  };

  for (const [name, body] of Object.entries(reported)) {
    it(`${name}: reported, because Tint reports it too`, () => {
      expect(diagnosticsOf(body), body).not.toEqual([]);
    });
  }

  const SCALAR_HEAD = `interface U {
  lvl: i32;
  dref: i32;
}
declare const u: uniform<U>
declare const atlas: texture_2d<f32>
declare const shadowMap: texture_depth_2d
declare const cmp: sampler_comparison
declare const smp: sampler
${FRAGMENT_TAIL}`;

  const nowReported: Readonly<Record<string, string>> = {
    'an integer variable as a level': `${SCALAR_HEAD}
@fragment export function fs(v: V): vec4 {
  return textureSampleLevel(atlas, smp, v.uv, u.lvl)
}`,
    'an integer variable as a reference depth': `${SCALAR_HEAD}
@fragment export function fs(v: V): vec4 {
  return vec4(textureSampleCompare(shadowMap, cmp, v.uv, u.dref), 0., 0., 1.)
}`,
  };

  for (const [name, body] of Object.entries(nowReported)) {
    it(`${name}: reported, since #164 types the argument`, () => {
      const diagnostics = diagnosticsOf(body);
      expect(diagnostics, body).not.toEqual([]);
      expect(diagnostics.join(' / ')).toContain('must be an f32');
    });
  }
});

describe('the editor accepts an unsigned texture coordinate, as the compiler and the spec do', () => {
  const tscErrors = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service
      .getDiagnostics('a.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => `${d.code}: ${d.message}`);
  };

  const LOAD = `declare const t: texture_2d<f32>
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureLoad(t, vec2u(0, 0), 0)
}`;

  const STORE = `declare const dst: texture_storage_2d<"rgba8unorm", "write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2u(0, 0), vec4(1., 0., 0., 1.))
}`;

  it('the COMPILER takes both, which is what makes the editor the odd one out', () => {
    const load = compile(`"use typeshade"\n${LOAD}\n`);
    expect(load.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(load.wgsl ?? '').toContain('textureLoad(t, vec2<u32>(0u, 0u), 0u)');
    const store = compile(`"use typeshade"\n${STORE}\n`);
    expect(store.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('tsc takes an unsigned coordinate on textureLoad', () => {
    expect(tscErrors(LOAD)).toEqual([]);
  });

  it('tsc takes an unsigned coordinate on textureStore', () => {
    expect(tscErrors(STORE)).toEqual([]);
  });
});

describe('a square matrix column is its vector in the editor, as in the compiler', () => {
  const bothLayers = (source: string): { compiler: string[]; editor: string[] } => {
    const service = ambientService();
    service.openDocument('a.ts', source);
    return {
      compiler: compile(source)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.code} ${d.message}`),
      editor: service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    };
  };
  const program = (param: string, returns: string, body: string): string =>
    `"use typeshade";\nexport function f(m: ${param}): ${returns} {\n${body}\n}\n`;

  for (const n of [2, 3, 4] as const) {
    const [swizzle, swizzled] = n === 2 ? ['xy', 'vec2'] : ['xyz', 'vec3'];
    for (const type of [`mat${n}`, `mat${n}x${n}`]) {
      const cases: readonly (readonly [string, string])[] = [
        ['a column read', program(type, 'f32', `  return m[${n - 1}].x;`)],
        ['a column swizzle', program(type, swizzled, `  return m[${n - 1}].${swizzle};`)],
        ['a column write', program(type, type, `  let c = m;\n  c[0] = vec${n}(1.);\n  return c;`)],
      ];
      for (const [what, source] of cases) {
        it(`${what} on a ${type} is clean in both layers`, () => {
          expect(bothLayers(source)).toEqual({ compiler: [], editor: [] });
        });
      }
    }
  }

  it('a column of a mat3<f64> is still refused, by the compiler and by the editor', () => {
    expect(bothLayers(program('mat3<f64>', 'f64', '  return m[0].x;'))).toEqual({
      compiler: ['TS8003 Cannot index mat3x3<f64>.'],
      editor: [
        'typeshade TS8003: Cannot index mat3x3<f64>.',
        "typescript 2339: Property 'x' does not exist on type 'never'.",
      ],
    });
  });

  for (const n of [2, 3, 4] as const) {
    const type = `mat${n}<f64>`;
    it(`transpose and both products on a ${type} are clean in both layers`, () => {
      const source = `"use typeshade";
export function t(m: ${type}): ${type} {
  return transpose(m);
}
export function p(a: ${type}, b: ${type}): ${type} {
  return a * b;
}
export function v(m: ${type}, x: vec${n}f64): vec${n}f64 {
  return m * x;
}
`;
      expect(bothLayers(source)).toEqual({ compiler: [], editor: [] });
    });
  }

  it('a mat4<f64> where a mat4 is declared is refused by both layers', () => {
    const { compiler, editor } = bothLayers(`"use typeshade";
function g(m: mat4): mat4 {
  return m;
}
export function f(m: mat4<f64>): mat4 {
  return g(m);
}
`);
    expect(compiler).toEqual(['TS8003 Argument 1 of "g" type mismatch.']);
    expect(editor.filter((d) => d.startsWith('typescript 2345:'))).toHaveLength(1);
  });
});

describe('an index and a swizzle, as each layer answers them (Rule 12.7)', () => {
  const layers = (body: string): { typescript: string[]; compiler: string[] } => {
    const source = `"use typeshade";\n${body}\n`;
    const service = ambientService();
    service.openDocument('a.ts', source);
    return {
      typescript: service
        .getDiagnostics('a.ts')
        .filter((d) => d.source === 'typescript')
        .map((d) => `TS${d.code} ${d.message.split('\n')[0]!}`),
      compiler: compileTsSource(source)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.code} ${d.message}`),
    };
  };

  const rows: readonly {
    what: string;
    body: string;
    typescript: readonly string[];
    compiler: readonly string[];
  }[] = [
    {
      what: 'a runtime column index on a square matrix',
      body: 'export function f(m: mat4, i: u32): vec4 { return m[i]; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a runtime column index on a non-square matrix',
      body: 'export function f(m: mat2x3, i: i32): vec3 { return m[i]; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a loop counter as the column index, which TypeScript types number',
      body:
        'export function f(m: mat4): vec4 {\n' +
        '  let s = vec4(0.);\n' +
        '  for (let i = 0; i < 4; i++) {\n' +
        '    s = s + m[i];\n' +
        '  }\n' +
        '  return s;\n' +
        '}',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a lane of a column, by a constant and by a runtime index',
      body: 'export function f(m: mat4, i: u32): f32 { return m[1][2] + m[i].y + m[i][i]; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a runtime index on a vector, read and written',
      body:
        'export function f(v: vec4, i: u32): vec4 {\n' +
        '  let w = v;\n' +
        '  w[i] = v[0];\n' +
        '  return w;\n' +
        '}',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a runtime column index on a matrix of doubles',
      body: 'export function f(m: mat4<f64>, i: u32): f32 {\n  const c = m[i];\n  return 0.;\n}',
      typescript: [
        "TS7053 Element implicitly has an 'any' type because expression of type 'u32' can't be used to index type 'mat4<f64>'.",
      ],
      compiler: ['TS8003 Cannot index mat4x4<f64>.'],
    },
    {
      what: 'a runtime lane index on a vector of doubles',
      body: 'export function f(v: vec4f64, i: u32): f64 { return v[i]; }',
      typescript: [
        "TS7053 Element implicitly has an 'any' type because expression of type 'u32' can't be used to index type 'vec4f64'.",
      ],
      compiler: [
        'TS8003 A vec4f64 is indexed by a constant lane, since an emulated double is a pair of ' +
          'hi/lo planes and a lane of it is a swizzle of both; write v.x, v.y or a whole-number index.',
      ],
    },
    {
      what: 'a constant column index past the last column',
      body: 'export function f(m: mat4): vec4 { return m[4]; }',
      typescript: [],
      compiler: ['TS8016 Index 4 is out of range for length 4.'],
    },
    {
      what: 'a constant lane index past the last lane',
      body: 'export function f(v: vec4): f32 { return v[4]; }',
      typescript: [],
      compiler: ['TS8016 Index 4 is out of range for length 4.'],
    },
    {
      what: 'an f32 column index',
      body: 'export function f(m: mat4, j: f32): vec4 { return m[j]; }',
      typescript: [],
      compiler: ['TS8003 Index must be i32 or u32.'],
    },
    {
      what: 'a swizzle in another order',
      body: 'export function f(v: vec2): vec2 { return v.yx; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a three-letter swizzle that is not a prefix',
      body: 'export function f(v: vec4): vec3 { return v.zyx; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a prefix swizzle of each set',
      body:
        'export function f(v: vec4): vec4 {\n' +
        '  const a = vec4(v.xyz, v.a);\n' +
        '  return vec4(v.rg, a.b, a.w);\n' +
        '}',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a swizzle that mixes the two sets',
      body: 'export function f(v: vec4): vec2 { return v.xg; }',
      typescript: ["TS2339 Property 'xg' does not exist on type 'vec4'."],
      compiler: ['TS8022 .xg mixes xyzw and rgba sets (WGSL forbids, e.g. ".xg").'],
    },
  ];

  for (const row of rows) {
    it(row.what, () => {
      expect(layers(row.body)).toEqual({ typescript: row.typescript, compiler: row.compiler });
    });
  }
});

describe('vector arithmetic in a texture read stays clean, whichever argument is blamed (#387)', () => {
  const program = (body: string): string =>
    `"use typeshade";\ndeclare const hdr: texture_2d<f32>;\ndeclare const smp: sampler;\n` +
    `declare const cmp: sampler_comparison;\n@fragment\n` +
    `export function fs(p: builtin<"position">): vec4 { ${body} return c; }\n`;
  const halves = (body: string): { compiler: string[]; editor: string[] } => {
    const src = program(body);
    const service = ambientService();
    service.openDocument('a.ts', src);
    return {
      compiler: compile(src)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => String(d.code)),
      editor: service
        .getDiagnostics('a.ts')
        .filter((d) => d.severity === 'error')
        .map((d) => String(d.code)),
    };
  };

  it.each([
    'const size = vec2(textureDimensions(hdr)); const c = textureSample(hdr, smp, p.xy / size);',
    'const c = textureSample(hdr, smp, p.xy / 64.);',
    'const c = textureSample(hdr, smp, p.xy * 0.01);',
    'const c = textureSampleLevel(hdr, smp, p.xy / 64., 0.);',
  ])('%s: neither half reports', (body) => {
    expect(halves(body)).toEqual({ compiler: [], editor: [] });
  });

  it('a coordinate of the wrong size, or the wrong sampler, is still refused in both halves', () => {
    expect(halves('const c = textureSample(hdr, smp, p.xyz / 64.);')).toEqual({
      compiler: ['TS8041'],
      editor: ['TS8041'],
    });
    expect(halves('const c = textureSample(hdr, cmp, p.xy / 64.);')).toEqual({
      compiler: ['TS8003'],
      editor: ['TS8003'],
    });
  });
});
