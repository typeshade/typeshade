// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { InterfaceDeclaration, Statement } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { SHADE_DTS } from '../../../language-service/ambient.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { parseSourceFile } from '../program/source-file.js';
import { EMPTY_LIBRARY_INTERFACES, isDeclaredByLibrary, VECTOR_NAME } from './library-addition.js';
import {
  addedLibraryTypeSentence,
  mergedLibraryClassSentence,
  redeclaredLibraryTypeSentence,
} from './script-declarations.js';

const U = '"use typeshade";\n';
const AFTER = '\nfunction g(): f32 { return 1.; }';

function declarationsIn(statements: readonly Statement[]): Statement[] {
  return statements.flatMap((s) => {
    if (isModuleDeclaration(s)) {
      return s.body !== undefined && isModuleBlock(s.body)
        ? declarationsIn([...s.body.statements])
        : [];
    }
    return isInterfaceDeclaration(s) ||
      isTypeAliasDeclaration(s) ||
      isClassDeclaration(s) ||
      isEnumDeclaration(s)
      ? [s]
      : [];
  });
}

const library = declarationsIn([...parseSourceFile('ambient.d.ts', SHADE_DTS).statements]);
const nameOf = (s: Statement): string => (s as InterfaceDeclaration).name.text;
const libraryNames = [...new Set(library.map(nameOf))].sort();
const interfacesOf = (name: string): InterfaceDeclaration[] =>
  library.filter(isInterfaceDeclaration).filter((s) => s.name.text === name);

const refuses = (source: string, ...sentences: readonly string[]): void => {
  bothRefuse(U + source + AFTER, 'TS8023', sentences);
};
const takes = (source: string): string | undefined => bothTake(U + source + AFTER).result.wgsl;

describe('the names that the ambient library declares', () => {
  it('are the names that the rule reads', () => {
    expect(libraryNames.filter((name) => !isDeclaredByLibrary(name))).toEqual([]);
    for (const name of ['inout', 'out', 'ptr', 'Foo'])
      expect(isDeclaredByLibrary(name)).toBe(false);
  });

  it('hold the list of its empty interfaces', () => {
    const empty = libraryNames.filter((name) => {
      const declared = interfacesOf(name);
      return (
        declared.length > 0 &&
        declared.every((d) => d.members.length === 0 && d.typeParameters === undefined)
      );
    });
    expect(empty).toEqual([...EMPTY_LIBRARY_INTERFACES].sort());
  });

  it('are refused as a type alias, a class and an enum, except a class TypeScript merges', () => {
    const forms = [
      (n: string) => `type ${n} = f32;`,
      (n: string) => `class ${n} { zz: f32 = 1. }`,
      (n: string) => `enum ${n} { A }`,
    ];
    const merged = ['Console', 'MathObject', 'SymbolConstructor'];
    const wrong = libraryNames.flatMap((name) =>
      forms.flatMap((form, at) => {
        const { compiler, editor } = bothHalves(U + form(name) + AFTER);
        const sentence =
          at === 1 && merged.includes(name)
            ? mergedLibraryClassSentence(name)
            : redeclaredLibraryTypeSentence(name);
        const taken = at === 1 && EMPTY_LIBRARY_INTERFACES.has(name);
        const want = taken ? [] : [`typeshade TS8023: ${sentence}`];
        return JSON.stringify([compiler, editor]) === JSON.stringify([want, want])
          ? []
          : [form(name)];
      }),
    );
    expect(wrong).toEqual([]);
  }, 90000);

  it.each([...EMPTY_LIBRARY_INTERFACES])('takes class %s as the class of the file', (name) => {
    const source = `class ${name} { q: f32 = 2.; m(): f32 { return this.q; } }
function h(): f32 { return new ${name}().m(); }`;
    expect(takes(source)).toContain(`struct ${name}`);
  });

  it('refuses a generic class of an empty interface, which TypeScript refuses', () => {
    refuses('class Number<T> { q: f32 = 2. }', redeclaredLibraryTypeSentence('Number'));
  });

  it('are refused as an interface with a member of the file, unless the interface is empty', () => {
    const wrong = libraryNames.filter((name) => {
      const { compiler, editor } = bothHalves(`${U}interface ${name} { qq: f32 }${AFTER}`);
      const member = `"${name}" has no member "qq".`;
      const want = EMPTY_LIBRARY_INTERFACES.has(name)
        ? []
        : [
            `typeshade TS8023: ${
              VECTOR_NAME.test(name) ||
              ['Console', 'MathObject', 'SymbolConstructor'].includes(name)
                ? addedLibraryTypeSentence(name, member)
                : redeclaredLibraryTypeSentence(name)
            }`,
          ];
      return JSON.stringify([compiler, editor]) !== JSON.stringify([want, want]);
    });
    expect(wrong).toEqual([]);
  }, 90000);
});

describe('an interface that declares what the library interface has', () => {
  const owners = libraryNames.filter(
    (name) => VECTOR_NAME.test(name) || ['Console', 'SymbolConstructor'].includes(name),
  );

  it('is taken for each member of each vector, Console and SymbolConstructor', () => {
    expect(owners.length).toBe(17);
    for (const owner of owners) {
      const members = interfacesOf(owner)
        .flatMap((d) => [...d.members])
        .filter((m) => m.kind === SyntaxKind.PropertySignature || owner === 'Console')
        .map((m) =>
          SHADE_DTS.slice(m.pos, m.end)
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .trim(),
        )
        .filter((text) => !text.includes('['));
      if (members.length === 0) throw new Error(`no member of ${owner}`);
      takes(`interface ${owner} { ${members.join('; ')} }`);
    }
  }, 90000);

  it.each([
    'interface vec3 {}',
    'interface vec3 {}\ninterface vec3 {}',
    'interface vec3 { xy: vec2 }\nfunction h(v: vec3): f32 { return v.xy.x; }',
    'interface vec3 { readonly xy: vec2f; "rgb": vec3 }',
    'interface vec3b { x: bool; y: boolean; xy: vec2b }',
    'interface vec4f64 { w: f64; wzyx: vec4f64 }',
    'interface vec3 { xy: vec2<f32> }',
    'type F = f32;\ninterface vec3 { x: F }',
    'interface P { xy: vec2 }\ninterface vec3 extends P {}',
    'interface P {}\ninterface vec3 extends P {}',
    'interface vec3 extends Object {}',
    'type P = { xy: vec2 };\ninterface vec3 extends P {}',
    'interface Q { xy: vec2 }\ntype P = Q;\ninterface vec3 extends P {}',
    'type A = { x: f32 };\ntype B = { y: f32 };\ninterface vec3 extends C {}\ninterface C extends A, B {}',
    'class P { xy: vec2 = vec2(1.) }\ninterface vec3 extends P {}',
    'class P<T> { xy: T; constructor(xy: T) { this.xy = xy; } }\ninterface vec3 extends P<vec2> {}',
    'interface A { xy: vec2 }\ninterface B extends A {}\ninterface C extends A {}\ninterface vec3 extends B, C {}',
    'interface vec3 { get x(): f32 }',
    'interface vec3 { set x(v: f32) }',
    'interface vec3 { get x(): f32; set x(v: f32) }',
    'interface vec3 { get xy(): vec2 }\nfunction h(v: vec3): f32 { return v.xy.x; }',
    'interface vec3 { x: f32 | f32 }',
    'interface Console { log(...a: Array<any>): void }',
    'interface Console { log(...a: readonly any[]): void; info(...a: ReadonlyArray<any>): void }',
    'interface MathObject { readonly PI: f32 }',
    'declare interface vec3 { x: f32 }',
    'interface Number { zz: f32 }\nfunction h(v: Number): f32 { return v.zz; }',
    'function h<vec3>(a: vec3): vec3 { return a; }\nfunction k(): f32 { return h(1.); }',
    'interface ptr { zz: f32 }\nfunction h(v: ptr): f32 { return v.zz; }',
    'export {};\nexport interface Foo { zz: f32 }',
  ])('%s', (source) => {
    takes(source);
  });

  it('writes no struct for an empty vector interface', () => {
    expect(takes('interface vec3 {}')).not.toContain('struct');
  });
});

describe('an interface that adds to a library interface is refused with its reason', () => {
  const x = (type: string): string => `The member "x" of "vec3" has the type "${type}".`;

  it.each([
    ['vec3', '{ extra: f32 }', '"vec3" has no member "extra".'],
    ['vec3', '{ xy: f32 }', 'The member "xy" of "vec3" has the type "vec2".'],
    ['vec3', '{ len(): f32 }', '"vec3" has no method "len".'],
    ['vec3', '{ xy(): vec2 }', 'The member "xy" of "vec3" is not a method.'],
    ['vec3', '{ x: i32 }', x('f32')],
    ['vec3', '{ x: number }', x('f32')],
    ['vec3', '{ readonly x: f32 }', 'The member "x" of "vec3" is not "readonly".'],
    ['vec3', '{ x?: f32 }', 'The member "x" of "vec3" is not optional.'],
    [
      'vec3',
      '{ [index: number]: f32 }',
      'A file adds no call, construct, index or computed member to "vec3".',
    ],
    ['vec2', '{ z: f32 }', '"vec2" has no member "z".'],
    ['vec4', '{ xr: vec2 }', '"vec4" has no member "xr".'],
    ['vec3', 'extends vec2 {}', 'The "extends" clause names no object type of this file.'],
    ['vec3', 'extends vec3 {}', 'The "extends" clause makes a cycle.'],
    ['vec3', '<T> { q: T }', '"vec3" takes no type parameter.'],
    ['Number', '<T> { q: T }', '"Number" takes no type parameter.'],
    ['MathObject', '{ PI: f32 }', 'The member "PI" of "MathObject" is "readonly".'],
    [
      'MathObject',
      '{ sin(x: f32): f32 }',
      'A file does not declare the method "sin" of "MathObject" again.',
    ],
    ['MathObject', '{ sin: f32 }', 'The member "sin" of "MathObject" is a method.'],
    ['MathObject', '{ nope(): f32 }', '"MathObject" has no method "nope".'],
    [
      'Console',
      '{ log(a: f32): void }',
      'The method "log" of "Console" is declared with another signature.',
    ],
    ['Console', '{ warn: (m: string) => void }', 'The member "warn" of "Console" is a method.'],
  ])('%s %s', (name, body, reason) => {
    refuses(`interface ${name} ${body}`, addedLibraryTypeSentence(name, reason));
  });

  it('through an interface that it extends', () => {
    refuses(
      'interface P { q: f32 }\ninterface vec3 extends P {}\nfunction h(v: vec3): f32 { return v.x; }',
      addedLibraryTypeSentence('vec3', '"vec3" has no member "q".'),
    );
  });
});

describe('a redeclaration is one report, and its uses add none', () => {
  it.each([
    ['vec3f', 'interface vec3f { q: f32 }\nfunction h(a: vec3f): f32 { return a.q; }'],
    [
      'vec3f',
      'interface vec3f { q: f32 }\nfunction h(): f32 { const a: vec3f = { q: 1. }; return a.q; }',
    ],
    [
      'f32',
      'type f32 = { q: i32 };\nfunction h(a: f32): i32 { return a.q; }\nfunction k(): i32 { return h({ q: 1 }); }',
    ],
    ['f32', 'class f32 { q: i32 = 2 }\nfunction h(a: f32): i32 { return a.q + new f32().q; }'],
    ['f32', 'type f32 = f32;'],
    ['vec3', 'enum vec3 { A, B }\nfunction h(): i32 { const e: vec3 = vec3.A; return i32(e); }'],
    ['vec3', 'function vec3(): f32 { return 1.; }\ntype vec3 = f32;'],
    ['Map', 'interface Map { q: f32 }\nfunction h(m: Map): f32 { return m.q; }'],
    ['array', 'interface array<T> { q: T }\nfunction h(a: array<f32>): f32 { return a.q; }'],
    ['builtin', 'type builtin = f32;\nfunction h(a: builtin): f32 { return a; }'],
    ['vec3', 'declare class vec3 { q: f32 }'],
    ['f32', 'type f32 = f32;'],
    ['f32', 'type f32 = f32;\nfunction h(a: f32): f32 { return a; }'],
    ['vec3', 'type vec3 = vec3;'],
    ['f32', 'type A = f32;\ntype f32 = A;\nfunction h(a: A): A { return a; }'],
  ])('%s: %s', (name, source) => {
    refuses(source, redeclaredLibraryTypeSentence(name));
  });

  it('reports each of two declarations once', () => {
    const sentence = redeclaredLibraryTypeSentence('vec3');
    refuses('class vec3 { q: f32 = 0. }\nclass vec3 { q: f32 = 0. }', sentence, sentence);
  });

  it('reports each of two aliases of one name once', () => {
    const sentence = redeclaredLibraryTypeSentence('f32');
    refuses('type f32 = i32;\ntype f32 = i32;', sentence, sentence);
  });

  it('keeps the report of a declare enum', () => {
    const { compiler, editor } = bothHalves(`${U}declare enum f32 { A }${AFTER}`);
    expect(compiler).toEqual([
      'typeshade TS8014: "declare enum f32" has no members to emit; declare the enum in this file.',
    ]);
    expect(editor).toEqual([...compiler]);
  });

  it('takes an attribute name as a type parameter, which is the function own type', () => {
    expect(takes('function h<builtin>(a: builtin): builtin { return a; }')).toBeDefined();
  });
});

describe('a name of Object.prototype', () => {
  const names = Object.getOwnPropertyNames(Object.prototype);

  it('is no name of the library', () => {
    expect(names.filter(isDeclaredByLibrary)).toEqual([]);
  });

  it('is a name the file declares and uses', () => {
    for (const name of names) {
      takes(`type ${name} = f32;\nfunction h(a: ${name}): f32 { return a; }`);
      takes(`class ${name} { a: f32 = 1. }\nfunction h(): f32 { return new ${name}().a; }`);
      takes(`interface ${name} { a: f32 }\nfunction h(v: ${name}): f32 { return v.a; }`);
    }
    takes('enum hasOwnProperty { A, B }\nfunction h(): i32 { return i32(hasOwnProperty.B); }');
    takes('export class constructor { a: f32 = 1. }\nexport function h(): f32 { return 1.; }');
  }, 90000);

  it('is an unknown type with type arguments when the file declares none', () => {
    const { compiler, editor } = bothHalves(
      `${U}function h(a: constructor<f32>): f32 { return 1.; }${AFTER}`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith('typeshade TS8002: Unknown type "constructor".');
    expect(editor).toEqual([...compiler]);
  });
});

describe('an untyped field of a class base', () => {
  const base = (field: string): string =>
    `class P { ${field} }\ninterface vec3 extends P {}\nfunction h(v: vec3): f32 { return v.x; }`;
  const wrong = (member: string, type: string): string =>
    addedLibraryTypeSentence('vec3', `The member "${member}" of "vec3" has the type "${type}".`);

  it.each(['x = 1;', 'x = 1.;', 'x = -1.;'])('is taken with the type it infers: %s', (field) => {
    takes(base(field));
  });

  it.each([
    ['xy', 'vec2', 'xy = 1;'],
    ['xy', 'vec2', 'xy = 1.;'],
    ['xy', 'vec2', 'xy = -1.;'],
    ['xy', 'vec2', 'xy = vec3(1.);'],
    ['x', 'f32', 'x = true;'],
  ])('is refused when it differs: %s %s %s', (member, type, field) => {
    refuses(base(field), wrong(member, type));
  });
});

describe('an inherited member', () => {
  it.each([
    'interface A { readonly x: f32 }\ninterface vec3 extends A {}',
    'interface A { xy?: vec2 }\ninterface vec3 extends A {}',
    'interface A { PI: f32 }\ninterface MathObject extends A {}',
    'class A { readonly x: f32 = 1. }\ninterface vec3 extends A {}',
  ])('may differ in "readonly" and "?", as TypeScript lets it: %s', (source) => {
    takes(source);
  });
});

describe('a declaration that holds a refused type', () => {
  const vector = 'interface vec3 { extra: f32 }\n';
  const added = addedLibraryTypeSentence('vec3', '"vec3" has no member "extra".');

  it.each([
    'interface A { a: vec3 }\ninterface B extends A { b: f32 }\nfunction h(b: B): f32 { return b.b; }',
    'class A { a: vec3; constructor(a: vec3) { this.a = a; } }\nclass B extends A { b: f32 = 1.; }\nfunction h(b: B): f32 { return b.b; }',
    'class C { get a(): vec3 { return vec3(1.); } b: f32 = 1. }\nfunction h(): f32 { return new C().a.x; }',
    'class C { static s: vec3 = vec3(1.); b: f32 = 1. }\nfunction h(): f32 { return C.s.x; }',
    'class C<T> { v: T; constructor(v: T) { this.v = v; } }\nfunction h(): f32 { return new C<vec3>(vec3(1.)).v.x; }',
  ])('adds no second report: %s', (source) => {
    refuses(vector + source, added);
  });

  it('reads an inherited field of the alias in a module', () => {
    expect(
      takes(
        'export type vec3 = f32;\ninterface A { a: vec3 }\ninterface B extends A { b: f32 }\nexport function h(b: B): f32 { return b.a; }',
      ),
    ).toContain('return b.a;');
  });

  it('gives the vector that vec3(1.) builds beside an alias of the name in a module', () => {
    const { compiler, editor } = bothHalves(
      `${U}export type vec3 = f32;\nclass C { get a(): vec3 { return vec3(1.); } b: f32 = 1. }\nexport function h(): f32 { return new C().a.x; }`,
    );
    expect(compiler).toEqual([
      'typeshade TS8003: Function "C.a" return type mismatch: declared f32, got vec3.',
      'typeshade TS8022: .x on f32 — swizzle requires vec2/vec3/vec4.',
    ]);
    expect(editor).toEqual([...compiler]);
  });
});

describe('a member type that the compiler does not read', () => {
  it.each([
    "interface vec3 { x: vec2['x'] }",
    'const c = vec2(1.);\ninterface vec3 { xy: typeof c }',
    'interface vec3 { xy: Readonly<vec2> }',
    'interface vec3 { x: string }',
    'interface vec3 { x: any }',
    'type A = B;\ntype B = A;\ninterface vec3 { x: A }',
  ])('has the usual report only: %s', (source) => {
    const { compiler, editor } = bothHalves(
      `${U}${source}\nfunction h(v: vec3): f32 { return v.x; }`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith('typeshade TS8002:');
    expect(editor).toEqual([...compiler]);
  });

  it.each([
    'interface vec3 { x: string }',
    'interface vec3 { x: any }',
    'interface vec3 { x: void }',
    'interface vec3 { x: undefined }',
    'interface vec3 { x: bigint }',
    'interface vec3 { x: (string) }',
  ])('reports a type with no value of an unused vector: %s', (source) => {
    const { compiler, editor } = bothHalves(U + source + AFTER);
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith('typeshade TS8002:');
    expect(editor).toEqual([...compiler]);
  });

  it('takes a type that TypeScript takes when nothing uses the vector', () => {
    takes("interface vec3 { x: vec2['x'] }");
    takes('const c = vec2(1.);\ninterface vec3 { xy: typeof c }');
  });

  it.each([
    ['x', 'f32', 'interface vec3 { x: f32 | i32 }'],
    ['x', 'f32', 'interface vec3 { x }'],
    ['x', 'f32', 'interface vec3 { x: f32 | undefined }'],
    ['x', 'f32', 'interface vec3 { get x(): i32 }'],
    ['x', 'f32', 'interface vec3 { set x(v: i32) }'],
    ['xy', 'vec2', 'interface vec3 { get xy(): vec2; set xy(v: f32) }'],
  ])('and a read type that differs is refused: %s %s', (member, type, source) => {
    refuses(
      source,
      addedLibraryTypeSentence('vec3', `The member "${member}" of "vec3" has the type "${type}".`),
    );
  });
});

describe('a declaration that extends a refused name', () => {
  it.each([
    ['vec3', 'class vec3 { q: f32 = 1. }\nclass S extends vec3 { z: f32 = 1. }'],
    ['vec3', 'class vec3 { q: f32 = 1. }\nclass S extends vec3 {}'],
    ['f32', 'class f32 { q: f32 = 1. }\nclass S extends f32 {}'],
    ['Map', 'interface Map { q: f32 }\ninterface S extends Map {}'],
    ['Map', 'interface Map<K> { q: K }\ninterface S extends Map<f32> { z: f32 }'],
  ])('adds no second report: %s', (name, source) => {
    refuses(
      `${source}\nfunction h(s: S): f32 { return s.q; }`,
      redeclaredLibraryTypeSentence(name),
    );
  });
});

describe('a statement that reaches a refused name', () => {
  it.each([
    'const u = uniform<vec3f>();\nfunction h(): f32 { return u.q; }',
    'const u = uniform<vec3f>(), w = uniform<f32>();\nfunction h(): f32 { return u.q + w; }',
    'let acc: vec3f = { q: 1. };\nfunction h(): f32 { return acc.q; }',
    'const mk = (): vec3f => ({ q: 1. });\nfunction h(): f32 { return mk().q; }',
    'class S implements vec3f { q: f32 = 1. }\nfunction h(): f32 { return new S().q; }',
    'class S extends vec3f { z: f32 = 1. }\nfunction h(): f32 { return S.nope; }',
  ])('shows no error of TypeScript: %s', (source) => {
    const { editor } = bothHalves(`${U}interface vec3f { q: f32 }\n${source}${AFTER}`);
    expect(editor.filter((line) => line.startsWith('typescript'))).toEqual([]);
  });

  it('keeps the error for a name that is not found', () => {
    const { editor } = bothHalves(`${U}interface vec3 extends A.B {}${AFTER}`);
    expect(editor.filter((line) => line.startsWith('typescript 2503'))).toHaveLength(1);
  });
});

describe('a generic interface as a base', () => {
  it('keeps the reports of the compiler', () => {
    const { compiler, editor } = bothHalves(
      `${U}interface P<T> { xy: T }\ninterface vec3 extends P<vec2> {}\nfunction h(v: vec3): f32 { return v.x; }`,
    );
    expect(compiler.map((line) => line.split(':')[0])).toEqual([
      'typeshade TS8010',
      'typeshade TS8010',
    ]);
    expect(editor).toEqual([...compiler]);
  });
});

describe('the errors beside a refused interface stay', () => {
  const refused = 'interface vec3 { extra: f32 }\n';
  const added = addedLibraryTypeSentence('vec3', '"vec3" has no member "extra".');
  const sentence = `typeshade TS8023: ${added}`;
  const mismatch =
    'typeshade TS8003: Type mismatch: cannot assign f32 to bool. Types must match, or cast with bool().';
  const typescript = "typescript 2322: Type 'number' is not assignable to type 'boolean'.";
  const unknown =
    'typeshade TS8004: Unknown function "nope". Declare it in this file, or import it from another shader module.';

  it('in a function that does not write the name, from both halves', () => {
    const { compiler, editor } = bothHalves(
      `${U}${refused}function h(): void { let b: bool = true; b = 1.; }`,
    );
    expect(compiler).toEqual([sentence, mismatch]);
    expect(editor).toEqual([sentence, typescript, mismatch]);
  });

  it.each([
    ['function h(v: vec3): void { nope(); }', unknown],
    ['function h(): void { const v = vec3(1.); let b: bool = true; b = 1.; }', mismatch],
  ])('in a function that reaches the name: %s', (source, report) => {
    const { compiler, editor } = bothHalves(U + refused + source);
    expect(compiler).toEqual([sentence, report]);
    expect(editor).toEqual([sentence, report]);
  });
});

describe('the statement that the refusal offers', () => {
  it.each([
    ['type f32 = i32;', 'f32', 'v + v'],
    ['interface vec3 { extra: i32 }', 'vec3', 'v.extra'],
    ['class Console { q: i32 = 1; }', 'Console', 'v.q'],
  ])('makes the declaration the file type: %s', (declaration, name, value) => {
    const source = `"use typeshade";\n${declaration}\nfunction f(v: ${name}): i32 { return ${value}; }\n`;
    const { compiler } = bothHalves(source);
    expect(compiler[0]).toContain('or write "export {};" to make this file a module of its own.');
    bothTake(`${source}export {};\n`);
  });
});
