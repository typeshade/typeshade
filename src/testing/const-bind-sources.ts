export const entry = (expr: string, helpers = '', before = ''): string => `"use typeshade"
${helpers}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${before}  return vec4(${expr} + uv.y, 0., 0., 1.);
}
`;

export interface BoundForm {
  readonly name: string;
  readonly helpers: string;
  readonly call: string;
  readonly bound: string;
  readonly read: string;
  readonly refused: RegExp;
  readonly before?: string;
}

export const HELPER_FORMS: readonly BoundForm[] = [
  {
    name: 'class D, a function: root(-1.)',
    helpers: 'function root(a: f32): f32 { return sqrt(a); }',
    call: 'root(-1.)',
    bound: 'let # = -1.0;',
    read: 'sqrt(#)',
    refused: /sqrt\(-1(\.0)?\)/,
  },
  {
    name: 'class D, a method: new R(-1.).root()',
    helpers:
      'class R { a: f32; constructor(a: f32) { this.a = a; } root(): f32 { return sqrt(this.a); } }',
    call: 'new R(-1.).root()',
    bound: 'let # = -1.0;',
    read: 'sqrt(#)',
    refused: /sqrt\(-1(\.0)?\)/,
  },
  {
    name: 'class D, an operator: pw(-2., 2.)',
    helpers: 'function pw(a: f32, b: f32): f32 { return a ** b; }',
    call: 'pw(-2., 2.)',
    bound: 'let # = 2.0;',
    read: 'pow(abs(-2.0), #)',
    refused: /pow\(-2\.0, 2\.0\)/,
  },
  {
    name: 'class R1: ex(100.)',
    helpers: 'function ex(a: f32): f32 { return exp(a); }',
    call: 'ex(100.)',
    bound: 'let # = 100.0;',
    read: 'exp(#)',
    refused: /exp\(100(\.0)?\)/,
  },
  {
    name: 'class R2, a product: mul(3e38, 10.)',
    helpers: 'function mul(a: f32, b: f32): f32 { return a * b; }',
    call: 'mul(3e38, 10.)',
    bound: 'let # = 3e+38;',
    read: '(# * 10.0)',
    refused: /3e\+39|\(3e\+38 \* 10\.0\)/,
  },
  {
    name: 'class R2, a quotient: div(1., 0.)',
    helpers: 'function div(a: f32, b: f32): f32 { return a / b; }',
    call: 'div(1., 0.)',
    bound: 'let # = 1.0;',
    read: '(# / 0.0)',
    refused: /\(1\.0 \/ 0\.0\)/,
  },
  {
    name: 'class M: ld(uv.x, 200)',
    helpers: 'function ld(x: f32, n: i32): f32 { return ldexp(x, n); }',
    call: 'ld(uv.x, 200)',
    bound: 'let # = 200;',
    read: 'ldexp(uv.x, #)',
    refused: /ldexp\(uv\.x, 200\)/,
  },
  {
    name: 'class B, f16: q(1e10)',
    helpers: 'function q(a: f32): f32 { return quantizeToF16(a); }',
    call: 'q(1e10)',
    bound: 'let # = 10000000000.0;',
    read: 'quantizeToF16(#)',
    refused: /quantizeToF16\(10000000000\.0\)/,
  },
  {
    name: 'class B, a bit pattern: bc(2139095040)',
    helpers: 'function bc(u: u32): f32 { return bitcast<f32>(u); }',
    call: 'bc(2139095040)',
    bound: 'let # = 2139095040u;',
    read: 'bitcast<f32>(#)',
    refused: /bitcast<f32>\(2139095040u\)/,
  },
  {
    name: 'no-proof row: ln(vec2(3e38, 3e38))',
    helpers: 'function ln(v: vec2): f32 { return length(v); }',
    call: 'ln(vec2(3e38, 3e38))',
    bound: 'let # = vec2<f32>(3e+38, 3e+38);',
    read: 'length(#)',
    refused: /length\(vec2<f32>\(3e\+38, 3e\+38\)\)/,
  },
];

export const DIRECT_FORMS: readonly BoundForm[] = [
  {
    name: 'length(vec2(3e38, 3e38))',
    helpers: '',
    call: 'length(vec2(3e38, 3e38))',
    bound: 'let # = vec2<f32>(3e+38, 3e+38);',
    read: 'length(#)',
    refused: /length\(vec2<f32>\(3e\+38, 3e\+38\)\)/,
  },
  {
    name: 'distance(vec2(3e38, 0.), vec2(-3e38, 0.))',
    helpers: '',
    call: 'distance(vec2(3e38, 0.), vec2(-3e38, 0.))',
    bound: 'let # = vec2<f32>(-3e+38, 0.0);',
    read: 'distance(vec2<f32>(3e+38, 0.0), #)',
    refused: /distance\(vec2<f32>\(3e\+38, 0\.0\), vec2<f32>\(-3e\+38, 0\.0\)\)/,
  },
  {
    name: 'cross(vec3(3e38, 3e38, 3e38), vec3(1e38, 2e38, 3e38)).x',
    helpers: '',
    call: 'cross(vec3(3e38, 3e38, 3e38), vec3(1e38, 2e38, 3e38)).x',
    bound: 'let # = vec3<f32>(1e+38, 2e+38, 3e+38);',
    read: 'cross(vec3<f32>(3e+38, 3e+38, 3e+38), #).x',
    refused: /cross\(vec3<f32>\(3e\+38, 3e\+38, 3e\+38\), vec3<f32>\(1e\+38/,
  },
  {
    name: 'mix(0., 3e38, 3.)',
    helpers: '',
    call: 'mix(0., 3e38, 3.)',
    bound: 'let # = 3.0;',
    read: 'mix(0.0, 3e+38, #)',
    refused: /mix\(0\.0, 3e\+38, 3\.0\)/,
  },
  {
    name: 'determinant(mat2x2(3e38, 0., 0., 3e38))',
    helpers: '',
    call: 'determinant(mat2x2(3e38, 0., 0., 3e38))',
    bound: 'let # = mat2x2<f32>(vec2<f32>(3e+38, 0.0), vec2<f32>(0.0, 3e+38));',
    read: 'determinant(#)',
    refused: /determinant\(mat2x2<f32>/,
  },
  {
    name: 'ldexp(uv.x, 200)',
    helpers: '',
    call: 'ldexp(uv.x, 200)',
    bound: 'let # = 200;',
    read: 'ldexp(uv.x, #)',
    refused: /ldexp\(uv\.x, 200\)/,
  },
  {
    name: 'extractBits(u32(uv.x), 30, 5)',
    helpers: '',
    call: 'f32(extractBits(u32(uv.x), 30, 5))',
    bound: 'let # = 5u;',
    read: 'extractBits(u32(uv.x), 30u, #)',
    refused: /extractBits\(u32\(uv\.x\), 30u, 5u\)/,
  },
  {
    name: 'insertBits(u32(uv.x), 1, 30, 5)',
    helpers: '',
    call: 'f32(insertBits(u32(uv.x), 1, 30, 5))',
    bound: 'let # = 5u;',
    read: 'insertBits(u32(uv.x), 1u, 30u, #)',
    refused: /insertBits\(u32\(uv\.x\), 1u, 30u, 5u\)/,
  },
  {
    name: 'quantizeToF16(1e10)',
    helpers: '',
    call: 'quantizeToF16(1e10)',
    bound: 'let # = 10000000000.0;',
    read: 'quantizeToF16(#)',
    refused: /quantizeToF16\(10000000000\.0\)/,
  },
  {
    name: 'pack2x16float(vec2(1e10, 0.))',
    helpers: '',
    call: 'f32(pack2x16float(vec2(1e10, 0.)))',
    bound: 'let # = vec2<f32>(10000000000.0, 0.0);',
    read: 'pack2x16float(#)',
    refused: /pack2x16float\(vec2<f32>\(10000000000\.0, 0\.0\)\)/,
  },
  {
    name: 'unpack2x16float(0x7c00).x',
    helpers: '',
    call: 'unpack2x16float(0x7c00).x',
    bound: 'let # = 31744u;',
    read: 'unpack2x16float(#).x',
    refused: /unpack2x16float\(31744u\)/,
  },
  {
    name: 'bitcast<f32>(u32(0x7f800000))',
    helpers: '',
    call: 'bitcast<f32>(u32(0x7f800000))',
    bound: 'let # = 2139095040u;',
    read: 'bitcast<f32>(#)',
    refused: /bitcast<f32>\(2139095040u\)/,
  },
];

export const NESTED_FORMS: readonly BoundForm[] = [
  {
    name: 'nested call: hs(0.) with sqrt(sin(a) - 2.)',
    helpers: 'function hs(a: f32): f32 { return sqrt(sin(a) - 2.); }',
    call: 'hs(0.)',
    bound: 'let # = (sin(0.0) - 2.0);',
    read: 'sqrt(#)',
    refused: /sqrt\(\(sin\(0\.0\) - 2\.0\)\)/,
  },
  {
    name: 'nested call: ga(4.) with acos(sqrt(a))',
    helpers: 'function ga(a: f32): f32 { return acos(sqrt(a)); }',
    call: 'ga(4.)',
    bound: 'let # = sqrt(4.0);',
    read: 'acos(#)',
    refused: /acos\(sqrt\(4\.0\)\)/,
  },
  {
    name: 'nested call at the boundary of D17: gb(1.0000000001)',
    helpers: 'function gb(a: f32): f32 { return acos(sqrt(a)); }',
    call: 'gb(1.0000000001)',
    bound: 'let # = sqrt(1.0000000001);',
    read: 'acos(#)',
    refused: /acos\(sqrt\(1\.0000000001\)\)/,
  },
  {
    name: 'nested operator: rs(0.) with 1. / sin(a)',
    helpers: 'function rs(a: f32): f32 { return 1. / sin(a); }',
    call: 'rs(0.)',
    bound: 'let # = 1.0;',
    read: '(# / sin(0.0))',
    refused: /\(1\.0 \/ sin\(0\.0\)\)/,
  },
  {
    name: 'nested operators: po(1.) with (cos(a) + 3.) * 3e38 * 10.',
    helpers: 'function po(a: f32): f32 { return (cos(a) + 3.) * 3e38 * 10.; }',
    call: 'po(1.)',
    bound: 'let # = (cos(1.0) + 3.0);',
    read: '((# * 3e+38) * 10.0)',
    refused: /\(\(\(cos\(1\.0\) \+ 3\.0\) \* 3e\+38\) \* 10\.0\)/,
  },
  {
    name: 'builtin with no value: ui(1.) with sqrt(inverseSqrt(a) - 2.)',
    helpers: 'function ui(a: f32): f32 { return sqrt(inverseSqrt(a) - 2.); }',
    call: 'ui(1.)',
    bound: 'let # = inverseSqrt(1.0);',
    read: 'sqrt((# - 2.0))',
    refused: /sqrt\(\(inverseSqrt\(1\.0\) - 2\.0\)\)/,
  },
  {
    name: 'vector bitcast, infinity in the first component: bv(0x7f800000)',
    helpers: 'function bv(x: u32): f32 { return bitcast<vec2>(vec2u(x, 0)).x; }',
    call: 'bv(2139095040)',
    bound: 'let # = vec2<u32>(2139095040u, 0u);',
    read: 'bitcast<vec2<f32>>(#).x',
    refused: /bitcast<vec2<f32>>\(vec2<u32>\(2139095040u, 0u\)\)/,
  },
  {
    name: 'vector bitcast, NaN in the second component: bn(0x7fc00000)',
    helpers: 'function bn(x: u32): f32 { return bitcast<vec2>(vec2u(0, x)).y; }',
    call: 'bn(2143289344)',
    bound: 'let # = vec2<u32>(0u, 2143289344u);',
    read: 'bitcast<vec2<f32>>(#).y',
    refused: /bitcast<vec2<f32>>\(vec2<u32>\(0u, 2143289344u\)\)/,
  },
  {
    name: 'operator over a builtin with no value: ub(1.) with 1. / (inverseSqrt(a) - 1.)',
    helpers: 'function ub(a: f32): f32 { return 1. / (inverseSqrt(a) - 1.); }',
    call: 'ub(1.)',
    bound: 'let # = inverseSqrt(1.0);',
    read: '(1.0 / (# - 1.0))',
    refused: /\(1\.0 \/ \(inverseSqrt\(1\.0\) - 1\.0\)\)/,
  },
  {
    name: 'operator over a builtin with no value: ur(1.) with 1. / (radians(a) * 0.)',
    helpers: 'function ur(a: f32): f32 { return 1. / (radians(a) * 0.); }',
    call: 'ur(1.)',
    bound: 'let # = radians(1.0);',
    read: '(1.0 / (# * 0.0))',
    refused: /\(1\.0 \/ \(radians\(1\.0\) \* 0\.0\)\)/,
  },
];

const settled = (name: string, call: string, edge: string, helpers = ''): BoundForm => ({
  name,
  helpers,
  call,
  bound: `f32((uv.x > ${edge}))`,
  read: `f32((uv.x > ${edge}))`,
  refused: /smoothstep\(/,
});

const operand = (call: string, read: string, bound: string, refused: RegExp): BoundForm => ({
  name: call,
  helpers: '',
  call,
  bound: `let # = ${bound};`,
  read,
  refused,
});

export const CLASS_D_FORMS: readonly BoundForm[] = [
  operand('(-2.) ** 0.5', 'pow(-2.0, #)', '0.5', /pow\(-2\.0, 0\.5\)/),
  operand('0. ** 0.', 'pow(0.0, #)', '0.0', /pow\(0\.0, 0\.0\)/),
  operand('sqrt(-1.)', 'sqrt(#)', '-1.0', /sqrt\(-1(\.0)?\)/),
  operand('inverseSqrt(0.)', 'inverseSqrt(#)', '0.0', /inverseSqrt\(0\.0\)/),
  operand('log(0.)', 'log(#)', '0.0', /log\(0\.0\)/),
  operand('log2(-1.)', 'log2(#)', '-1.0', /log2\(-1\.0\)/),
  operand('acos(1.5)', 'acos(#)', '1.5', /acos\(1\.5\)/),
  operand('asin(-1.5)', 'asin(#)', '-1.5', /asin\(-1\.5\)/),
  operand('acosh(0.5)', 'acosh(#)', '0.5', /acosh\(0\.5\)/),
  operand('atanh(1.)', 'atanh(#)', '1.0', /atanh\(1\.0\)/),
  operand('Math.pow(-2., 2.)', 'pow(abs(-2.0), #)', '2.0', /pow\(-2\.0, 2\.0\)/),
  operand('Math.sqrt(-4.)', 'sqrt(#)', '-4.0', /sqrt\(-4(\.0)?\)/),
  {
    name: 'normalize(vec2(0., 0.)).x',
    helpers: '',
    call: 'normalize(vec2(0., 0.)).x',
    bound: 'let # = vec2<f32>(0.0, 0.0);',
    read: 'normalize(#).x',
    refused: /normalize\(vec2<f32>\(0\.0, 0\.0\)\)/,
  },
  {
    name: 'sqrt(vec2(1., -1.)).y',
    helpers: '',
    call: 'sqrt(vec2(1., -1.)).y',
    bound: 'let # = vec2<f32>(1.0, -1.0);',
    read: 'sqrt(#).y',
    refused: /sqrt\(vec2<f32>\(1\.0, -1\.0\)\)/,
  },
  {
    name: 'a local constant: sqrt(kd)',
    helpers: '',
    before: '  const kd = -1.;\n',
    call: 'sqrt(kd)',
    bound: 'let # = -1.0;',
    read: 'sqrt(#)',
    refused: /sqrt\(-1(\.0)?\)/,
  },
  {
    name: 'a module constant: sqrt(KD)',
    helpers: 'const KD: f32 = -1.;',
    call: 'sqrt(KD)',
    bound: 'let # = KD;',
    read: 'sqrt(#)',
    refused: /sqrt\(-1(\.0)?\)/,
  },
  settled('smoothstep(0.25, 0.25, uv.x)', 'smoothstep(0.25, 0.25, uv.x)', '0.25'),
  settled(
    'smoothstep(EA, EB, uv.x) with two equal module constants',
    'smoothstep(EA, EB, uv.x)',
    'EA',
    'const EA: f32 = 0.25;\nconst EB: f32 = 0.25;',
  ),
];

export const CLASS_D_NEIGHBOURS: readonly string[] = [
  'sqrt(1.)',
  'Math.pow(2., 2.)',
  '2. ** 0.5',
  'inverseSqrt(4.)',
  'log(1.)',
  'log2(8.)',
  'acos(0.5)',
  'asin(-0.5)',
  'acosh(2.)',
  'atanh(0.5)',
  'normalize(vec2(3., 4.)).x',
  'sqrt(vec2(1., 4.)).y',
  'smoothstep(0.25, 0.75, uv.x)',
];
