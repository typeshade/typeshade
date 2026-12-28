// Verifies: Rule 4.4, Rule 5.2, Rule 9.2, Rule 9.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { F64_BUILTINS } from '../../core/fp64/twins.js';
import type { FuncDecl } from '../../core/ir/nodes.js';
import { fp64Lower } from '../../core/passes/fp64-lower.js';
import { fromWords, toWords, type Value } from '../../core/testing/f64-forms/form.js';
import { bothTake, NO_LIBRARY_WARNING } from '../../testing/both-halves.js';
import { MATH_EXPAND_ALIAS, MATH_FN_ALIAS, MATH_FN_ARITY } from './math-alias.js';
import { isRemovedCall } from './removed-names.js';

type Row = readonly [
  params: string,
  returned: string,
  body: string,
  args: readonly Value[],
  want?: Value,
];
type Rows = Readonly<Record<string, Row>>;
interface Group {
  readonly declared?: string;
  readonly allowedWarnings?: readonly string[];
  readonly rows: Rows;
}

const [A, B] = [2.7000000000000006, -0.7999999999999998];
const V = [0.1, -2.3, 3.4000000000000004];
const W = [1.7000000000000002, 0.6, -0.5];
const M = [1.1, 0.2, -0.3, 2.4000000000000004];
const N = [0.5, -1.7000000000000002, 2.2, 0.9];

const lanes = (of: (x: number, i: number) => number, v: readonly number[] = V): number[] =>
  v.map(of);
const dot = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, x, i) => sum + x * b[i]!, 0);
const product = (m: readonly number[], n: readonly number[]): number[] =>
  [0, 1].flatMap((c) => [0, 1].map((r) => m[r]! * n[2 * c]! + m[2 + r]! * n[2 * c + 1]!));

const CONVERSIONS: Rows = {
  zero: ['', 'f64', 'f64()', [], 0],
  fromSigned: ['n: i32', 'f64', 'f64(n)', [-2147483647], -2147483647],
  fromUnsigned: ['n: u32', 'f64', 'f64(n)', [4294967295], 4294967295],
  fromSingle: ['x: f32', 'f64', 'f64(x)', [0.5], 0.5],
  fromBool: ['c: bool', 'f64', 'f64(c)', [true], 1],
  fromItself: ['a: f64', 'f64', 'f64(a)', [A], A],
  toSigned: ['a: f64', 'i32', 'i32(a)', [-2147483646.75], -2147483646],
  toUnsigned: ['a: f64', 'u32', 'u32(a)', [4294967294.5], 4294967294],
  toBool: ['a: f64', 'bool', 'bool(a)', [B], true],
  toSingle: ['a: f64', 'f32', 'f32(a)', [0.75], 0.75],
  zeroVector2: ['', 'vec2f64', 'vec2f64()', [], [0, 0]],
  zeroVector3: ['', 'vec3f64', 'vec3f64()', [], [0, 0, 0]],
  zeroVector4: ['', 'vec4f64', 'vec4f64()', [], [0, 0, 0, 0]],
  zeroOfTypeArgument: ['', 'vec3f64', 'vec3<f64>()', [], [0, 0, 0]],
  splatOfTypeArgument: ['a: f64', 'vec3f64', 'vec3<f64>(a)', [A], [A, A, A]],
  lanesOfTypeArgument: ['a: f64, b: f64', 'vec2f64', 'vec2<f64>(a, b)', [A, B], [A, B]],
  vectorFromSingles: ['x: vec3', 'vec3f64', 'vec3f64(x)', [[0.5, 1, 2]], [0.5, 1, 2]],
  vectorFromSigned: ['n: vec2i', 'vec2f64', 'vec2f64(n)', [[-7, 16777217]], [-7, 16777217]],
  vectorFromUnsigned: ['n: vec4u', 'vec4f64', 'vec4f64(n)', [[1, 2, 3, 4e9]], [1, 2, 3, 4e9]],
  vectorFromBools: ['c: vec2b', 'vec2f64', 'vec2f64(c)', [[true, false]], [1, 0]],
  vectorFromItself: ['v: vec3f64', 'vec3f64', 'vec3f64(v)', [V], V],
  vectorToSingles: ['v: vec3f64', 'vec3', 'vec3(v)', [[0.5, 1, 2]], [0.5, 1, 2]],
  vectorToSigned: ['v: vec3f64', 'vec3i', 'vec3i(v)', [[-1.5, 2.5, 3]], [-1, 2, 3]],
  vectorToUnsigned: ['v: vec2f64', 'vec2u', 'vec2u(v)', [[1.5, 3e9]], [1, 3e9]],
  vectorToBools: ['v: vec3f64', 'vec3b', 'vec3b(v)', [[0, 0.5, -1]], [false, true, true]],
};

const LITERALS: Rows = {
  lanes: ['', 'vec3f64', 'vec3f64(0.1, 0.2, 3)', [], [0.1, 0.2, 3]],
  splat: ['', 'vec3f64', 'vec3f64(0.1)', [], [0.1, 0.1, 0.1]],
  negated: ['', 'vec2f64', 'vec2f64(-0.1, 1 / 3)', [], [-0.1, 1 / 3]],
  besideLane: ['a: f64', 'vec3f64', 'vec3f64(a, 0.1, 0)', [A], [A, 0.1, 0]],
  besideVector: ['v: vec3f64', 'vec4f64', 'vec4f64(v, 0.1)', [V], [...V, 0.1]],
  besidePair: ['v: vec2f64', 'vec4f64', 'vec4f64(0.1, v, 1)', [M.slice(0, 2)], [0.1, 1.1, 0.2, 1]],
  ofTypeArgument: ['a: f64', 'vec3f64', 'vec3<f64>(0.1, a, 1)', [A], [0.1, A, 1]],
  ternaryArm: ['a: f64, c: bool', 'f64', 'c ? a : 0.1', [A, false], 0.1],
  ternaryOtherArm: ['a: f64, c: bool', 'f64', 'c ? 0.1 : a', [A, true], 0.1],
  ternaryBothArms: ['c: bool', 'f64', 'c ? 0.1 : 0.2', [false], 0.2],
  selectArm: ['a: f64, c: bool', 'f64', 'select(a, 0.1, c)', [A, true], 0.1],
  selectOtherArm: ['a: f64, c: bool', 'f64', 'select(0.1, a, c)', [A, false], 0.1],
  zeroArray: ['', 'f64', 'array<f64, 2>()[1]', [], 0],
  arrayElement: ['a: f64, i: i32', 'f64', 'const x = [a, 0.1]; return x[i];', [A, 1], 0.1],
  arrayFirst: ['a: f64, i: i32', 'f64', 'const x = [0.1, a]; return x[i];', [A, 0], 0.1],
  mixFactor: ['a: f64, b: f64', 'f64', 'mix(a, b, 0.1)', [A, B], A * (1 - 0.1) + B * 0.1],
  clampBounds: ['a: f64', 'f64', 'clamp(a, 0.1, 0.9)', [A], 0.9],
  smoothstepEdges: ['a: f64', 'f64', 'smoothstep(0, 4, a)', [2], 0.5],
  stepEdge: ['a: f64', 'f64', 'step(0.1, a)', [A], 1],
  dotOther: ['v: vec3f64', 'f64', 'dot(v, vec3f64(0.1, 0, 1))', [V], V[0]! * 0.1 + V[2]!],
  maxOther: ['v: vec3f64', 'vec3f64', 'max(v, 0.1)', [V], lanes((x) => Math.max(x, 0.1))],
};

const OPERATORS: Rows = {
  remainder: ['a: f64, b: f64', 'f64', 'a % b', [A, B], A % B],
  remainderOfLiteral: ['a: f64', 'f64', 'a % 2', [A], A % 2],
  remainderOfSingle: ['a: f64, x: f32', 'f64', 'a % x', [A, 0.5], A % 0.5],
  remainderBySingle: ['x: f32, a: f64', 'f64', 'x % a', [7.5, A], 7.5 % A],
  remainderAssigned: ['a: f64, b: f64', 'f64', 'let r = a; r %= b; return r;', [A, B], A % B],
  power: ['a: f64, b: f64', 'f64', 'a ** b', [A, B], A ** B],
  powerOfLiteral: ['a: f64', 'f64', 'a ** 3', [A], A * A * A],
  powerOfHalf: ['a: f64', 'f64', 'a ** 0.5', [A], Math.sqrt(A)],
  powerOfSingle: ['a: f64, x: f32', 'f64', 'a ** x', [A, 1.5], A ** 1.5],
  powerBySingle: ['x: f32, a: f64', 'f64', 'x ** a', [1.5, A], 1.5 ** A],
  literalPower: ['a: f64', 'f64', '2 ** a', [A], 2 ** A],
  vectorRemainder: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'v % w',
    [V, W],
    lanes((x, i) => x % W[i]!),
  ],
  vectorRemainderOfScalar: ['v: vec3f64, a: f64', 'vec3f64', 'v % a', [V, A], lanes((x) => x % A)],
  vectorRemainderOfSingle: [
    'v: vec3f64, x: f32',
    'vec3f64',
    'v % x',
    [V, 0.5],
    lanes((x) => x % 0.5),
  ],
  vectorRemainderOfLiteral: ['v: vec3f64', 'vec3f64', 'v % 2', [V], lanes((x) => x % 2)],
  vectorRemainderAssigned: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'let r = v; r %= w; return r;',
    [V, W],
    lanes((x, i) => x % W[i]!),
  ],
  vectorPower: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'abs(v) ** w',
    [V, W],
    lanes((x, i) => Math.abs(x) ** W[i]!),
  ],
  selectByVector: [
    'v: vec3f64, w: vec3f64, c: vec3b',
    'vec3f64',
    'select(v, w, c)',
    [V, W, [true, false, true]],
    [W[0]!, V[1]!, W[2]!],
  ],
  selectByComparison: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'select(v, w, v < w)',
    [V, W],
    lanes((x, i) => Math.max(x, W[i]!)),
  ],
};

const MIXED: Rows = {
  minOfSingle: ['a: f64, x: f32', 'f64', 'min(a, x)', [A, 0.5], 0.5],
  minBySingle: ['x: f32, a: f64', 'f64', 'min(x, a)', [8, A], A],
  clampOfSingles: ['a: f64, x: f32, y: f32', 'f64', 'clamp(a, x, y)', [A, 0.5, 8], A],
  clampBySingle: ['x: f32, a: f64', 'f64', 'clamp(x, 0, a)', [8, A], A],
  mixBySingle: ['a: f64, b: f64, x: f32', 'f64', 'mix(a, b, x)', [A, B, 0.25], A * 0.75 + B * 0.25],
  atanOfTwo: ['a: f64, b: f64', 'f64', 'atan(a, b)', [A, B], Math.atan2(A, B)],
  scaledPower: ['a: f64, n: i32', 'f64', 'ldexp(a, n)', [A, 5], A * 32],
  lengthOfScalar: ['a: f64', 'f64', 'length(a)', [B], -B],
  distanceOfScalars: ['a: f64, b: f64', 'f64', 'distance(a, b)', [A, B], A - B],
  minOfScalar: ['v: vec3f64, a: f64', 'vec3f64', 'min(v, a)', [V, A], lanes((x) => Math.min(x, A))],
  minOfVectorSingle: [
    'v: vec3f64, x: f32',
    'vec3f64',
    'min(v, x)',
    [V, 0.5],
    lanes((x) => Math.min(x, 0.5)),
  ],
  mixByScalar: [
    'v: vec3f64, w: vec3f64, a: f64',
    'vec3f64',
    'mix(v, w, a)',
    [V, W, 0.3],
    lanes((x, i) => x * (1 - 0.3) + W[i]! * 0.3),
  ],
  mixByVectorSingle: [
    'v: vec3f64, w: vec3f64, x: f32',
    'vec3f64',
    'mix(v, w, x)',
    [V, W, 0.25],
    lanes((x, i) => x * 0.75 + W[i]! * 0.25),
  ],
  mixByVector: [
    'v: vec3f64, w: vec3f64, u: vec3f64',
    'vec3f64',
    'mix(v, w, u)',
    [V, W, [0.1, 0.5, 1]],
    lanes((x, i) => x * (1 - [0.1, 0.5, 1][i]!) + W[i]! * [0.1, 0.5, 1][i]!),
  ],
  mixByLiteral: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'mix(v, w, 0.1)',
    [V, W],
    lanes((x, i) => x * (1 - 0.1) + W[i]! * 0.1),
  ],
  modByScalar: ['v: vec3f64, a: f64', 'vec3f64', 'mod(v, a)', [V, A]],
  modBySingle: ['v: vec3f64, x: f32', 'vec3f64', 'mod(v, x)', [V, 0.75]],
  modByLiteral: ['v: vec3f64', 'vec3f64', 'mod(v, 0.7)', [V]],
  scaledPowers: [
    'v: vec3f64, n: vec3i',
    'vec3f64',
    'ldexp(v, n)',
    [V, [1, -2, 3]],
    lanes((x, i) => x * 2 ** [1, -2, 3][i]!),
  ],
  cross: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'cross(v, w)',
    [V, W],
    lanes((_, i) => V[(i + 1) % 3]! * W[(i + 2) % 3]! - V[(i + 2) % 3]! * W[(i + 1) % 3]!),
  ],
  reflect: [
    'v: vec3f64, w: vec3f64',
    'vec3f64',
    'reflect(v, w)',
    [V, W],
    lanes((x, i) => x - 2 * dot(V, W) * W[i]!),
  ],
  refract: ['v: vec3f64, w: vec3f64, a: f64', 'vec3f64', 'refract(v, w, a)', [V, W, 0.1]],
  refractBySingle: ['v: vec3f64, w: vec3f64, x: f32', 'vec3f64', 'refract(v, w, x)', [V, W, 0.25]],
  refractByLiteral: ['v: vec3f64, w: vec3f64', 'vec3f64', 'refract(v, w, 0.1)', [V, W]],
  faceForward: ['v: vec3f64, w: vec3f64', 'vec3f64', 'faceForward(v, w, v)', [V, W]],
};

const LANES: Rows = {
  atRunTime: ['v: vec3f64, i: i32', 'f64', 'v[i]', [V, 2], V[2]],
  atRunTimeUnsigned: ['v: vec4f64, i: u32', 'f64', 'v[i]', [M, 3], M[3]],
  written: [
    'v: vec3f64, a: f64',
    'vec3f64',
    'let r = v; r.y = a; return r;',
    [V, A],
    [V[0]!, A, V[2]!],
  ],
  writtenLiteral: [
    'v: vec3f64',
    'vec3f64',
    'let r = v; r.x = 0.1; return r;',
    [W],
    [0.1, W[1]!, W[2]!],
  ],
  writtenAt: [
    'v: vec3f64, a: f64',
    'vec3f64',
    'let r = v; r[2] = a; return r;',
    [V, A],
    [V[0]!, V[1]!, A],
  ],
  writtenAtRunTime: [
    'v: vec3f64, a: f64, i: i32',
    'vec3f64',
    'let r = v; r[i] = a; return r;',
    [V, A, 1],
    [V[0]!, A, V[2]!],
  ],
  added: [
    'v: vec3f64, a: f64',
    'vec3f64',
    'let r = v; r.x += a; return r;',
    [V, A],
    [V[0]! + A, V[1]!, V[2]!],
  ],
  scaledAtRunTime: [
    'v: vec3f64, i: i32',
    'vec3f64',
    'let r = v; r[i] *= 3; return r;',
    [V, 1],
    [V[0]!, V[1]! * 3, V[2]!],
  ],
  counted: ['v: vec3f64', 'vec3f64', 'let r = v; r.x++; return r;', [V], [V[0]! + 1, V[1]!, V[2]!]],
  swizzled: [
    'v: vec3f64, w: vec2f64',
    'vec3f64',
    'let r = v; r.zx = w; return r;',
    [V, W.slice(0, 2)],
    [W[1]!, V[1]!, W[0]!],
  ],
  swapped: [
    'v: vec3f64',
    'vec3f64',
    'let r = v; r.xy = r.yx; return r;',
    [V],
    [V[1]!, V[0]!, V[2]!],
  ],
  inElement: [
    'v: vec3f64, a: f64, i: i32',
    'vec3f64',
    'const s: array<vec3f64, 2> = [v, v]; s[i].y = a; return s[1];',
    [V, A, 1],
    [V[0]!, A, V[2]!],
  ],
  inElementAtRunTime: [
    'v: vec3f64, a: f64, i: i32',
    'vec3f64',
    'const s: array<vec3f64, 2> = [v, v]; s[1][i] = a; return s[1];',
    [V, A, 0],
    [A, V[1]!, V[2]!],
  ],
};

const MATRICES: Rows = {
  zero: ['', 'mat2<f64>', 'mat2<f64>()', [], [0, 0, 0, 0]],
  fromScalars: ['a: f64, b: f64', 'mat2<f64>', 'mat2<f64>(a, b, b, a)', [A, B], [A, B, B, A]],
  fromLiterals: ['', 'mat2<f64>', 'mat2<f64>(0.1, 0, 0, 1)', [], [0.1, 0, 0, 1]],
  fromColumns: [
    'v: vec2f64, w: vec2f64',
    'mat2x2<f64>',
    'mat2x2<f64>(v, w)',
    [
      [A, B],
      [B, A],
    ],
    [A, B, B, A],
  ],
  fromSingles: ['m: mat2', 'mat2<f64>', 'mat2<f64>(m)', [[1, 0.5, 2, 4]], [1, 0.5, 2, 4]],
  toSingles: ['m: mat2<f64>', 'mat2', 'mat2(m)', [[1, 0.5, 2, 4]], [1, 0.5, 2, 4]],
  truncated: [
    'm: mat3<f64>',
    'mat2<f64>',
    'mat2<f64>(m)',
    [[1, 2, 3, 4, 5, 6, 7, 8, 9]],
    [1, 2, 4, 5],
  ],
  timesVector: [
    'm: mat2<f64>, v: vec2f64',
    'vec2f64',
    'm * v',
    [M, [A, B]],
    [M[0]! * A + M[2]! * B, M[1]! * A + M[3]! * B],
  ],
  vectorTimes: [
    'm: mat2<f64>, v: vec2f64',
    'vec2f64',
    'v * m',
    [M, [A, B]],
    [M[0]! * A + M[1]! * B, M[2]! * A + M[3]! * B],
  ],
  timesMatrix: ['m: mat2<f64>, n: mat2<f64>', 'mat2<f64>', 'm * n', [M, N], product(M, N)],
  timesScalar: ['m: mat2<f64>, a: f64', 'mat2<f64>', 'm * a', [M, A], lanes((x) => x * A, M)],
  timesSingle: ['m: mat2<f64>, x: f32', 'mat2<f64>', 'm * x', [M, 0.5], lanes((x) => x * 0.5, M)],
  timesLiteral: ['m: mat2<f64>', 'mat2<f64>', 'm * 0.1', [M], lanes((x) => x * 0.1, M)],
  scalarTimes: ['m: mat2<f64>, a: f64', 'mat2<f64>', 'a * m', [M, A], lanes((x) => x * A, M)],
  sum: ['m: mat2<f64>, n: mat2<f64>', 'mat2<f64>', 'm + n', [M, N], lanes((x, i) => x + N[i]!, M)],
  difference: [
    'm: mat2<f64>, n: mat2<f64>',
    'mat2<f64>',
    'm - n',
    [M, N],
    lanes((x, i) => x - N[i]!, M),
  ],
  productAssigned: [
    'm: mat2<f64>, n: mat2<f64>',
    'mat2<f64>',
    'let r = m; r *= n; return r;',
    [M, N],
    product(M, N),
  ],
  scalarAssigned: [
    'm: mat2<f64>, a: f64',
    'mat2<f64>',
    'let r = m; r *= a; return r;',
    [M, A],
    lanes((x) => x * A, M),
  ],
  singleAssigned: [
    'm: mat2<f64>, x: f32',
    'mat2<f64>',
    'let r = m; r *= x; return r;',
    [M, 0.5],
    lanes((x) => x * 0.5, M),
  ],
  literalAssigned: [
    'm: mat2<f64>',
    'mat2<f64>',
    'let r = m; r *= 0.1; return r;',
    [M],
    lanes((x) => x * 0.1, M),
  ],
  vectorProductAssigned: [
    'm: mat2<f64>, v: vec2f64',
    'vec2f64',
    'let r = v; r *= m; return r;',
    [M, [A, B]],
    [M[0]! * A + M[1]! * B, M[2]! * A + M[3]! * B],
  ],
  swizzleProductAssigned: [
    'm: mat2<f64>, v: vec3f64',
    'vec3f64',
    'let r = v; r.xz *= m; return r;',
    [M, [A, 7, B]],
    [M[0]! * A + M[1]! * B, 7, M[2]! * A + M[3]! * B],
  ],
  elementProductAssigned: [
    'm: mat2<f64>, v: vec2f64, i: i32',
    'vec2f64',
    'let r = [v, v]; r[i] *= m; return r[1] - r[0];',
    [M, [A, B], 1],
    [M[0]! * A + M[1]! * B - A, M[2]! * A + M[3]! * B - B],
  ],
  sumAssigned: [
    'm: mat2<f64>, n: mat2<f64>',
    'mat2<f64>',
    'let r = m; r += n; return r;',
    [M, N],
    lanes((x, i) => x + N[i]!, M),
  ],
  transpose: ['m: mat2<f64>', 'mat2<f64>', 'transpose(m)', [M], [M[0]!, M[2]!, M[1]!, M[3]!]],
  determinant: ['m: mat2<f64>', 'f64', 'determinant(m)', [M], M[0]! * M[3]! - M[2]! * M[1]!],
  column: ['m: mat2<f64>', 'vec2f64', 'm[1]', [M], [M[2]!, M[3]!]],
  columnAtRunTime: ['m: mat2<f64>, i: i32', 'vec2f64', 'm[i]', [M, 1], [M[2]!, M[3]!]],
  element: ['m: mat2<f64>', 'f64', 'm[1][0]', [M], M[2]],
  elementAtRunTime: ['m: mat2<f64>, i: i32, j: i32', 'f64', 'm[i][j]', [M, 1, 1], M[3]],
  elementOfColumn: ['m: mat2<f64>', 'f64', 'm[1].y', [M], M[3]],
  columnWritten: [
    'm: mat2<f64>, v: vec2f64',
    'mat2<f64>',
    'let r = m; r[1] = v; return r;',
    [M, [A, B]],
    [M[0]!, M[1]!, A, B],
  ],
  columnWrittenAtRunTime: [
    'm: mat2<f64>, v: vec2f64, i: i32',
    'mat2<f64>',
    'let r = m; r[i] = v; return r;',
    [M, [A, B], 0],
    [A, B, M[2]!, M[3]!],
  ],
  elementWritten: [
    'm: mat2<f64>, a: f64',
    'mat2<f64>',
    'let r = m; r[1][0] = a; return r;',
    [M, A],
    [M[0]!, M[1]!, A, M[3]!],
  ],
  elementWrittenAtRunTime: [
    'm: mat2<f64>, a: f64, i: i32, j: i32',
    'mat2<f64>',
    'let r = m; r[i][j] = a; return r;',
    [M, A, 0, 1],
    [M[0]!, A, M[2]!, M[3]!],
  ],
  elementAdded: [
    'm: mat2<f64>, a: f64, i: i32',
    'mat2<f64>',
    'let r = m; r[i].x += a; return r;',
    [M, A, 1],
    [M[0]!, M[1]!, M[2]! + A, M[3]!],
  ],
};

const ANGLE = (191 * Math.PI) / 180;
const [COS, SIN] = [Math.cos(ANGLE), Math.sin(ANGLE)];
const CANCELLED: Rows = {
  lengthOfTurned: [
    'm: mat2<f64>, p: vec2f64',
    'f64',
    'length(m * p)',
    [
      [COS, -SIN, SIN, COS],
      [5 * COS, 5 * SIN],
    ],
    5,
  ],
  distanceOverGap: [
    'a: f64, b: f64, c: f64',
    'f64',
    'distance(vec2f64(a / b, 1), vec2f64(c, 2))',
    [7, 355, 7 / 355],
    1,
  ],
  orderOfDifference: ['a: f64, b: f64', 'bool', 'a - 1 < b - 1', [1 + 2 ** -40, 1], false],
};

const CONSTANTS: Group = {
  declared: `
const LANES: vec3f64 = vec3f64(0.1, 0.2, 3);
const SPLAT = vec2f64(0.1);
const MATRIX = mat2<f64>(0.1, 0, 0, 0.2);
const LIST: array<f64, 3> = [0.1, 0.2, 0.3];
const FIRST_TYPED = [f64(0.1), 0.2, 0.3];
const PAIRS = [vec2f64(0.1, 0.2), vec2f64(0.3, 0.4)];
interface Point { x: f64; y: f64 }
const POINT: Point = { x: 0.1, y: 0.2 };
const EXPONENTIAL: f64 = Math.exp(f64(0.5));
const POWER: f64 = f64(2) ** 0.5;
const REMAINDER: f64 = f64(7.1) % 2;
const ROOT: f64 = Math.sqrt(2);
const HYPOTENUSE: f64 = Math.hypot(f64(0.3), 0.4);
let counter: f64 = 0.1;
let place: vec3f64 = vec3f64(0.1);
`,
  rows: {
    lanes: ['', 'vec3f64', 'LANES', [], [0.1, 0.2, 3]],
    splat: ['', 'vec2f64', 'SPLAT', [], [0.1, 0.1]],
    matrix: ['', 'mat2<f64>', 'MATRIX', [], [0.1, 0, 0, 0.2]],
    list: ['i: i32', 'f64', 'LIST[i]', [2], 0.3],
    firstTyped: ['i: i32', 'f64', 'FIRST_TYPED[i]', [1], 0.2],
    pairs: ['i: i32', 'vec2f64', 'PAIRS[i]', [1], [0.3, 0.4]],
    point: ['', 'f64', 'POINT.y', [], 0.2],
    exponential: ['', 'f64', 'EXPONENTIAL', [], Math.exp(0.5)],
    power: ['', 'f64', 'POWER', [], Math.SQRT2],
    remainder: ['', 'f64', 'REMAINDER', [], 7.1 % 2],
    root: ['', 'f64', 'ROOT', [], Math.SQRT2],
    hypotenuse: ['', 'f64', 'HYPOTENUSE', [], Math.hypot(0.3, 0.4)],
    counter: ['a: f64', 'f64', 'counter = a; counter += 0.1; return counter;', [A], A + 0.1],
    place: ['', 'vec3f64', 'place', [], [0.1, 0.1, 0.1]],
  },
};

const list = (body: string): string =>
  `const xs: array<f64, 4> = [a, 0.1, 2, 0.1]; return ${body};`;
const LISTS: Group = {
  declared: `
interface Body { mass: f64; weight: f32 }
const ZERO = 0.;
const SCALE: f64 = 0.1;
`,
  rows: {
    includes: ['a: f64', 'bool', list('xs.includes(0.1)'), [A], true],
    includesNothing: ['a: f64', 'bool', list('xs.includes(0.3)'), [A], false],
    includesTheDouble: ['a: f64', 'bool', list('xs.includes(f64(f32(0.1)))'), [A], false],
    includesSingle: ['a: f64, x: f32', 'bool', list('xs.includes(x)'), [A, 2], true],
    includesNaN: [
      'a: f64, z: f64',
      'bool',
      list('xs.includes(z / z)').replace('2,', 'z / z,'),
      [A, 0],
      true,
    ],
    indexOf: ['a: f64', 'i32', list('xs.indexOf(0.1)'), [A], 1],
    indexOfNothing: ['a: f64', 'i32', list('xs.indexOf(0.3)'), [A], -1],
    indexOfSingle: ['a: f64, x: f32', 'i32', list('xs.indexOf(x)'), [A, 2], 2],
    indexOfNaN: [
      'a: f64, z: f64',
      'i32',
      list('xs.indexOf(z / z)').replace('2,', 'z / z,'),
      [A, 0],
      -1,
    ],
    lastIndexOf: ['a: f64', 'i32', list('xs.lastIndexOf(0.1)'), [A], 3],
    sum: ['a: f64', 'f64', list('xs.reduce((s, x) => s + x, 0)'), [A], A + 0.1 + 2 + 0.1],
    sumOfFloat: ['a: f64', 'f64', list('xs.reduce((s, x) => s + x, 0.)'), [A], A + 0.1 + 2 + 0.1],
    sumOfConstant: [
      'a: f64',
      'f64',
      list('xs.reduce((s, x) => s + x, ZERO)'),
      [A],
      A + 0.1 + 2 + 0.1,
    ],
    largest: ['a: f64', 'f64', list('xs.reduce((m, x) => x > m ? x : m, 0.)'), [A], A],
    sumOfLengths: [
      'v: vec3f64',
      'f64',
      'const vs: array<vec3f64, 2> = [v, v * 2]; return vs.reduce((s, w) => s + length(w), 0.);',
      [V],
      3 * Math.hypot(...V),
    ],
    sumOfFields: [
      'a: f64',
      'f64',
      `const bodies: array<Body, 2> = [{ mass: a, weight: 1. }, { mass: 0.1, weight: 2. }];
       return bodies.reduce((s, b) => { s += b.mass; return s; }, 0.);`,
      [A],
      A + 0.1,
    ],
    sumOfSinglesByDouble: [
      'a: f64',
      'f64',
      'const ys: array<f32, 2> = [0.5, 2.]; return ys.reduce((s, y) => s + y * a, 0.);',
      [A],
      2.5 * A,
    ],
    sumOfSinglesByConstant: [
      '',
      'f64',
      'const ys: array<f32, 2> = [0.5, 2.]; return ys.reduce((s, y) => { s += y * SCALE; return s; }, 0.);',
      [],
      0.05 + 0.2,
    ],
    sumAsSingle: [
      'a: f64',
      'f32',
      'const ys: array<f64, 3> = [a, 0.5, 2]; return ys.reduce((s, y) => s + f32(y), 0.);',
      [0.75],
      3.25,
    ],
    count: ['a: f64', 'f32', list('xs.reduce((n, x) => n + (x > 1. ? 1. : 0.), 0.)'), [A], 2],
  },
};

const RECURSION: Group = {
  declared: `
function power(x: f64, n: i32): f64 { return n < 1 ? 1. : x * power(x, n - 1); }
function chain(v: vec3f64, n: i32): vec3f64 {
  if (n < 1) return v;
  const inner = chain(v * 0.5, n - 1);
  return inner + v;
}
class Pose { turn: mat2<f64>; at: vec2f64; weight: f64; }
function late(a: f64, n: i32): f64 {
  let x: f64;
  if (n < 1) { x = a; } else { x = late(a, n - 1) * 3; }
  return x;
}
function lateLanes(v: vec3f64, n: i32): vec3f64 {
  let x: vec3f64;
  if (n < 1) { x = v; } else { x = lateLanes(v, n - 1) * 3; }
  return x;
}
function lateMatrix(m: mat2<f64>, n: i32): mat2<f64> {
  let x: mat2<f64>;
  if (n < 1) { x = m; } else { x = lateMatrix(m, n - 1) * 3; }
  return x;
}
function lateList(xs: array<f64, 2>, n: i32): array<f64, 2> {
  let x: array<f64, 2>;
  if (n < 1) { x = xs; } else { x = lateList(xs, n - 1); }
  return x;
}
function latePose(p: Pose, n: i32): Pose {
  let x: Pose;
  if (n < 1) { x = p; } else { x = latePose(p, n - 1); }
  return x;
}
`,
  allowedWarnings: [NO_LIBRARY_WARNING],
  rows: {
    scalar: ['a: f64', 'f64', 'power(a, 3)', [A], A * A * A],
    vector: ['v: vec3f64', 'vec3f64', 'chain(v, 2)', [V], lanes((x) => x * 1.75)],
    late: ['a: f64', 'f64', 'late(a, 2)', [A], A * 9],
    lateLanes: ['v: vec3f64', 'vec3f64', 'lateLanes(v, 2)', [V], lanes((x) => x * 9)],
    lateMatrix: ['a: f64', 'f64', 'lateMatrix(mat2<f64>(a, a, a, a), 2)[1].y', [A], A * 9],
    lateList: ['a: f64, b: f64', 'f64', 'lateList([a, b], 2)[1]', [A, B], B],
    latePose: [
      'a: f64',
      'f64',
      'latePose({ turn: mat2<f64>(a, a, a, a), at: vec2f64(a, a), weight: a }, 2).weight',
      [A],
      A,
    ],
  },
};

const ABOVE_ONE = new Set(['acosh']);
const sampleOf = (name: string, width: number): Value => {
  const lane = (i: number): number => (ABOVE_ONE.has(name) ? 1.3 : 0.3) + i / 8;
  return width === 1 ? lane(0) : Array.from({ length: width }, (_, i) => lane(i));
};

function callsOf(names: readonly string[], type: string, width: number, prefix = ''): Rows {
  return Object.fromEntries(
    names.map((name): [string, Row] => {
      const arity = name === 'hypot' ? 2 : (MATH_FN_ARITY[MATH_FN_ALIAS[name] ?? name] ?? 1);
      const args = ['a', 'b', 'c'].slice(0, arity);
      const integer = (arg: string): boolean => name === 'ldexp' && arg === 'b';
      const written = args
        .map((arg) => `${arg}: ${integer(arg) ? (width === 1 ? 'i32' : `vec${width}i`) : type}`)
        .join(', ');
      const values = args.map((arg) =>
        integer(arg) ? (width === 1 ? 3 : Array(width).fill(3)) : sampleOf(name, width),
      );
      return [name, [written, type, `${prefix}${name}(${args.join(', ')})`, values]];
    }),
  );
}

const FREE = [...F64_BUILTINS].filter((name) => !isRemovedCall(name) && name !== 'atan2');
const MEMBERS = [...Object.keys(MATH_FN_ALIAS), ...Object.keys(MATH_EXPAND_ALIAS)].filter(
  (name) => name !== 'fround',
);

const OWN_FUNCTIONS: Group = {
  declared: `
let calls: f64 = 0.;
function log10(x: f64): f64 { return x * 3; }
function cbrt(v: vec3f64): f64 { return v.x * 3; }
function log1p(x: f64, y: f64): f64 { return x * y; }
function expm1(x: f64): f64 { calls += x; return calls; }
function toString(x: f32): f32 { return x * 3; }
function valueOf(x: f64): f64 { return x * 3; }`,
  rows: {
    log10: ['a: f64', 'f64', 'log10(a) + 1', [A], A * 3 + 1],
    log10BesideMember: ['a: f64', 'f64', 'log10(a) + Math.log10(a)', [A], A * 3 + Math.log10(A)],
    cbrtOfVector: ['v: vec3f64', 'f64', 'cbrt(v)', [V], V[0]! * 3],
    log1pOfTwo: ['a: f64, b: f64', 'f64', 'log1p(a, b)', [A, B], A * B],
    expm1ThatWrites: [
      'a: f64',
      'f64',
      'calls = 0.; const first = expm1(a); return calls * first;',
      [A],
      A * A,
    ],
    ownToString: ['x: f32, a: f64', 'f64', 'a + toString(x)', [0.5, A], A + 1.5],
    ownValueOf: ['a: f64', 'f64', 'valueOf(a)', [A], A * 3],
  },
};

const GROUPS: Readonly<Record<string, Group>> = {
  'a conversion': { rows: CONVERSIONS },
  'a written number': { rows: LITERALS },
  'an operator': { rows: OPERATORS },
  'a builtin with arguments of several kinds': { rows: MIXED },
  'a lane': { rows: LANES },
  'a matrix': { rows: MATRICES },
  'a value of terms that cancel': { rows: CANCELLED },
  'a list': LISTS,
  'a module value': CONSTANTS,
  'a function that calls itself': RECURSION,
  'a function of the module under the name of a Math member': OWN_FUNCTIONS,
  'a builtin function of f64': { rows: callsOf(FREE, 'f64', 1) },
  'a builtin function of vec2f64': { rows: callsOf(FREE, 'vec2f64', 2) },
  'a builtin function of vec3f64': { rows: callsOf(FREE, 'vec3f64', 3) },
  'a builtin function of vec4f64': { rows: callsOf(FREE, 'vec4f64', 4) },
  'a Math member of f64': { rows: callsOf(MEMBERS, 'f64', 1, 'Math.') },
};

const DERIVATIVE = `"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = f64(uv.x) * 3;
  const v = vec3f64(f64(uv.x), f64(uv.y), f64(1));
  const s = dpdx(a) + dpdy(a) + fwidth(a) + dpdxFine(a) + dpdyCoarse(a) + fwidthFine(a);
  const t = dpdx(v) + dpdy(v) + fwidth(v) + dpdxCoarse(v) + dpdyFine(v) + fwidthCoarse(v);
  return vec4(f32(s), vec3(t));
}`;

const UNIFORM_LOAD = `"use typeshade";
let one: workgroup<f64>;
let three: workgroup<vec3f64>;
declare const dst: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  one = f64(gid.x);
  dst[gid.x] = f32(workgroupUniformLoad(one) + workgroupUniformLoad(three).y);
}`;

const sourceOf = ({ declared = '', rows }: Group): string =>
  [
    '"use typeshade";',
    declared,
    ...Object.entries(rows).map(([name, [params, returned, body]]) => {
      const statements = body.includes('return ') ? body : `return ${body};`;
      return `export function of_${name}(${params}): ${returned} { ${statements} }`;
    }),
  ].join('\n');

const single = (source: string): string =>
  source
    .replace(/<f64>/g, '<f32>')
    .replace(/(vec[234])f64/g, '$1f')
    .replace(/\bf64\b/g, 'f32');

type Functions = Readonly<Record<string, (...args: readonly unknown[]) => unknown>>;

function near(got: readonly number[], want: readonly number[], bits: number): boolean {
  return want.every((x, i) => Math.abs(got[i]! - x) <= Math.max(1, Math.abs(x)) * 2 ** -bits);
}

describe.each(Object.entries(GROUPS))('%s', (_, group) => {
  const rows = Object.entries(group.rows);

  it('is taken by the compiler and the editor, as its f32 form is', () => {
    const { allowedWarnings } = group;
    bothTake(single(sourceOf(group)), { allowedWarnings });
    const { result } = bothTake(sourceOf(group), { allowedWarnings });
    expect([result.wgsl, result.glsl].map((text) => text !== undefined)).toEqual([true, true]);
  });

  it('gives the double that JavaScript gives, also when either flavor emulates it', () => {
    const { allowedWarnings } = group;
    const { module } = bothTake(sourceOf(group), { allowedWarnings }).result;
    const reference = compileModuleJs(module).fns as unknown as Functions;
    const declared = new Map(module.funcs.map((f): [string, FuncDecl] => [f.name, f]));
    const flavors = (['float', 'integer'] as const).map((flavor) => {
      const { fns } = compileModuleJs(fp64Lower(module, { flavor }), { precision: 'f32' });
      return fns as unknown as Functions;
    });
    const missed = rows.flatMap(([name, [, , , args, want]]) => {
      const exact = [reference[`of_${name}`]!(...args)].flat().map(Number);
      const wanted = want === undefined ? exact : [want].flat().map(Number);
      const { params, ret } = declared.get(`of_${name}`)!;
      const words = args.map((arg, i) => toWords(params[i]!.type, arg));
      const emulated = flavors.map((fns) => fromWords(ret, fns[`of_${name}`]!(...words)));
      const agree = near(exact, wanted, 50) && emulated.every((got) => near(got, wanted, 38));
      return agree ? [] : [{ name, wanted, exact, emulated }];
    });
    expect(missed).toEqual([]);
  });
});

describe('a builtin function that only a stage has', () => {
  it.each([
    ['a derivative', DERIVATIVE, [true, true]],
    ['a load of workgroup memory', UNIFORM_LOAD, [true, false]],
  ])('%s takes a double', (_, source, emitted) => {
    const texts = [single(source), source].map((text) => {
      const { result } = bothTake(text);
      return [result.wgsl, result.glsl].map((shader) => shader !== undefined);
    });
    expect(texts).toEqual([emitted, emitted]);
  });
});
