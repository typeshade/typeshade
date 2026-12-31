import { KNOWN_MEMBERS, MEMBERS } from './members.js';
import { BINDINGS, HOLDERS } from './places.js';
import type { Site } from './programs.js';
import type { Difference, Reading } from './readings.js';
import { KNOWN_USES, USES } from './uses.js';

export interface KnownDifference {
  readonly cause: string;
  readonly wrong: 'compile()' | 'the editor';
  readonly issue?: number;
  readonly codes: Difference;
  readonly examples: readonly (readonly Site[])[];
  readonly covers?: (site: Site) => boolean;
}

const codeOf = (line: string): string => line.split(':')[0]!;

export const codesOf = ({ compiler, editor }: Difference): Difference => ({
  compiler: compiler.map(codeOf),
  editor: editor.map(codeOf),
});

function named<T extends { readonly name: string }>(items: readonly T[], name: string): T {
  const item = items.find((one) => one.name === name);
  if (item === undefined) throw new Error(`the matrix has no "${name}"`);
  return item;
}

const SELF = 'the binding itself';
const READ = 'reads a member';

const at = (
  use: string,
  member = 'a public field',
  binding = 'uniform<T>',
  holder = SELF,
): Site => ({
  member: named([...MEMBERS, ...KNOWN_MEMBERS], member),
  binding: named(BINDINGS, binding),
  holder: named(HOLDERS, holder),
  use: named([...USES, ...KNOWN_USES], use),
});

const compiler = (...codes: string[]): Difference => ({ compiler: codes, editor: [] });
const editor = (...codes: string[]): Difference => ({ compiler: [], editor: codes });
const isStorage = ({ binding }: Site): boolean =>
  /^storage<T(, "read_write")?>$/.test(binding.name);

export const KNOWN_DIFFERENCES: readonly KnownDifference[] = [
  {
    cause: 'an inferred copy of a vector or a matrix in a read-only binding stays read-only',
    wrong: 'the editor',
    codes: editor('typescript 2540'),
    examples: [
      [at('writes a member of a copy', 'vec4')],
      [at('writes a member of a copy', 'mat4x4', 'storage<T, "read">')],
    ],
    covers: ({ use, member, binding }) =>
      use.name === 'writes a member of a copy' && member.value !== undefined && binding.readOnly,
  },
  {
    cause: 'a T[] or a tuple in a read-only binding is not assignable to its written type',
    wrong: 'the editor',
    codes: editor('typescript 4104'),
    examples: [
      [at('binds what holds it', 'the scalar f32', 'storage<T, "read">', 'an element of T[]')],
      [at('passes what holds it', 'vec4', 'uniform<T>', 'an element of a tuple')],
    ],
    covers: ({ use, binding, holder }) =>
      ['binds what holds it', 'passes what holds it'].includes(use.name) &&
      ['an element of T[]', 'an element of a tuple'].includes(holder.name) &&
      binding.readOnly,
  },
  {
    cause: 'a spread of an object takes the getters of its class',
    wrong: 'compile()',
    codes: editor('typescript 2339'),
    examples: [[at('spreads it', 'a getter', 'a module variable')]],
    covers: ({ use, member }) => use.name === 'spreads it' && /\bget n\(/.test(member.decls),
  },
  {
    cause: 'an instance of a generic class in an array literal is an unknown type',
    wrong: 'the editor',
    codes: editor('TS8002'),
    examples: [
      [at('puts it in an array literal', 'a generic class')],
      [at('puts it in an array literal', 'a generic class with a private field', 'storage<T>')],
    ],
    covers: ({ use, member }) =>
      use.name === 'puts it in an array literal' && member.name.startsWith('a generic class'),
  },
  {
    cause: 'the spread of an indexed element beside a write is refused twice',
    wrong: 'compile()',
    codes: compiler('TS8099'),
    examples: [
      [
        at(
          'spreads it',
          'a field with no written type',
          'storage<T, "read">',
          'an element of an array',
        ),
        at(
          'writes a member of a copy',
          'a field with no written type',
          'a module variable',
          'an element of an array in a field',
        ),
      ],
    ],
    covers: ({ use, holder }) => use.name === 'spreads it' && holder.path.includes('[i]'),
  },
  {
    cause: 'a write to a getter with no setter is reported by TypeScript too',
    wrong: 'the editor',
    codes: editor('typescript 2540'),
    examples: [
      [at('writes a member (1)', 'a getter', 'a module variable')],
      [at('writes it through a parameter', 'a getter')],
    ],
    covers: ({ use, member }) =>
      use.name.startsWith('writes') && member.name.startsWith('a getter'),
  },
  {
    cause: 'an array that a uniform cannot align is refused by the backend alone',
    wrong: 'the editor',
    codes: compiler('TS8015'),
    examples: [
      [at(READ, 'the scalar f32', 'uniform<T>', 'an element of an array')],
      [at(READ, 'a public array<array<vec4, 2>, 2> field')],
    ],
  },
  {
    cause: 'a whole write to a "read_write" storage value is a write to a const',
    wrong: 'the editor',
    issue: 2807,
    codes: editor('typescript 2588'),
    examples: [[at('writes it whole', 'vec4', 'storage<T, "read_write">')]],
    covers: (site) =>
      site.use.name === 'writes it whole' && site.holder.name === SELF && isStorage(site),
  },
  {
    cause: 'a read of a type parameter with no constraint',
    wrong: 'compile()',
    issue: 2778,
    codes: editor('typescript 7053'),
    examples: [[at('reads a member of a type parameter', 'mat4x4')]],
    covers: ({ use, member }) =>
      use.name === 'reads a member of a type parameter' && member.value === 'matrix',
  },
  {
    cause: 'a second type argument of override',
    wrong: 'compile()',
    issue: 3378,
    codes: editor('typescript 2314'),
    examples: [[at(READ, 'the scalar f32', 'override<T, 2.>')]],
    covers: ({ binding }) => binding.name === 'override<T, 2.>',
  },
  {
    cause: 'a read before the declaration of a local of its name',
    wrong: 'compile()',
    issue: 3296,
    codes: editor('typescript 2448'),
    examples: [[at('reads it before a local of its name', 'the scalar f32')]],
  },
  {
    cause: 'new Array(n).fill of a scalar',
    wrong: 'the editor',
    issue: 3253,
    codes: editor('typescript 2322'),
    examples: [[at('fills an array with it', 'the scalar f32')]],
  },
  {
    cause: 'new Array(n).fill of a vector',
    wrong: 'the editor',
    issue: 3017,
    codes: editor('typescript 2322', 'typescript 2344'),
    examples: [[at('fills an array with it', 'vec4')]],
  },
  {
    cause: 'a list assignment that ends a narrowing',
    wrong: 'compile()',
    issue: 2983,
    codes: editor('typescript 18048'),
    examples: [[at('ends its narrowing with a list assignment')]],
  },
  {
    cause: 'an optional value for a required parameter of a function type',
    wrong: 'compile()',
    issue: 2868,
    codes: editor('typescript 2345'),
    examples: [[at('passes an optional of it to a function value', 'the scalar f32')]],
  },
  {
    cause: 'a default of a local function beside a held function',
    wrong: 'compile()',
    issue: 2639,
    codes: compiler('TS8015'),
    examples: [[at('makes it a default beside a held function')]],
  },
  {
    cause: 'a function value in the condition of a loop',
    wrong: 'compile()',
    issue: 3364,
    codes: compiler('TS8015'),
    examples: [[at('passes it to a held function in a loop condition')]],
  },
  {
    cause: 'a type argument of a method that declares none',
    wrong: 'compile()',
    issue: 3076,
    codes: editor('typescript 2558'),
    examples: [[at(READ, 'a method with a type argument it does not declare')]],
  },
  {
    cause: 'an element of a matrix product',
    wrong: 'the editor',
    issue: 3132,
    codes: editor('typescript 7053'),
    examples: [[at(READ, 'an element of a matrix product')]],
  },
  {
    cause: 'the type argument of a matrix that is not square',
    wrong: 'the editor',
    issue: 3133,
    codes: editor('typescript 2315'),
    examples: [[at(READ, 'a public mat2x3<f32> field')]],
  },
  {
    cause: 'an extra type argument of a vector',
    wrong: 'compile()',
    issue: 3246,
    codes: editor('typescript 2315'),
    examples: [[at(READ, 'a public vec3<f32, f32> field')]],
  },
  {
    cause: 'an extra type argument of a matrix or an array',
    wrong: 'compile()',
    issue: 3246,
    codes: editor('typescript 2707'),
    examples: [
      [at(READ, 'a public mat3<f32, f32> field')],
      [at(READ, 'a public array<f32, 3, 4> field')],
    ],
  },
  {
    cause: 'a static field of vector arithmetic',
    wrong: 'the editor',
    issue: 2592,
    codes: editor('typescript 2339'),
    examples: [[at(READ, 'a static field of vector arithmetic')]],
  },
  {
    cause: 'a method with no body',
    wrong: 'compile()',
    issue: 2588,
    codes: editor('typescript 2391'),
    examples: [[at(READ, 'a method with no body')]],
  },
];

const sameCodes = (a: readonly string[], b: readonly string[]): boolean =>
  [...new Set(a)].join() === [...new Set(b)].join();

const same = (a: Difference, b: Difference): boolean =>
  sameCodes(a.compiler, b.compiler) && sameCodes(a.editor, b.editor);

export function isKnown({ sites, compiler, editor }: Reading, difference: Difference): boolean {
  const codes = codesOf(difference);
  const covers = (site: Site): boolean =>
    KNOWN_DIFFERENCES.some((known) => known.covers?.(site) && same(known.codes, codes));
  const isRefusedByBoth = compiler.length > 0 && editor.length > 0;
  return isRefusedByBoth ? sites.some(covers) : sites.every(covers);
}
