import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../testing/both-halves.js';
import { AMBIENT_LIB_FILE_TEXT, SHADE_DTS } from './ambient.js';
import { VEC_ARITIES, vecTypeName, type VecElem } from './ambient/vector-types.js';
import { createTypeshadeLanguageService } from './service.js';

const LIB_URI = '/ext/lib.typeshade.d.ts';
const MAIN = '/p/main.shade.ts';

const PROGRAM = `"use typeshade";
function f(v: vec3, i: vec2i, u: vec4u, b: vec3b, d: vec3f64): vec3 {
  const fl = v.xy;
  const col = v.rgb;
  const one = v.x;
  const int = i.yx;
  const uns = u.wzyx;
  const boo = b.xy;
  const dbl = d.xy;
  return v.zyx;
}
function g(v: vec3) {
  const { zy } = v;
}
`;

function open(source: string) {
  const service = createTypeshadeLanguageService({
    ambientLib: AMBIENT_LIB_FILE_TEXT,
    ambientLibUri: LIB_URI,
  });
  service.openDocument(MAIN, source);
  return service;
}

const STRING_HAS_NO_GPU_FORM =
  'A string has no GPU representation: there is nothing for it to be at run time, and no ' +
  'instruction takes one. Text that picks between cases is a key type, a union of string ' +
  'literals the GPU holds as ids, or an enum; text a human reads belongs on the host.';

const service = open(PROGRAM);
const at = (needle: string, skip: number) =>
  service.positionAt(MAIN, PROGRAM.indexOf(needle) + skip);

const declarationLineOf = (line: number): string => AMBIENT_LIB_FILE_TEXT.split('\n')[line]!;

describe('F12 on a swizzle of two or more components opens the vector interface', () => {
  const halves = bothTake(PROGRAM, { fileName: MAIN });

  it('the program is one that both halves take', () => {
    expect(halves.editor).toEqual([]);
  });

  it.each([
    ['f32', 'v.xy', 2, 'vec3'],
    ['the colour family', 'v.rgb', 2, 'vec3'],
    ['i32', 'i.yx', 2, 'vec2i'],
    ['u32', 'u.wzyx', 2, 'vec4u'],
    ['bool', 'b.xy', 2, 'vec3b'],
    ['f64', 'd.xy', 2, 'vec3f64'],
    ['a destructured name', '{ zy }', 2, 'vec3'],
  ])('%s', (_name, needle, skip, vector) => {
    const defs = service.getDefinition(MAIN, at(needle, skip));
    expect(defs).toHaveLength(1);
    expect(defs[0]!.uri).toBe(LIB_URI);
    expect(declarationLineOf(defs[0]!.range.start.line)).toBe(`interface ${vector}`);
  });

  it('an element access by a string, which both halves refuse, still opens the interface', () => {
    const source = `"use typeshade";\nfunction f(v: vec3) {\n  const a = v["xz"]\n}\n`;
    bothRefuse(source, 'TS8099', STRING_HAS_NO_GPU_FORM);
    const own = open(source);
    const defs = own.getDefinition(MAIN, own.positionAt(MAIN, source.indexOf('xz')));
    expect(defs.map((d) => declarationLineOf(d.range.start.line))).toEqual(['interface vec3']);
    expect(own.prepareRename(MAIN, own.positionAt(MAIN, source.indexOf('xz')))).toBeUndefined();
  });

  it('a type parameter of two vectors opens both interfaces', () => {
    const source = `"use typeshade";\nfunction f<T extends vec2 | vec3>(p: T) {\n  return p.yx\n}\n`;
    const own = open(source);
    const defs = own.getDefinition(MAIN, own.positionAt(MAIN, source.indexOf('yx')));
    expect(defs.map((d) => declarationLineOf(d.range.start.line)).sort()).toEqual([
      'interface vec2',
      'interface vec3',
    ]);
  });

  it('a single component still opens its own member', () => {
    const defs = service.getDefinition(MAIN, at('v.x;', 2));
    expect(defs).toHaveLength(1);
    expect(declarationLineOf(defs[0]!.range.start.line)).toBe('  x: f32');
  });

  it('a field of a struct named like a swizzle opens the field', () => {
    const source = `"use typeshade";\nclass S { xy: f32 }\nfunction f(s: S) {\n  return s.xy\n}\n`;
    const own = open(source);
    const defs = own.getDefinition(MAIN, own.positionAt(MAIN, source.indexOf('s.xy') + 2));
    expect(defs.map((d) => d.uri)).toEqual([MAIN]);
  });

  it('a field of a struct named like a swizzle stays the name of its author', () => {
    const source = `"use typeshade";\nclass S { xy: f32 }\nfunction f(s: S) {\n  return s.xy;\n}\n`;
    bothTake(source, { fileName: MAIN });
    const found = reading(source, 's.xy', 2);
    expect(found.token).toEqual([{ type: 'property', modifiers: [] }]);
    expect(found.renameOffered).toBe(true);
  });

  it.each([
    ['a component out of range', 'v.xyz', '.xyz out of range on vec2.'],
    ['a mix of the families', 'v.xr', '.xr mixes xyzw and rgba sets (WGSL forbids, e.g. ".xg").'],
  ])('%s names no vector', (_name, access, sentence) => {
    const source = `"use typeshade";\nfunction f(v: vec2) {\n  const a = ${access};\n}\n`;
    bothRefuse(source, 'TS8022', sentence);
    const found = reading(source, access, 2);
    expect(found.definitions).toEqual([]);
    expect(found.references).not.toContain(LIB_URI);
    expect(found.token).toEqual([]);
  });

  it('a swizzle of a type parameter of two vectors hovers without the name of one', () => {
    const source = `"use typeshade";\nfunction f<T extends vec2 | vec3>(p: T) {\n  return p.yx;\n}\n`;
    bothTake(source, { fileName: MAIN });
    expect(reading(source, 'p.yx', 2).hover).toBe('(property) yx: vec2');
  });
});

describe('hover, rename, references and tokens of a swizzle', () => {
  it.each([
    ['v.xy', '(property) vec3.xy: vec2'],
    ['v.rgb', '(property) vec3.rgb: vec3'],
    ['i.yx', '(property) vec2i.yx: vec2i'],
    ['u.wzyx', '(property) vec4u.wzyx: vec4u'],
    ['b.xy', '(property) vec3b.xy: vec2b'],
    ['d.xy', '(property) vec3f64.xy: vec2f64'],
  ])('hover of %s names the vector', (needle, line) => {
    expect(service.getHover(MAIN, at(needle, 2))?.contents).toBe(`\`\`\`ts\n${line}\n\`\`\``);
  });

  it.each([
    ['v.xy', 2],
    ['{ zy }', 2],
  ])('rename is refused at %s', (needle, skip) => {
    expect(service.prepareRename(MAIN, at(needle, skip))).toBeUndefined();
    expect(service.rename(MAIN, at(needle, skip), 'other')).toEqual({});
  });

  it('references hold the uses and the vector interface', () => {
    const found = service.getReferences(MAIN, at('v.xy', 2));
    expect(found.filter((r) => r.uri === MAIN)).toHaveLength(1);
    expect(
      found.filter((r) => r.uri === LIB_URI).map((r) => declarationLineOf(r.range.start.line)),
    ).toEqual(['interface vec3']);
    const uses = service.getReferences(MAIN, at('v.xy', 2), { includeDeclaration: false });
    expect(uses.map((r) => r.uri)).toEqual([MAIN]);
  });

  it('a swizzle is a property token of the default library', () => {
    const tokens = service.getSemanticTokens(MAIN);
    for (const needle of ['v.xy', 'v.rgb', 'i.yx', 'u.wzyx', 'b.xy', 'd.xy', 'v.zyx']) {
      const position = at(needle, 2);
      const found = tokens.filter(
        (t) => t.line === position.line && t.character === position.character,
      );
      expect(found, needle).toEqual([
        {
          ...position,
          length: needle.length - 2,
          type: 'property',
          modifiers: ['defaultLibrary'],
        },
      ]);
    }
  });
});

describe('the VecSwizzles helper of the ambient library', () => {
  const ELEMS: readonly VecElem[] = ['f32', 'i32', 'u32', 'f64', 'bool'];

  function expectedMembers(n: 2 | 3 | 4, elem: VecElem): Map<string, string> {
    const members = new Map<string, string>();
    for (const family of ['xyzw', 'rgba']) {
      let picks = [''];
      for (let k = 1; k <= 4; k++) {
        picks = picks.flatMap((p) => [...family.slice(0, n)].map((c) => p + c));
        const lane = elem === 'bool' ? 'boolean' : elem;
        const type = k === 1 ? lane : vecTypeName(elem, k as 2 | 3 | 4);
        for (const p of picks) members.set(p, type);
      }
    }
    return members;
  }

  it('gives each vector the same names and types as the written-out list', () => {
    const fileName = '/shade.d.ts';
    const options: ts.CompilerOptions = { noLib: true, types: [], noEmit: true };
    const host = ts.createCompilerHost(options);
    const read = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === fileName
        ? ts.createSourceFile(name, SHADE_DTS, languageVersion, true)
        : read(name, languageVersion, ...rest);
    const fileExists = host.fileExists.bind(host);
    host.fileExists = (name) => name === fileName || fileExists(name);
    const program = ts.createProgram([fileName], options, host);
    const checker = program.getTypeChecker();
    const file = program.getSourceFile(fileName)!;
    const interfaces = file.statements.filter(ts.isInterfaceDeclaration);
    for (const elem of ELEMS) {
      for (const n of VEC_ARITIES) {
        const declaration = interfaces.find((i) => i.name.text === vecTypeName(elem, n))!;
        const type = checker.getTypeAtLocation(declaration.name);
        const found = new Map(
          checker
            .getPropertiesOfType(type)
            .filter((p) => /^(?:[xyzw]+|[rgba]+)$/.test(p.name))
            .map((p) => [
              p.name,
              checker.typeToString(checker.getTypeOfSymbolAtLocation(p, declaration)),
            ]),
        );
        expect(found, vecTypeName(elem, n)).toEqual(expectedMembers(n, elem));
      }
    }
  });

  it('refuses a component out of range and a mix of the families on both halves', () => {
    for (const [bad, sentence] of [
      ['xyz', '.xyz out of range on vec2.'],
      ['xr', '.xr mixes xyzw and rgba sets (WGSL forbids, e.g. ".xg").'],
    ] as const) {
      const source = `"use typeshade";\nfunction f(v: vec2) {\n  const a = v.${bad}\n}\n`;
      bothRefuse(source, 'TS8022', sentence);
    }
  });

  it('an author who names VecSwizzles without declaring it is told that the library declares it', () => {
    const source = `"use typeshade";\nfunction f(v: vec3) {\n  const a: VecSwizzles = v;\n}\n`;
    const sentence =
      'TS8002: "VecSwizzles" is not a shader type: the library declares it for TypeScript\'s own use.';
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([`typeshade ${sentence}`]);
    expect(halves.editor).toEqual([
      "typescript 2314: Generic type 'VecSwizzles' requires 4 type argument(s).",
      `typeshade ${sentence}`,
    ]);
  });

  it('an author type named Swizzle in a file with no import or export shows no diagnostic', () => {
    const source = `"use typeshade";\ntype Swizzle = vec3;\nfunction f(v: Swizzle) {\n  return v.xy;\n}\n`;
    expect(bothTake(source, { fileName: MAIN }).editor).toEqual([]);
  });

  const labels = (source: string, needle: string): string[] => {
    const own = open(source);
    const position = own.positionAt(MAIN, source.indexOf(needle) + needle.length);
    return own.getCompletions(MAIN, position).map((c) => c.label);
  };

  it.each(['vec3', 'vec3f64'])('completion after a %s offers the same members', (vector) => {
    const source = `"use typeshade";\nfunction f(v: ${vector}) {\n  v.\n}\n`;
    expect(labels(source, 'v.').sort()).toEqual(
      ['x', 'y', 'z', 'r', 'g', 'b', 'xy', 'xyz', 'rg', 'rgb'].sort(),
    );
  });

  it('completion does not offer VecSwizzles, and does offer an author type of that name', () => {
    const source = `"use typeshade";\nexport function f(v: ) {}\n`;
    expect(labels(source, 'v: ')).not.toContain('VecSwizzles');
    const own = `"use typeshade";\nexport class VecSwizzles { a: f32 }\nexport function f(v: ) {}\n`;
    expect(labels(own, 'v: ')).toContain('VecSwizzles');
  });
});

const DEFAULT_LIBRARY_PROPERTY = { type: 'property', modifiers: ['defaultLibrary'] } as const;

function reading(source: string, needle: string, skip: number) {
  const own = open(source);
  const offset = source.indexOf(needle) + skip;
  const position = own.positionAt(MAIN, offset);
  const lineIn = (d: { uri: string; range: { start: { line: number } } }): string =>
    d.uri === LIB_URI
      ? declarationLineOf(d.range.start.line)
      : source.split('\n')[d.range.start.line]!;
  return {
    hover: own.getHover(MAIN, position)?.contents.split('\n')[1],
    definitions: own.getDefinition(MAIN, position).map(lineIn).sort(),
    references: own.getReferences(MAIN, position).map((r) => r.uri),
    token: own
      .getSemanticTokens(MAIN)
      .filter((t) => t.line === position.line && t.character === position.character)
      .map(({ type, modifiers }) => ({ type, modifiers })),
    renameOffered: own.prepareRename(MAIN, position) !== undefined,
    edits: own.rename(MAIN, position, 'other'),
  };
}

const UNIFORMS = `"use typeshade";
class U { tint: vec4; arr: array<vec4, 2>; m: mat3x3; iv: vec2i; d: vec3f64; }
declare const u: uniform<U>;
declare const c: uniform<vec4>;
declare const a: uniform<array<vec4, 4>>;
declare const s: storage<vec3, "read">;
declare const t: storage<U, "read">;
export function f(): vec2 {
  const whole = u.tint.zw;
  const { xy } = u.tint;
  const element = u.arr[0].xyz;
  const column = u.m[0].zyx;
  const bare = c.wz;
  const indexed = a[1].rgb;
  const integer = u.iv.yx;
  const double = u.d.xy;
  const stored = s.zx;
  const field = t.tint.yw;
  return whole + xy;
}
`;

describe('a swizzle of a value of a uniform or a read-only storage buffer', () => {
  it('is read from a program that both halves take', () => {
    expect(bothTake(UNIFORMS, { fileName: MAIN }).editor).toEqual([]);
  });

  it.each([
    ['u.tint.zw', 7, 'zw', 'vec4'],
    ['u.arr[0].xyz', 9, 'xyz', 'vec4'],
    ['u.m[0].zyx', 7, 'zyx', 'vec3'],
    ['c.wz', 2, 'wz', 'vec4'],
    ['a[1].rgb', 5, 'rgb', 'vec4'],
    ['u.iv.yx', 5, 'yx', 'vec2i'],
    ['u.d.xy', 4, 'xy', 'vec3f64'],
    ['s.zx', 2, 'zx', 'vec3'],
    ['t.tint.yw', 7, 'yw', 'vec4'],
  ])('%s opens the interface and is no name of the author', (needle, skip, member, vector) => {
    const found = reading(UNIFORMS, needle, skip);
    expect(found.definitions).toEqual([`interface ${vector}`]);
    expect(found.token).toEqual([DEFAULT_LIBRARY_PROPERTY]);
    expect(found.references).toEqual([MAIN, LIB_URI]);
    expect(found.renameOffered).toBe(false);
    expect(found.edits).toEqual({});
    expect(found.hover).toStartWith(`(property) ${vector}.${member}: vec`);
  });

  it('a destructured swizzle opens the interface and cannot be renamed', () => {
    const found = reading(UNIFORMS, '{ xy }', 2);
    expect(found.definitions).toEqual(['interface vec4']);
    expect(found.token).toEqual([{ type: 'variable', modifiers: ['declaration', 'readonly'] }]);
    expect(found.references).toContain(LIB_URI);
    expect(found.renameOffered).toBe(false);
    expect(found.edits).toEqual({});
  });
});

describe('a swizzle on a type that an author built from a vector', () => {
  const merged = `"use typeshade";\ninterface vec3 { extra: f32 }\nfunction f(v: vec3) {\n  const { zy } = v;\n  return v.xy;\n}\n`;

  it.each([
    ['v.xy', 2, '(property) vec3.xy: vec2'],
    ['{ zy }', 2, 'const zy: vec2'],
  ])('%s of an interface the author merged reads the library only', (needle, skip, hover) => {
    bothTake(merged, { fileName: MAIN });
    const found = reading(merged, needle, skip);
    expect(found.hover).toBe(hover);
    expect(found.definitions).toContain('interface vec3');
    expect(found.definitions.filter((d) => d.startsWith('interface vec3 {'))).toEqual([]);
    expect(found.references).toContain(LIB_URI);
    expect(found.renameOffered).toBe(false);
  });

  const extended = `"use typeshade";\ninterface MyVec extends vec3 {}\nfunction f(m: MyVec) {\n  const a = m.xy;\n}\n`;
  const intersected = `"use typeshade";\nfunction f(v: vec3 & { foo: f32 }) {\n  const a = v.xy;\n}\n`;
  const spread = `"use typeshade";\nfunction f(v: vec3) {\n  const a = { ...v }.xy;\n}\n`;

  it.each([
    [
      'an interface that extends it',
      extended,
      'm.xy',
      2,
      'TS8010',
      [
        '"MyVec" extends "vec3", which this file does not declare as a struct. A base has to be a class or an interface whose fields are shader types.',
        'Struct "MyVec" has no fields, and neither has what it extends. WGSL requires a struct to declare at least one member.',
      ],
    ],
    [
      'an intersection',
      intersected,
      'v.xy',
      2,
      'TS8002',
      [
        'An intersection is one value in every one of its types at once, and vec3 and { foo: f32 } have different layouts, so no GPU value is both. Only a brand is erased: a property under a "unique symbol" key, or one typed as a string literal.',
      ],
    ],
    [
      'a spread',
      spread,
      '}.xy',
      2,
      'TS8099',
      ['"..." spreads the fields of a struct, and vec3 has none. Write the components by name.'],
    ],
  ])('%s', (_name, source, needle, skip, code, sentences) => {
    bothRefuse(source, code, sentences);
    const found = reading(source, needle, skip);
    expect(found.hover).toBe('(property) vec3.xy: vec2');
    expect(found.definitions).toEqual(['interface vec3']);
    expect(found.token).toEqual([DEFAULT_LIBRARY_PROPERTY]);
    expect(found.references).toEqual([MAIN, LIB_URI]);
    expect(found.renameOffered).toBe(false);
  });

  it('a swizzle that the author declares again keeps the owner that TypeScript names', () => {
    const source = `"use typeshade";\ninterface MyVec extends vec3 {\n  xy: vec2;\n}\nfunction f(m: MyVec) {\n  const a = m.xy;\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    const found = reading(source, 'm.xy', 2);
    expect(found.hover).toBe('(property) MyVec.xy: vec2');
    expect(found.definitions).toEqual(['  xy: vec2;', 'interface vec3']);
  });

  it('a union with a struct opens both declarations', () => {
    const source = `"use typeshade";\nclass S { xy: f32 }\nfunction f(v: vec2 | S) {\n  const a = v.xy;\n}\n`;
    bothRefuse(
      source,
      'TS8003',
      '"v" is "vec2 | S" here, and ".xy" needs one of its members. Test it first, "if (v instanceof S)".',
    );
    const found = reading(source, 'v.xy', 2);
    expect(found.definitions).toEqual(['class S { xy: f32 }', 'interface vec2']);
    expect(found.references).toEqual([MAIN, MAIN, LIB_URI]);
    expect(found.token).toEqual([DEFAULT_LIBRARY_PROPERTY]);
    expect(found.renameOffered).toBe(false);
  });
});

const VIEWS = `"use typeshade";
class U { tint: vec4; m: mat3x3; iv: vec3i; uv: vec3u; d: vec3f64; }
declare const u: uniform<U>;
declare const g: uniform<vec4>;
declare const a: uniform<array<vec4, 4>>;
declare const s: storage<U, "read">;
declare const t: storage<vec3, "read">;
function both<T>(x: T, y: T): T {
  return y;
}
export function f(): vec2 {
  const chain = u.tint.xyz.zy;
  const bare = g.xy;
  const element = a[0].rg;
  const column = u.m[0].zx;
  const signed = u.iv.yx;
  const unsigned = u.uv.yz;
  const double = u.d.zz;
  const stored = s.tint.wx;
  const plain = t.zy;
  const { xy } = u.tint;
  const { yx: renamed } = g;
  const later = xy;
  const last = renamed;
  const vector = both(g, g);
  const matrix = both(u.m, u.m);
  return later;
}
`;

describe('the hover of a value of a uniform or a read-only storage buffer', () => {
  const own = open(VIEWS);
  const lineAt = (needle: string, skip: number): string | undefined =>
    own.getHover(MAIN, own.positionAt(MAIN, VIEWS.indexOf(needle) + skip))?.contents;

  it('reads a program that both halves take', () => {
    expect(bothTake(VIEWS, { fileName: MAIN }).editor).toEqual([]);
  });

  it.each([
    ['u.tint.xyz.zy', 11, '(property) vec3.zy: vec2'],
    ['u.tint.xyz.zy', 7, '(property) vec4.xyz: vec3'],
    ['g.xy', 2, '(property) vec4.xy: vec2'],
    ['a[0].rg', 5, '(property) vec4.rg: vec2'],
    ['u.m[0].zx', 7, '(property) vec3.zx: vec2'],
    ['u.iv.yx', 5, '(property) vec3i.yx: vec2i'],
    ['u.uv.yz', 5, '(property) vec3u.yz: vec2u'],
    ['u.d.zz', 4, '(property) vec3f64.zz: vec2f64'],
    ['s.tint.wx', 7, '(property) vec4.wx: vec2'],
    ['t.zy', 2, '(property) vec3.zy: vec2'],
    ['{ xy }', 2, 'const xy: vec2'],
    ['{ yx: renamed }', 2, '(property) vec4.yx: vec2'],
    ['= xy;', 2, 'const xy: vec2'],
    ['= renamed;', 2, 'const renamed: vec2'],
  ])('%s at %i', (needle, skip, line) => {
    expect(lineAt(needle, skip)).toBe(`\`\`\`ts\n${line}\n\`\`\``);
  });

  it.each([
    ['both(g, g)', 'both(x: vec4, y: vec4): vec4'],
    ['both(u.m, u.m)', 'both(x: mat3x3, y: mat3x3): mat3x3'],
  ])('signature help of %s spells the views by name', (call, label) => {
    const position = own.positionAt(MAIN, VIEWS.indexOf(call) + 'both('.length);
    expect(own.getSignatureHelp(MAIN, position)?.signatures[0]!.label).toBe(label);
  });

  it('a bool vector, which a uniform cannot hold, is spelled by name too', () => {
    const source = `"use typeshade";\ndeclare const g: uniform<vec3b>;\nexport function f(): void {\n  const a = g.xy;\n}\n`;
    const halves = bothRefuse(
      source,
      'TS8051',
      '"g" is a vec3b; a uniform binding holds no bool, alone or in a vector (WGSL\'s host-shareable rule). Use vec3u.',
    );
    expect(halves.hover('xy')).toBe('```ts\n(property) vec3b.xy: vec2b\n```');
  });

  it('a call of a builtin that compile() refuses spells the argument by name', () => {
    const source = `"use typeshade";\ndeclare const g: uniform<vec3i>;\nexport function f(): void {\n  const a = length(g);\n}\n`;
    const halves = bothHalves(source);
    expect(halves.compiler).not.toEqual([]);
    expect(halves.hover('length')).toContain('function length(v: vec3i)');
  });
});

describe('signature help over values of a uniform', () => {
  const labelAt = (source: string): string | undefined => {
    const own = open(source);
    const help = own.getSignatureHelp(MAIN, own.positionAt(MAIN, source.indexOf(', );') + 2));
    return help?.signatures[help.activeSignature]!.label;
  };

  it.each([
    [
      'parameters',
      'function o(p: uniform<vec4>): f32;\nfunction o(p: uniform<vec3>, q: f32): f32;\nfunction o(p: uniform<vec4> | uniform<vec3>, q?: f32): f32 {\n  return 1.0;\n}\n',
      'o(p: uniform<vec3>, q: f32): f32',
    ],
    [
      'result',
      'function o(x: vec4): uniform<vec4>;\nfunction o(x: vec4, n: f32): f32;\nfunction o(x: vec4, n?: f32): uniform<vec4> | f32 {\n  return 1.0;\n}\n',
      'o(x: vec4, n: f32): f32',
    ],
  ])('keeps the %s of the overload it shows', (_name, overloads, label) => {
    const source = `"use typeshade";\ndeclare const g: uniform<vec4>;\n${overloads}function f(): void {\n  o(g, );\n}\n`;
    expect(labelAt(source)).toBe(label);
  });

  it('does not put the result of another overload into the one it shows', () => {
    const source = `"use typeshade";\nfunction o(x: f32): uniform<vec3>;\nfunction o(x: f32, y: f32): uniform<vec4>;\nfunction o(x: f32, y?: f32): uniform<vec3> | uniform<vec4> {\n  return 1.0;\n}\nfunction f(): void {\n  o(1.0, );\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    expect(labelAt(source)).toStartWith('o(x: f32, y: f32): {');
  });

  it('keeps the type that an author wrote for a parameter', () => {
    const source = `"use typeshade";\ndeclare const g: uniform<vec4>;\nfunction one(a: uniform<vec4>, b: f32): f32 {\n  return b;\n}\nfunction f(): void {\n  one(g, );\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    expect(labelAt(source)).toBe('one(a: uniform<vec4>, b: f32): f32');
  });
});

describe('a swizzle through an optional access', () => {
  it.each([
    ['function f(v?: vec3) {\n  const a = v?.xy;\n}', '(property) vec3.xy: vec2 | undefined'],
    [
      'class S { n?: vec3f64 }\nfunction f(s: S) {\n  const a = s.n?.xy;\n}',
      '(property) vec3f64.xy: vec2f64 | undefined',
    ],
  ])('%s hovers with the name of the vector', (body, line) => {
    const source = `"use typeshade";\n${body}\n`;
    bothTake(source, { fileName: MAIN });
    expect(reading(source, '.xy;', 1).hover).toBe(line);
  });
});

describe('a mapped type that an author wrote over a vector', () => {
  const W = 'type W<T> = { [K in keyof T]: K extends string ? { a: T[K] } : T[K] };';
  const RO = 'type RO<T> = { readonly [K in keyof T]: T[K] };';

  it.each([
    [W, 'W<vec3>', '= v;', '(parameter) v: W<vec3>'],
    [RO, 'RO<vec3>', '= v;', '(parameter) v: RO<vec3>'],
    [RO, 'RO<vec3>', 'v.xy', '(property) xy: vec2'],
  ])('keeps its own name in %s', (alias, written, needle, line) => {
    const source = `"use typeshade";\n${alias}\nfunction f(v: ${written}) {\n  const a = v;\n  const b = v.xy;\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    expect(reading(source, needle, 2).hover).toBe(line);
  });

  it('a call of a builtin spells the argument by the name of the author', () => {
    const source = `"use typeshade";\n${RO}\nfunction f(v: RO<vec3>) {\n  const a = length(v);\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    expect(reading(source, 'length', 1).hover).toContain('length(v: RO<vec3>)');
  });

  it('a mapped type that drops a component names no vector there', () => {
    const source = `"use typeshade";\ntype No<T> = { [K in keyof T as K extends 'xy' ? never : K]: T[K] };\nfunction f(v: No<vec3>) {\n  const a = v.xy;\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    const found = reading(source, 'v.xy', 2);
    expect(found.definitions).toEqual([]);
    expect(found.token).toEqual([]);
  });
});

describe('a member of an author with a name like a swizzle', () => {
  it.each([
    ['an interface merged into vec3', 'interface vec3 { ww: f32 }\nfunction f(v: vec3) {', 'ww'],
    ['an intersection', 'function f(v: vec3 & { xyw: f32 }) {', 'xyw'],
  ])('%s stays the name of its author', (_name, head, member) => {
    const source = `"use typeshade";\n${head}\n  const a = v.${member};\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    const found = reading(source, `v.${member}`, 2);
    expect(found.definitions).toHaveLength(1);
    expect(found.definitions[0]).toContain(`${member}: f32`);
    expect(found.token).toEqual([{ type: 'property', modifiers: [] }]);
    expect(found.renameOffered).toBe(true);
  });

  const merged = `"use typeshade";\ninterface vec3 { xy: f32 }\nfunction f(v: vec3) {\n  return v.xy;\n}\n`;

  it.each([
    ['its use', 'v.xy', 2],
    ['its declaration', 'xy: f32', 0],
  ])('a pick that the vector has cannot be renamed at %s', (_name, needle, skip) => {
    expect(bothHalves(merged).compiler).toEqual([]);
    const found = reading(merged, needle, skip);
    expect(found.renameOffered).toBe(false);
    expect(found.edits).toEqual({});
  });
});

describe('a member that an author declares again on their own vector', () => {
  it('keeps its rename at the declaration', () => {
    const source = `"use typeshade";\ninterface MyVec extends vec3 {\n  xy: vec2;\n}\nfunction f(m: MyVec) {\n  const a = m.xy;\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    expect(reading(source, 'xy: vec2', 0).renameOffered).toBe(true);
  });
});

describe('F12 on a swizzle of a union', () => {
  it('keeps the order of the parts', () => {
    const source = `"use typeshade";\nclass S { xy: f32 }\nfunction f(v: S | vec2 | vec3) {\n  const a = v.xy;\n}\n`;
    expect(bothHalves(source).compiler).not.toEqual([]);
    const own = open(source);
    const found = own.getDefinition(MAIN, own.positionAt(MAIN, source.indexOf('v.xy') + 2));
    expect(found.map((d) => (d.uri === LIB_URI ? 'library' : 'author'))).toEqual([
      'author',
      'library',
      'library',
    ]);
  });
});
