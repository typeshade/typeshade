export interface BindingKind {
  readonly name: string;
  readonly readOnly: boolean;
  readonly only?: 'scalars' | 'values';
  readonly declare: (name: string, type: string) => string;
}

export interface HolderKind {
  readonly name: string;
  readonly decls?: (holder: string, type: string) => string;
  readonly type: (type: string, holder: string) => string;
  readonly path: string;
  readonly list?: string;
  readonly bindings?: RegExp;
}

export const BINDINGS: readonly BindingKind[] = [
  { name: 'uniform<T>', readOnly: true, declare: (b, t) => `declare const ${b}: uniform<${t}>;` },
  { name: 'uniform<T>()', readOnly: true, declare: (b, t) => `const ${b} = uniform<${t}>();` },
  {
    name: 'group<1, uniform<T>>',
    readOnly: true,
    declare: (b, t) => `declare const ${b}: group<1, uniform<${t}>>;`,
  },
  { name: 'storage<T>', readOnly: false, declare: (b, t) => `declare const ${b}: storage<${t}>;` },
  {
    name: 'storage<T, "read">',
    readOnly: true,
    declare: (b, t) => `declare const ${b}: storage<${t}, "read">;`,
  },
  {
    name: 'storage<T, "read">()',
    readOnly: true,
    declare: (b, t) => `const ${b} = storage<${t}, "read">();`,
  },
  {
    name: 'storage<T, "read_write">',
    readOnly: false,
    declare: (b, t) => `declare const ${b}: storage<${t}, "read_write">;`,
  },
  { name: 'workgroup<T>', readOnly: false, declare: (b, t) => `let ${b}: workgroup<${t}>;` },
  { name: 'a module variable', readOnly: false, declare: (b, t) => `let ${b}: ${t};` },
  {
    name: 'extern<T>',
    readOnly: true,
    only: 'values',
    declare: (b, t) => `declare const ${b}: extern<${t}>;`,
  },
  {
    name: 'override<T>',
    readOnly: true,
    only: 'scalars',
    declare: (b, t) => `declare const ${b}: override<${t}>;`,
  },
  {
    name: 'override<T, 2.>',
    readOnly: true,
    only: 'scalars',
    declare: (b, t) => `declare const ${b}: override<${t}, 2.>;`,
  },
];

const own = (type: string): string => type;
const holder = (_: string, name: string): string => name;
const grouped = (type: string): string => (/^[\w<>, ]+$/.test(type) ? type : `(${type})`);

export const HOLDERS: readonly HolderKind[] = [
  { name: 'the binding itself', type: own, path: '' },
  { name: 'a field', decls: (h, t) => `class ${h} { a!: ${t}; }`, type: holder, path: '.a' },
  {
    name: 'a field of a field',
    decls: (h, t) => `class ${h}In { a!: ${t}; } class ${h} { h!: ${h}In; }`,
    type: holder,
    path: '.h.a',
  },
  {
    name: 'a field beside a private field',
    decls: (h, t) => `class ${h} { private z!: f32; a!: ${t}; }`,
    type: holder,
    path: '.a',
  },
  { name: 'an element of an array', type: (t) => `array<${t}, 2>`, path: '[i]', list: '' },
  {
    name: 'an element of T[]',
    type: (t) => `${grouped(t)}[]`,
    path: '[i]',
    list: '',
    bindings: /^storage/,
  },
  {
    name: 'an element of an array in a field',
    decls: (h, t) => `class ${h} { list!: array<${t}, 2>; }`,
    type: holder,
    path: '.list[1]',
    list: '.list',
  },
  {
    name: 'an element of an array of arrays',
    type: (t) => `array<array<${t}, 2>, 2>`,
    path: '[i][1]',
    list: '[1]',
  },
  {
    name: 'a field of a generic class',
    decls: (h, t) => `class ${h}Of<T> { v!: T; w!: f32; } type ${h} = ${h}Of<${t}>;`,
    type: holder,
    path: '.v',
  },
  {
    name: 'a field of an interface',
    decls: (h, t) => `interface ${h} { a: ${t}; }`,
    type: holder,
    path: '.a',
  },
  { name: 'an element of a tuple', type: (t) => `[${t}, ${t}]`, path: '[1]' },
];
