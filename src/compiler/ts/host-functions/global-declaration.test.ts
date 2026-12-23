// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { builtinDeclarationSentence } from '../type-map/builtin-declarations.js';

const D = '"use typeshade";\n';
const fs = (body: string): string =>
  `@fragment\nexport function fs(): location<0, vec4> {\n${body}\n}\n`;
const ONE = fs('  return vec4(1.);');
const declared = (type: string): string => `${D}declare const g: extern<${type}>;\n${ONE}`;

describe('the types of a host global (D3)', () => {
  const TYPES = [
    ['f32', 'f32'],
    ['i32', 'i32'],
    ['u32', 'u32'],
    ['bool', 'bool'],
    ['vec2', 'vec2'],
    ['vec3i', 'vec3i'],
    ['vec4u', 'vec4u'],
    ['vec3b', 'vec3b'],
    ['mat2', 'mat2x2'],
    ['mat2x3', 'mat2x3'],
    ['mat4', 'mat4x4'],
  ] as const;
  for (const [written, shown] of TYPES)
    it(`takes ${written}`, () => {
      const source = `${D}declare const g: extern<${written}>;\nexport function f(): void { const a = g; }\n${ONE}`;
      const both = bothTake(source);
      expect(both.hover('g: extern')).toContain(`const g: ${shown}`);
    });

  it('takes a type alias', () => {
    bothTake(
      `${D}type Colour = vec3;\ndeclare const g: extern<Colour>;\n${fs('  return vec4(g, 1.);')}`,
    );
  });

  const notYet = (what: string, instead = ''): string =>
    `Host global "g" is ${what}, which is not supported yet${instead}.`;
  const REFUSED: readonly (readonly [string, string, string])[] = [
    ['array<f32, 2>', 'TS8099', notYet('an array', ': declare one global for each element')],
    ['texture_2d<f32>', 'TS8099', notYet('a texture')],
    ['sampler', 'TS8099', notYet('a sampler')],
    ['atomic<u32>', 'TS8099', notYet('atomic<u32>')],
    [
      'f32 | undefined',
      'TS8099',
      notYet(
        'optional (f32 | undefined)',
        ': declare one global for the flag and one for the value',
      ),
    ],
    ['f32 | i32', 'TS8099', notYet('a union')],
    ['void', 'TS8002', 'Host global "g" is void, which holds no value.'],
    [
      'f64',
      'TS8002',
      'Host global "g" is f64, which the compiler stores as a pair that the host\'s text ' +
        'cannot name: declare it in f32 and convert with f32(x).',
    ],
    [
      '(a: f32) => f32',
      'TS8002',
      'Host global "g" is a function, which the host\'s text cannot take: use values.',
    ],
    ['f32, f32', 'TS8002', 'extern<T> takes one type argument.'],
  ];
  for (const [type, code, text] of REFUSED)
    it(`refuses ${type}`, () => {
      bothRefuse(declared(type), code, text);
    });

  it('refuses a struct', () => {
    bothRefuse(
      `${D}interface S { a: f32 }\ndeclare const g: extern<S>;\n${ONE}`,
      'TS8099',
      notYet('a struct', ': declare one global for each field'),
    );
  });

  it('refuses extern with no type argument', () => {
    bothRefuse(
      `${D}declare const g: extern;\n${ONE}`,
      'TS8002',
      'extern<T> needs a type argument.',
    );
  });
});

const MARKER =
  "extern<T> marks a global of the host's text in a declare const statement. It is not a type " +
  'of a local variable, a parameter, a result or a field.';

describe('extern<T> anywhere else', () => {
  const PLACES: readonly (readonly [string, string])[] = [
    ['a local', fs('  let x: extern<f32> = 1.;\n  return vec4(x);')],
    ['a parameter', `function g(x: extern<f32>) { return x; }\n${fs('  return vec4(g(1.));')}`],
    ['a result', `function g(): extern<f32> { return 1.; }\n${fs('  return vec4(g());')}`],
    ['a type alias use', `type G = extern<f32>;\n${fs('  let x: G = 1.;\n  return vec4(x);')}`],
    ['a module const', `const c: extern<f32> = 1.;\n${fs('  return vec4(c);')}`],
    ['a module variable', `let c: extern<f32> = 1.;\n${fs('  return vec4(c);')}`],
  ];
  for (const [name, source] of PLACES)
    it(`refuses it on ${name}`, () => {
      bothRefuse(D + source, 'TS8002', MARKER);
    });
});

describe('the form of a host global', () => {
  const read = fs('  return vec4(g);');

  it('refuses a plain type and names extern<T>', () => {
    const text =
      'declare "g" must be uniform<T>, storage<T>, a texture, a sampler, override<T> or extern<T>.';
    bothRefuse(`${D}declare const g: f32;\n${ONE}`, 'TS8099', text);
    bothRefuse(`${D}type G = extern<f32>;\ndeclare const g: G;\n${ONE}`, 'TS8099', text);
    bothRefuse(`${D}declare const g: array<f32, 2>;\n${ONE}`, 'TS8099', text);
  });

  it('refuses declare let', () => {
    bothRefuse(
      `${D}declare let g: extern<f32>;\n${read}`,
      'TS8099',
      '"g" is a global the host supplies, and it must be declared const: write ' +
        '"declare const g: extern<f32>".',
    );
  });

  it('refuses declare var', () => {
    bothRefuse(
      `${D}declare var g: extern<f32>;\n${read}`,
      'TS8014',
      'Top-level var is not allowed. Use `let` for a per-invocation variable or `const` for a ' +
        'module constant.',
    );
  });

  it('refuses a bind group', () => {
    bothRefuse(
      `${D}declare const g: group<1, extern<f32>>;\n${read}`,
      'TS8002',
      "group<G, T> does not mark a global of the host's text. It has no bind group: write " +
        '"declare const g: extern<f32>".',
    );
  });

  it('refuses an initializer', () => {
    bothRefuse(
      `${D}declare const g: extern<f32> = 1.;\n${read}`,
      'TS8099',
      '"g" is a global the host supplies, so it takes no value here: remove the initializer.',
    );
  });

  it('refuses a declaration in a namespace', () => {
    bothRefuse(
      `${D}namespace N {\n  declare const g: extern<f32>;\n}\n${ONE}`,
      'TS8099',
      '"g" is declared with "declare" inside a namespace, which is not supported yet: a member ' +
        'is emitted as "N_g", and the host defines "g". Declare it at the top of the file.',
    );
  });
});

describe('a wrapper inside extern<T>', () => {
  const written: readonly (readonly [string, string])[] = [
    ['uniform<f32>', 'f32'],
    ['storage<f32>', 'f32'],
    ['location<0, f32>', 'f32'],
    ['builtin<"position">', 'vec4'],
    ['override<f32>', 'f32'],
    ['workgroup<f32>', 'f32'],
  ];
  for (const [wrapped, plain] of written)
    it(`refuses ${wrapped}`, () => {
      bothRefuse(
        declared(wrapped),
        'TS8002',
        `Host global "g" is written ${wrapped}, and extern<T> takes the type alone: write ` +
          `"declare const g: extern<${plain}>".`,
      );
    });

  it('takes in a host function what an ordinary function takes', () => {
    for (const type of ['uniform<f32>', 'storage<f32>']) {
      bothTake(`${D}declare function h(x: ${type}): f32;\n${ONE}`);
      bothTake(`${D}export function h(x: ${type}): f32 { return 1.; }\n${ONE}`);
    }
    for (const type of ['location<0, f32>', 'builtin<"position">'])
      for (const head of [
        `declare function h(x: ${type}): f32;`,
        `export function h(x: ${type}): f32 { return 1.; }`,
      ])
        expect(bothHalves(`${D}${head}\n${ONE}`).result.diagnostics.map((d) => d.code)).toEqual([
          'TS8028',
        ]);
  });
});

describe('a write of a host global (D3)', () => {
  const G = `${D}declare const g: extern<f32>;\ndeclare const v: extern<vec2>;\n`;
  const readOnly = (name: string): string =>
    `Cannot assign to "${name}" — it is a global the host supplies, which a shader only reads.`;
  const WRITES: readonly (readonly [string, string])[] = [
    ['g = 2.;', 'g'],
    ['g += 2.;', 'g'],
    ['g++;', 'g'],
    ['v = vec2(1.);', 'v'],
    ['v.x = 2.;', 'v'],
    ['v.x++;', 'v'],
    ['[v.x] = [1.];', 'v'],
  ];
  for (const [write, name] of WRITES)
    it(`refuses ${write}`, () => {
      bothRefuse(`${G}${fs(`  ${write}\n  return vec4(1.);`)}`, 'TS8005', readOnly(name));
    });

  it('refuses a write through a parameter at the function that writes it', () => {
    bothRefuse(
      `${G}function w(a: vec2) { a.x = 1.; }\n${fs('  w(v);\n  return vec4(1.);')}`,
      'TS8018',
      'Cannot write through parameter "a" — parameters are not writable. Use a local or ' +
        "storage. To change the caller's value, return it, and write [a, b] = f(a, b) for more " +
        'than one.',
    );
  });
});

describe('where a host global stands (D4)', () => {
  const G = `${D}declare const g: extern<f32>;\ndeclare const n: extern<i32>;\n`;
  const inside =
    '"g" is a global the host supplies, and it has no value here: read it inside a function.';
  const VALUES: readonly (readonly [string, string])[] = [
    ['a module const', 'const A = g;\n'],
    ['a module const expression', 'const A = vec2(g, 1.);\n'],
    ['a module variable initializer', 'let A: f32 = g * 2.;\n'],
    ['an enum member', 'enum E { A = g }\n'],
    ['a static field', 'class C { static s: f32 = g; }\n'],
  ];
  for (const [name, line] of VALUES)
    it(`refuses a read in ${name}`, () => {
      bothRefuse(G + line + ONE, 'TS8099', inside);
    });

  it('refuses a read in an override default', () => {
    bothRefuse(
      `${G}const o: override<f32> = g * 2.;\n${ONE}`,
      'TS8014',
      'override "o" default must be a literal; it reads a global the host supplies, so read it ' +
        'inside a function.',
    );
  });

  const sized =
    'An array size cannot use "n", a global the host supplies: the size is fixed when the ' +
    'module compiles. Read "n" inside a function.';
  it('refuses the name as an array size', () => {
    bothRefuse(`${G}${fs('  let a: array<f32, n>;\n  return vec4(1.);')}`, 'TS8002', sized);
    bothRefuse(
      `${G}let A: workgroup<array<f32, n>>;\n@compute([1])\nexport function cs() { A[0] = 1.; }\n`,
      'TS8002',
      sized,
    );
  });

  it('takes a read in a default, a closure, a method and a field initializer', () => {
    bothTake(
      `${G}class C { k: f32 = g; m(): f32 { return this.k * g; } }\n` +
        `function f(a: f32 = g): f32 { const h = (): f32 => g + a; return h(); }\n` +
        fs('  return vec4(f() + new C().m());'),
    );
  });

  it('takes a read as a loop bound', () => {
    bothTake(
      `${G}${fs('  let s = 0.;\n  for (let i: i32 = 0; i < n; i++) { s += g; }\n  return vec4(s);')}`,
    );
  });
});

describe('the name of a host global (D2)', () => {
  const two = (first: string, second: string): string => `${D}${first}\n${second}\n${ONE}`;
  const g = 'declare const g: extern<f32>;';
  const also =
    '"g" is supplied by the host, and this file also declares "g": rename the other declaration.';

  it('refuses a name WGSL cannot spell', () => {
    bothRefuse(
      two('declare const __g: extern<f32>;', ''),
      'TS8099',
      '"__g" is supplied by the host, and WGSL cannot spell this name, also with "_" after it: ' +
        "give the global another name in the host's text and here.",
    );
  });

  it('refuses two that meet in one spelling', () => {
    bothRefuse(
      two('declare const ref: extern<f32>;', 'declare const ref_: extern<f32>;'),
      'TS8023',
      'Host symbols "ref" and "ref_" are both spelled "ref_" in WGSL: rename one of them.',
    );
  });

  it('refuses a second declaration of the same name, as TypeScript does', () => {
    bothRefuse(two(g, g), 'TS8023', 'Duplicate global "g".');
  });

  it('refuses a second type', () => {
    bothRefuse(
      two(g, 'declare const g: extern<i32>;'),
      'TS8023',
      'Host global "g" is declared with a second type: declare one, or give each global its ' +
        'own name.',
    );
  });

  it('refuses a function and a global of one name, in each order', () => {
    const text =
      '"g" is declared as a function and as a global the host supplies, and the host has one ' +
      '"g": rename one of them.';
    bothRefuse(two(g, 'declare function g(): f32;'), 'TS8023', text);
    bothRefuse(two('declare function g(): f32;', g), 'TS8023', text);
  });

  it('refuses a function of the same name that has a body', () => {
    bothRefuse(two(g, 'function g() {}'), 'TS8023', also);
    bothRefuse(two('function g(): f32 { return 1.; }', g), 'TS8023', also);
  });

  it('refuses an entry of the same name, and nothing repeats it in the editor', () => {
    bothRefuse(
      `${D}declare const fs: extern<f32>;\n${ONE}`,
      'TS8023',
      '"fs" is supplied by the host, and this file also declares "fs": rename the other ' +
        'declaration.',
    );
  });

  it('refuses a stage attribute', () => {
    bothRefuse(
      two('@vertex\ndeclare const g: extern<f32>;', ''),
      'TS8028',
      '"@vertex" does not apply to a declaration: it marks an entry function. Remove it.',
    );
  });

  const hidden = (written: string): string =>
    `"g" is declared "${written}", and this file declares its own "extern", which hides ` +
    `the language's: rename the file's "extern".`;

  it('refuses a file that hides extern with its own type', () => {
    bothRefuse(two('class extern<T> { v: T; }', g), 'TS8023', hidden('extern<f32>'));
    bothRefuse(two('type extern = f32;', 'declare const g: extern;'), 'TS8023', hidden('extern'));
  });

  it('refuses a generic alias named extern on its name, and says nothing more', () => {
    bothRefuse(two('type extern<T> = T;', g), 'TS8099', builtinDeclarationSentence('extern'));
  });

  it('refuses in the library an imported generic alias named extern', () => {
    const library = `${D}export type extern<T> = T;\n`;
    const { result, editor } = bothHalves(two("import { extern } from './t.shade.ts';", g), {
      compile: { readDocument: () => library },
    });
    expect(result.diagnostics.map((d) => [d.fileName, d.message])).toEqual([
      ['t.shade.ts', builtinDeclarationSentence('extern')],
    ]);
    expect(editor).toEqual([]);
    bothRefuse(library, 'TS8099', builtinDeclarationSentence('extern'));
  });

  it('takes a value named extern', () => {
    bothTake(`${D}declare const extern: extern<f32>;\n` + fs('  return vec4(extern);'));
  });

  it('refuses a resource or a module const of the same name', () => {
    bothRefuse(two(g, 'declare const g: uniform<f32>;'), 'TS8023', also);
    bothRefuse(two(g, 'const g = 1.;'), 'TS8023', also);
  });
});
