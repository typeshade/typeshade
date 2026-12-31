// The refusals of the test shader gate (`scripts/test-shaders.ts`) that are known, each with its
// reason. The gate fails on a refusal that no entry covers, and on an entry that covers none: the
// pull request that fixes a cause removes its entries. Add no entry for a new refusal: fix it.
//
// The list holds what the gate found on `main` on 2026-12-31. An entry covers each refusal of its
// test file with its message, so name a part of the program where the file has many.

export interface KnownRefusal {
  /** The test file whose program is refused, relative to the root. */
  readonly test: string;
  readonly by: 'tint' | 'webgl2';
  /** A part of the compiler's message. */
  readonly message: string;
  /** A part of the program, for a file that holds the programs of many issues. */
  readonly program?: string;
  /** `bug`: the compiler is wrong, and `reason` names the open issue, or says that there is none.
   *  `deliberate`: the test wants a program that this target cannot take. */
  readonly why: 'bug' | 'deliberate';
  readonly reason: string;
}

const ISSUE_CASES = 'src/testing/issue-cases.test.ts';

const NO_ISSUE = 'no issue yet: ';
const NESTED_LISTS =
  `${NO_ISSUE}a list of lists reaches GLSL ES 3.00 as an array of arrays, with no diagnostic ` +
  '(`let a = array<array<f32, 30>, 30>()` in a fragment entry)';
const LARGE_LIST =
  `${NO_ISSUE}a list that WebGL2 cannot hold in a private variable gets no warning ` +
  '(`const a = array<f32, 65535>()` in a fragment entry)';

const inEach = (
  tests: readonly string[],
  entry: Omit<KnownRefusal, 'test'>,
): readonly KnownRefusal[] => tests.map((test) => ({ test, ...entry }));

const inIssue = (
  issue: number,
  program: string,
  messages: readonly (readonly [KnownRefusal['by'], string])[],
): readonly KnownRefusal[] =>
  messages.map(([by, message]) => ({
    test: ISSUE_CASES,
    by,
    message,
    program,
    why: 'bug',
    reason: `#${issue}`,
  }));

export const KNOWN: readonly KnownRefusal[] = [
  ...inEach(
    [
      'src/compiler/ts/large-zero/large-zero.test.ts',
      'src/compiler/ts/large-zero/large-zero-places.test.ts',
      'src/compiler/ts/large-zero/large-zero-sweep.test.ts',
      'src/language-service/hover/declaration-line.test.ts',
    ],
    { by: 'webgl2', message: 'arrays of arrays supported in', why: 'bug', reason: NESTED_LISTS },
  ),
  ...inEach(
    [
      'src/compiler/ts/large-zero/large-zero.test.ts',
      'src/compiler/ts/large-zero/large-zero-sweep.test.ts',
      'src/compiler/ts/lower/class-methods/construct-absent-union.test.ts',
      'src/compiler/ts/type-map-invariants.test.ts',
    ],
    {
      by: 'webgl2',
      message: 'Size of declared private variable exceeds',
      why: 'bug',
      reason: LARGE_LIST,
    },
  ),
  ...inEach(
    [
      'src/compiler/ts/lower/optional-values/flat-chain.test.ts',
      'src/compiler/ts/narrowing/clearing.test.ts',
      'src/compiler/ts/object-share/mixes-in-an-object.test.ts',
      'src/compiler/ts/sequence/given-steps.test.ts',
    ],
    {
      by: 'webgl2',
      message: 'exceeds maximum allowed nesting level of 4',
      why: 'bug',
      reason: '#3152',
    },
  ),
  {
    test: 'src/core/passes/const-expr-floats.test.ts',
    by: 'webgl2',
    message: "'_idiv' : no matching overloaded function found",
    why: 'bug',
    reason: '#2842',
  },
  {
    test: 'src/core/backends/glsl/constant-initializers.test.ts',
    by: 'webgl2',
    message: 'no matching overloaded function found',
    why: 'bug',
    reason: '#2789',
  },
  {
    test: 'src/core/passes/error-record.test.ts',
    by: 'tint',
    message: "'dpdx' must only be called from uniform control flow",
    why: 'bug',
    reason: '#2790',
  },
  {
    test: 'src/core/passes/uniformity/choice.test.ts',
    by: 'tint',
    message: "'dpdx' must only be called from uniform control flow",
    why: 'bug',
    reason: '#3435: the field that holds a captured value makes the choice not uniform for Tint',
  },
  {
    test: 'src/compiler/ts/lower/default-readers.test.ts',
    by: 'tint',
    message: 'cannot take the address of value of type',
    why: 'bug',
    reason: '#2655, #2836',
  },
  {
    test: 'src/compiler/ts/lower/default-readers.test.ts',
    by: 'webgl2',
    message: 'l-value required',
    why: 'bug',
    reason: '#2655, #2836',
  },
  {
    test: 'src/compiler/ts/type-map/circular-aliases.test.ts',
    by: 'tint',
    message: 'cyclic dependency found',
    why: 'bug',
    reason: '#2834',
  },
  {
    test: 'src/compiler/ts/lost-writes.test.ts',
    by: 'tint',
    message: 'maximum parser recursive depth reached',
    why: 'bug',
    reason: `${NO_ISSUE}a sum of some hundred terms is written with one pair of parentheses in the other`,
  },
  ...(['tint', 'webgl2'] as const).map((by): KnownRefusal => ({
    test: 'src/language-service/module-variable-diagnostics.test.ts',
    by,
    message: "'Cell'",
    why: 'bug',
    reason: `${NO_ISSUE}\`compile()\` takes a generic alias with no type argument (\`type Cell<T> = T\`, \`x: Cell\`), and only the editor refuses it`,
  })),
  {
    test: 'src/compiler/ts/lower/endless-loop-folded.test.ts',
    by: 'webgl2',
    message: 'Infinite loop detected in the shader',
    why: 'deliberate',
    reason: 'the loop never ends, and the test holds that its function still ends in a return',
  },
  ...inEach(
    ['src/compiler/ts/location-range.test.ts', 'src/compiler/ts/lower/return-location.test.ts'],
    {
      by: 'webgl2',
      message: 'output location must be < MAX_DRAW_BUFFERS',
      why: 'deliberate',
      reason: 'the test holds the range of the number, and no device has so many targets',
    },
  ),
  {
    test: 'src/compiler/ts/location-range.test.ts',
    by: 'webgl2',
    message: 'Attribute location out of range',
    why: 'deliberate',
    reason: 'the test holds the range of the number, and no device has so many attributes',
  },
  ...inIssue(2755, 'function mab(): AB', [
    ['tint', 'type in structure constructor does not match'],
    ['webgl2', 'Structure constructor arguments do not match'],
  ]),
  ...inIssue(2834, 'type P = { a: P } | f32;', [
    ['tint', 'cyclic dependency found'],
    ['webgl2', 'syntax error'],
  ]),
  ...inIssue(2867, 'let n = 100.;', [
    ['tint', "unresolved value 'n_1'"],
    ['webgl2', "'n_1' : undeclared identifier"],
  ]),
  ...inIssue(2947, 'binding: 2147483647', [['tint', 'cannot be represented as']]),
  ...['dpdxCoarse', 'dpdxFine', 'dpdyCoarse', 'dpdyFine', 'fwidthCoarse', 'fwidthFine'].flatMap(
    (fn) =>
      inIssue(3130, `const K: f32 = ${fn}(1.);`, [
        ['tint', 'const initializer requires a const-expression'],
        ...(fn.endsWith('Coarse') ? [['webgl2', 'assigning non-constant to'] as const] : []),
      ]),
  ),
  ...inIssue(3130, 'let g: f32 = dpdxCoarse(1.);', [
    ['tint', 'var initializer requires an override-expression'],
    ['webgl2', 'global variable initializers must be constant expressions'],
  ]),
  ...inIssue(3161, 'w.slice()', [['tint', 'override-sized arrays can only be used in']]),
  ...inIssue(3161, 'structuredClone(w)', [['tint', 'override-sized arrays can only be used in']]),
  ...inIssue(3161, 'w = [3., 4.]', [['tint', 'cannot construct an array']]),
  ...inIssue(3359, 'default: { if (lid.x > 0) { break; } break; }', [
    ['tint', "'workgroupBarrier' must only be called from uniform control flow"],
  ]),
  ...inIssue(3435, 'function pick(k: f32)', [
    ['tint', "'dpdx' must only be called from uniform control flow"],
  ]),
];
