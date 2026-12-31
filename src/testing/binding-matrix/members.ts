export interface MemberKind {
  readonly name: string;
  readonly decls: string;
  readonly type?: string;
  readonly made?: string;
  readonly read: (value: string) => string;
  readonly writes?: (value: string) => readonly string[];
  readonly parent?: string;
  readonly inUniform?: 'lists' | 'never';
  readonly value?: 'scalar' | 'vector' | 'matrix';
}

const field = (value: string): string => `${value}.n`;
const setField = (value: string): readonly string[] => [`${value}.n = 1.;`, `${value}.n += 1.;`];

const holding = (name: string, members: string, rest: Partial<MemberKind> = {}): MemberKind => ({
  name,
  decls: `class A { ${members} }`,
  read: field,
  writes: setField,
  ...rest,
});

const typed = (
  type: string,
  read: string,
  write: string,
  decls = '',
  inUniform?: MemberKind['inUniform'],
): MemberKind => ({
  inUniform,
  name: `a public ${type} field`,
  decls: `${decls}class A { n!: ${type}; }`,
  read: (value) => `${value}.${read}`,
  writes: (value) => [`${value}.${write};`],
});

export const MEMBERS: readonly MemberKind[] = [
  holding('a public field', 'n: f32 = 1.;'),
  holding('a field with no written type', 'n = f32(1.);'),
  holding('a parameter property', 'constructor(public n: f32) {}', { made: 'new A(1.)' }),
  holding('a private field', 'private k: f32 = 1.; n: f32 = 2.;'),
  holding('a protected field', 'protected k: f32 = 1.; n: f32 = 2.;'),
  holding('a #x field', '#k: f32 = 1.; n: f32 = 2.;'),
  holding('a private parameter property', 'constructor(private k: f32, public n: f32) {}', {
    made: 'new A(1., 2.)',
  }),
  holding('private fields alone', 'private k: f32 = 1.; get n(): f32 { return this.k; }', {
    writes: undefined,
  }),
  holding('a readonly field', 'readonly n: f32 = 1.;'),
  holding('a getter', 'k: f32 = 1.; get n(): f32 { return this.k; }'),
  holding('a getter with no written type', 'k: f32 = 1.; get n() { return this.k; }'),
  holding(
    'a getter and a setter',
    'k: f32 = 1.; get n(): f32 { return this.k; } set n(v: f32) { this.k = v; }',
  ),
  holding('a method', 'k: f32 = 1.; n(): f32 { return this.k; }', {
    read: (value) => `${value}.n()`,
    writes: (value) => [`${value}.k = 1.;`],
  }),
  holding(
    'a method that writes',
    'k: f32 = 1.; n(): f32 { return this.k; } set(v: f32): void { this.k = v; }',
    {
      read: (value) => `${value}.n()`,
      writes: (value) => [`${value}.set(1.);`],
    },
  ),
  holding('a method over its own class', 'n: f32 = 1.; add(o: A): f32 { return this.n + o.n; }', {
    read: (value) => `${value}.add(${value})`,
  }),
  holding('a method that returns this', 'n: f32 = 1.; me(): this { return this; }', {
    read: (value) => `${value}.me().n`,
  }),
  holding('a generic method', 'n: f32 = 1.; as<T>(v: T): T { return v; }', {
    read: (value) => `${value}.as(${value}.n)`,
  }),
  holding(
    'a private method',
    'n: f32 = 1.; private k(): f32 { return this.n; } m(): f32 { return this.k(); }',
    {
      read: (value) => `${value}.m()`,
    },
  ),
  holding(
    'a private getter',
    'n: f32 = 1.; private get k(): f32 { return this.n; } m(): f32 { return this.k; }',
    {
      read: (value) => `${value}.m()`,
    },
  ),
  holding('a static field', 'static readonly S: f32 = 2.; n: f32 = 1.;', {
    read: (value) => `(${value}.n * A.S)`,
  }),
  holding('a private static field', 'private static readonly S: f32 = 2.; n: f32 = 1.;'),
  typed('i32', 'n', 'n = 1'),
  typed('u32', 'n', 'n = 1'),
  typed('bool', 'n', 'n = true'),
  typed('f64', 'n', 'n = f64(1.)'),
  typed('vec4', 'n.x', 'n.xy = vec2(1.)', '', 'lists'),
  typed('vec3f64', 'n.x', 'n.x = f64(1.)'),
  typed('mat4x4', 'n[1].x', 'n[1] = vec4(1.)', '', 'lists'),
  typed('array<vec4, 2>', 'n[1].x', 'n[1].y = 1.', '', 'lists'),
  typed('array<array<vec4, 2>, 2>', 'n[1][0].x', 'n[1][0].x = 1.', '', 'never'),
  typed('{ q: f32 }', 'n.q', 'n.q = 1.'),
  typed('E', 'n', 'n = E.Y', 'enum E { X, Y } '),
  typed('Mode', 'n', 'n = 1', 'type Mode = 0 | 1; '),
  typed('P', 'n.v', 'n.v = 1.', 'class P { v: f32 = 1.; } '),
  typed(
    'Hid',
    'n.v',
    'n.w = 1.',
    'class Hid { private k: f32 = 1.; w: f32 = 1.; get v(): f32 { return this.k; } } ',
  ),
  typed('Record<"x" | "y", f32>', 'n.x', 'n.x = 1.'),
  {
    name: 'an interface',
    decls: 'interface A { n: f32; }',
    made: '{ n: 1. }',
    read: field,
    writes: setField,
  },
  {
    name: 'an interface with a method',
    decls:
      'interface A { n: f32; m(): f32; } class C implements A { n: f32 = 1.; m(): f32 { return this.n; } }',
    type: 'C',
    parent: 'A',
    read: (value) => `${value}.m()`,
    writes: setField,
  },
  {
    name: 'an object type',
    decls: 'type A = { n: f32; readonly r: f32 };',
    made: '{ n: 1., r: 2. }',
    read: field,
    writes: setField,
  },
  {
    name: 'a type alias of a class with a private field',
    decls: 'class C { private k: f32 = 1.; n: f32 = 2.; } type A = C;',
    made: 'new C()',
    read: field,
    writes: setField,
  },
  {
    name: 'an inherited field',
    decls: 'class Base { n: f32 = 1.; } class A extends Base { m: f32 = 2.; }',
    parent: 'Base',
    read: field,
    writes: setField,
  },
  {
    name: 'an inherited private field',
    decls:
      'class Base { private k: f32 = 1.; n: f32 = 2.; get v(): f32 { return this.k; } } class A extends Base { m: f32 = 2.; }',
    parent: 'Base',
    read: (value) => `${value}.v`,
    writes: setField,
  },
  {
    name: 'a private field over a public base',
    decls:
      'class Base { n: f32 = 1.; } class A extends Base { private k: f32 = 2.; get v(): f32 { return this.k; } }',
    parent: 'Base',
    read: (value) => `${value}.v`,
    writes: setField,
  },
  {
    name: 'an abstract base',
    decls:
      'abstract class Base { n: f32 = 1.; abstract v(): f32; } class A extends Base { override v(): f32 { return this.n; } }',
    parent: 'Base',
    read: (value) => `${value}.v()`,
    writes: setField,
  },
  {
    name: 'a generic class',
    decls: 'class G<T> { n!: T; get(): T { return this.n; } }',
    type: 'G<f32>',
    read: (value) => `${value}.get()`,
    writes: setField,
  },
  {
    name: 'a generic class with a private field',
    decls: 'class G<T> { private k!: T; n!: f32; get(): T { return this.k; } }',
    type: 'G<f32>',
    read: (value) => `${value}.get()`,
    writes: setField,
  },
  {
    name: 'a mixin',
    decls:
      'class C { n: f32 = 1.; } function Mix<T extends new (...a: any[]) => C>(B: T) { return class extends B { m: f32 = 2.; }; } class A extends Mix(C) { z: f32 = 3.; }',
    read: field,
    writes: setField,
  },
  ...['f32', 'u32', 'bool', 'f64'].map((type): MemberKind => ({
    name: `the scalar ${type}`,
    decls: '',
    type,
    made: `${type}(1)`,
    value: 'scalar',
    read: (value) => value,
    writes: () => [],
  })),
  {
    name: 'vec4',
    decls: '',
    inUniform: 'lists',
    value: 'vector',
    type: 'vec4',
    made: 'vec4(1.)',
    read: (v) => `${v}.y`,
    writes: (v) => [`${v}.x = 1.;`],
  },
  {
    name: 'vec3u',
    decls: '',
    value: 'vector',
    type: 'vec3u',
    made: 'vec3u(1)',
    read: (v) => `${v}.y`,
    writes: (v) => [`${v}.x = 1;`],
  },
  {
    name: 'vec3f64',
    decls: '',
    value: 'vector',
    type: 'vec3f64',
    made: 'vec3f64(1.)',
    read: (v) => `${v}.y`,
    writes: (v) => [`${v}.x = f64(1.);`],
  },
  {
    name: 'mat4x4',
    decls: '',
    inUniform: 'lists',
    value: 'matrix',
    type: 'mat4x4',
    read: (v) => `${v}[1].y`,
    writes: (v) => [`${v}[1] = vec4(1.);`],
  },
];

export const KNOWN_MEMBERS: readonly MemberKind[] = [
  typed('mat2x3<f32>', 'n[1].x', 'n[1] = vec3(1.)'),
  typed('vec3<f32, f32>', 'n.x', 'n.x = 1.'),
  typed('mat3<f32, f32>', 'n[1].x', 'n[1] = vec3(1.)'),
  typed('array<f32, 3, 4>', 'n[1]', 'n[1] = 1.'),
  holding(
    'a method with a type argument it does not declare',
    'n: f32 = 1.; m(v: f32): f32 { return v; }',
    {
      read: (value) => `${value}.m<f32>(1.)`,
    },
  ),
  holding('a method with no body', 'n: f32 = 1.; m(v: f32): f32;'),
  holding('a static field of vector arithmetic', 'static S = vec3(1.) * 2.; n: f32 = 1.;', {
    read: (value) => `(${value}.n * A.S.x)`,
  }),
  holding('an element of a matrix product', 'n!: mat4x4;', {
    read: (value) => `(${value}.n * ${value}.n)[1].x`,
    writes: undefined,
  }),
];
