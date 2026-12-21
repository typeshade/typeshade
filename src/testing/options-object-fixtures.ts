import { expect } from 'bun:test';
import { bothTake, type BothHalves } from './both-halves.js';
import { USE, sameModule } from './option-value-fixtures.js';

export interface OptionPlace {
  readonly name: string;
  readonly key: 'invariant' | 'interpolate';
  readonly value: string;
  readonly attribute: string;
  readonly source: (aliases: string, options: string) => string;
}

const fragmentEntry = (result: string, aliases: string): string =>
  `${USE}${aliases}\n@fragment export function fs(): ${result} { return vec4(1); }`;

export const POSITION_PLACES: readonly OptionPlace[] = [
  {
    name: 'a vertex position result',
    key: 'invariant',
    value: 'true',
    attribute: '@invariant @builtin(position)',
    source: (aliases, options) =>
      `${USE}${aliases}\n@vertex export function vs(): builtin<"position", ${options}> { return vec4(0); }`,
  },
  {
    name: 'a struct field position',
    key: 'invariant',
    value: 'true',
    attribute: '@invariant @builtin(position)',
    source: (aliases, options) =>
      `${USE}${aliases}\nclass VOut { pos: builtin<"position", ${options}>; }\n` +
      '@vertex export function vs(): VOut { return new VOut(); }',
  },
  {
    name: 'a fragment position parameter',
    key: 'invariant',
    value: 'true',
    attribute: '@invariant @builtin(position)',
    source: (aliases, options) =>
      `${USE}${aliases}\n@fragment export function fs(p: builtin<"position", ${options}>): location<0, vec4> { return p; }`,
  },
];

export const LOCATION_PLACES: readonly OptionPlace[] = [
  {
    name: 'a fragment location result',
    key: 'interpolate',
    value: '"flat"',
    attribute: '@interpolate(flat)',
    source: (aliases, options) => fragmentEntry(`location<0, vec4, ${options}>`, aliases),
  },
  {
    name: 'a struct field location',
    key: 'interpolate',
    value: '"flat"',
    attribute: '@interpolate(flat)',
    source: (aliases, options) =>
      `${USE}${aliases}\nclass VOut { pos: builtin<"position">; v: location<0, f32, ${options}>; }\n` +
      '@vertex export function vs(): VOut { return new VOut(); }',
  },
  {
    name: 'a fragment location parameter',
    key: 'interpolate',
    value: '"flat"',
    attribute: '@interpolate(flat)',
    source: (aliases, options) =>
      `${USE}${aliases}\n@fragment export function fs(a: location<0, f32, ${options}>): location<0, vec4> { return vec4(a); }`,
  },
];

export const ALL_PLACES: readonly OptionPlace[] = [...POSITION_PLACES, ...LOCATION_PLACES];

export interface NamedForm {
  readonly form: string;
  readonly aliases: string;
  readonly options: string;
}

export function namedForms(key: string, value: string): readonly NamedForm[] {
  const member = `${key}: ${value}`;
  return [
    { form: 'an alias', aliases: `type O = { ${member} };`, options: 'O' },
    { form: 'a chain', aliases: `type O0 = { ${member} };\ntype O = O0;`, options: 'O' },
    { form: 'an interface', aliases: `interface O { ${member} }`, options: 'O' },
    { form: 'a class of option fields', aliases: `class O { ${member}; }`, options: 'O' },
    {
      form: 'an alias of a class',
      aliases: `class C { ${member}; }\ntype O = C;`,
      options: 'O',
    },
    {
      form: 'an interface that extends one',
      aliases: `interface B { ${member} }\ninterface O extends B {}`,
      options: 'O',
    },
    { form: 'a generic alias', aliases: `type Opt<T> = { ${key}: T };`, options: `Opt<${value}>` },
    {
      form: 'a generic alias with a constraint',
      aliases: `type Opt<T extends ${value}> = { ${key}: T };`,
      options: `Opt<${value}>`,
    },
    {
      form: 'a generic alias with a default, written without its argument',
      aliases: `type Opt<T extends ${value} = ${value}> = { ${key}: T };`,
      options: 'Opt',
    },
    {
      form: 'a generic alias with a default, written with its argument',
      aliases: `type Opt<T extends ${value} = ${value}> = { ${key}: T };`,
      options: `Opt<${value}>`,
    },
    {
      form: 'an intersection with the same value twice',
      aliases: `type A = { ${member} };\ntype B = { ${member} };`,
      options: 'A & B',
    },
    {
      form: 'an alias of an intersection',
      aliases: `type A = { ${member} };\ntype B = { ${member} };\ntype O = A & B;`,
      options: 'O',
    },
    {
      form: 'an intersection in place with the same value twice',
      aliases: '',
      options: `{ ${member} } & { ${member} }`,
    },
    {
      form: 'an intersection with an empty object',
      aliases: `type A = { ${member} };`,
      options: 'A & {}',
    },
    { form: 'an optional member', aliases: `type O = { ${key}?: ${value} };`, options: 'O' },
    {
      form: 'a value that is an alias',
      aliases: `type V = ${value};\ntype O = { ${key}: V };`,
      options: 'O',
    },
    { form: 'parentheses', aliases: `type O = { ${member} };`, options: '(O)' },
  ];
}

export const STRUCT_NAMES = /\bstruct (O|O0|A|B|C|Opt)\b/;

export function takesLikeInPlace(
  place: OptionPlace,
  form: NamedForm,
): { named: BothHalves; inPlace: BothHalves } {
  const named = bothTake(place.source(form.aliases, form.options));
  const inPlace = bothTake(place.source('', `{ ${place.key}: ${place.value} }`));
  sameModule(named, inPlace);
  expect(named.result.wgsl).toContain(place.attribute);
  expect(named.result.wgsl).not.toMatch(STRUCT_NAMES);
  return { named, inPlace };
}

export const TEXT_X = (written: string): string =>
  `"${written}" stands where options stand, which is not supported yet. Write the options in ` +
  'place, or as a type alias or an interface of option names: { interpolate: "flat" }.';

export const TEXT_N = (written: string): string =>
  `"${written}" stands where options stand, and it is not an object type. Write the options as ` +
  'an object type: { interpolate: "flat" }.';

export const TEXT_U = (written: string): string =>
  `"${written}" is a union of option types, which is more than one set of options. A union ` +
  'does not say which set the program means. Write one set of options.';

export const TEXT_K = (written: string, key: string): string =>
  `"${written}" stands where options stand, and "${key}" is not an option. The options are ` +
  `interpolate, invariant and blend_src. Remove "${key}".`;

export const TEXT_C1 = (written: string, key: string, first: string, second: string): string =>
  `"${written}" gives ${key} two values, ${first} and ${second}, so no value is both. Write the ` +
  'option once.';

export const otherValue = (place: OptionPlace): string =>
  place.key === 'invariant' ? 'false' : '"linear"';
