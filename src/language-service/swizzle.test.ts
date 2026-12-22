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
