// Verifies: Rule 1.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { inline } from '../../emit-prod.js';
import { compileModule } from '../oracle.js';
import { grad } from '../passes/grad.js';
import { emitModule, emitModuleAt } from '../emit.js';
import { emitFuncs, wgslBackend } from './wgsl.js';
import { emitGlslModule } from './glsl.js';

const BASES = [-2, -0.5, -0, 0, 2] as const;
const EXPONENTS = [2, 3, 8, 0, 1, -1, -2] as const;

const shader = (body: string, head = ''): string => `"use typeshade";
${head}
export function m(x: f32): f32 { ${body} }
`;

function emitted(source: string): {
  wgsl: string;
  glsl: string;
  read: ReturnType<typeof bothTake>;
} {
  const read = bothTake(source);
  return { wgsl: read.result.wgsl!, glsl: read.result.glsl!.fragment, read };
}

const count = (text: string, needle: string): number => text.split(needle).length - 1;

const written = (n: number, a: string): string => {
  const e = n.toFixed(1);
  if (n === 0) return `_pow_zero_f32(${a}, ${e})`;
  if (n === 1) return `return ${a};`;
  if (n % 2 === 0) return `pow(abs(${a}), ${e})`;
  if (n > 0) return `(sign(${a}) * pow(abs(${a}), ${e}))`;
  return `(((2.0 * step(0.0, ${a})) - 1.0) * pow(abs(${a}), ${e}))`;
};

const FORMS: readonly [name: string, body: (n: string) => string][] = [
  ['x ** n', (n) => `return x ** ${n};`],
  ['Math.pow(x, n)', (n) => `return Math.pow(x, ${n});`],
];

describe('a constant integer exponent is defined for every base (#3120)', () => {
  for (const [name, body] of FORMS) {
    for (const n of EXPONENTS) {
      it(`${name} with n = ${String(n)}`, () => {
        const { wgsl, glsl, read } = emitted(shader(body(`${String(n)}.0`)));
        expect(wgsl).toContain(written(n, 'x'));
        expect(glsl).toContain(written(n, 'x'));
        expect(wgsl).not.toContain('pow(x, ');
        const oracle = compileModule(read.result.module, { precision: 'f32' }).fns['m']!;
        for (const x of BASES) {
          expect(read.result.eval('m', [x]), `x = ${String(x)}`).toBe(x ** n);
          expect(oracle(x), `x = ${String(x)}`).toBe(x ** n);
        }
      });
    }
  }

  it('reads the exponent from a constant', () => {
    const head = 'const N = 2.0;';
    const { wgsl } = emitted(
      shader('const k = 3.0; return x ** N + x ** k + x ** (1.0 + 1.0);', head),
    );
    expect(wgsl).toContain('pow(abs(x), N)');
    expect(wgsl).toContain('(sign(x) * pow(abs(x), 3.0))');
    expect(wgsl).toContain('pow(abs(x), 2.0)');
    expect(wgsl).not.toContain('pow(x, ');
  });

  it('takes a vector base, component by component', () => {
    const source = `"use typeshade";
export function m(v: vec3): vec3 { return v ** vec3(2.0) + v ** vec3(3.0) + v ** vec3(-1.0); }
`;
    const { wgsl, glsl, read } = emitted(source);
    for (const [text, v] of [
      [wgsl, 'vec3<f32>'],
      [glsl, 'vec3'],
    ] as const) {
      expect(text).toContain(`pow(abs(v), ${v}(2.0))`);
      expect(text).toContain(`(sign(v) * pow(abs(v), ${v}(3.0)))`);
      expect(text).toContain(
        `(((${v}(2.0) * step(${v}(0.0), v)) - ${v}(1.0)) * pow(abs(v), ${v}(-1.0)))`,
      );
    }
    const x = [-0.5, -2, 2];
    expect(read.result.eval('m', [x])).toEqual(x.map((a) => a ** 2 + a ** 3 + a ** -1));
  });

  it('leaves an exponent that a parameter or an override decides', () => {
    for (const source of [
      shader('return pw(x, 2.0);', 'function pw(a: f32, b: f32): f32 { return a ** b; }'),
      shader('return x ** N;', 'const N: override<f32> = 2.0;'),
    ]) {
      const { wgsl, glsl } = emitted(source);
      for (const text of [wgsl, glsl]) expect(text).not.toContain('abs(');
    }
  });

  it('takes a negative constant base', () => {
    for (const [body, value] of [
      ['const b = f32(-2.0); return b ** 3.0 + x;', -8],
      ['return f32(-2.0) ** 2.0 + x;', 4],
    ] as const) {
      const { wgsl, glsl, read } = emitted(shader(body));
      for (const text of [wgsl, glsl]) {
        expect(text).not.toContain('pow(-2.0');
        expect(text).toContain('pow(abs(-2.0), ');
      }
      expect(read.result.eval('m', [0])).toBe(value);
    }
  });

  it('takes an exponent that only the optimizer makes constant', () => {
    for (const body of [
      'const p = [2.0, 3.0]; return x ** p[1] + x ** 3.0;',
      'let s = 0.0; for (let i = 0; i < 4; i++) { s += x ** i; } return s + x ** 3.0;',
    ]) {
      const { wgsl, glsl } = emitted(shader(body));
      for (const text of [wgsl, glsl]) {
        expect(text).toContain('(sign(x) * pow(abs(x), 3.0))');
        expect(text).not.toContain('pow(x, ');
      }
    }
  });

  it('takes the constant exponent through an inlined parameter base', () => {
    const head = 'function sq(a: f32): f32 { return a ** 2.0; }';
    const { wgsl } = emitted(shader('return sq(-0.5) + x;', head));
    expect(wgsl).toContain('pow(abs(');
  });

  it('leaves a run-time, a non-integer and a mixed vector exponent as written', () => {
    const source = `"use typeshade";
export function m(x: f32, y: f32, v: vec2): f32 {
  return x ** y + x ** 2.5 + (v ** vec2(2.0, 3.0)).x;
}
`;
    const { wgsl, glsl } = emitted(source);
    for (const text of [wgsl, glsl]) {
      expect(text).toContain('pow(x, y)');
      expect(text).toContain('pow(x, 2.5)');
      expect(text).not.toContain('abs(');
    }
  });
});

describe('an exponent made from an integer vector is an integer exponent (#3429)', () => {
  const program = (exponent: string, base = '(v - 5.0)'): string => `"use typeshade";
const N = vec2(vec2i(3, 3));
const M = vec2i(3, 3);
export function m(v: vec2): vec2 {
  const k = vec2(vec2i(3, 3));
  const e = vec2i(3, 3);
  return ${base} ** ${exponent} + (k - N) + vec2(e - M);
}
`;
  const CUBES = [
    'vec2(vec2i(3, 3))',
    'vec2(vec2i(3))',
    'vec2(vec2u(3))',
    'vec2(vec2i(2, 2) + 1)',
    '(vec2(vec2i(3, 3)) * 1.0)',
    'vec2(vec2i(2, 3)).yy',
    'N',
    'vec2(M)',
    'k',
    'vec2(e)',
  ];

  for (const exponent of CUBES) {
    it(`writes the sign apart for ${exponent}`, () => {
      const { wgsl, glsl, read } = emitted(program(exponent));
      for (const text of [wgsl, glsl]) {
        expect(text).toContain('(sign(x) * pow(abs(x), n))');
        expect(text).toContain('_pow_odd_vec2f32((v - 5.0), ');
      }
      expect(read.result.eval('m', [[1, 7]])).toEqual([-64, 8]);
    });
  }

  it('takes the other kinds of exponent', () => {
    for (const [n, kind] of [
      [0, '_pow_zero_vec2f32((v - 5.0), '],
      [2, 'pow(abs((v - 5.0)), '],
      [-1, '_pow_reciprocal_vec2f32((v - 5.0), '],
    ] as const) {
      const { wgsl, glsl, read } = emitted(program(`vec2(vec2i(${String(n)}, ${String(n)}))`));
      for (const text of [wgsl, glsl]) expect(text).toContain(kind);
      expect(read.result.eval('m', [[1, 7]])).toEqual([(-4) ** n, 2 ** n]);
    }
  });

  it('keeps the exact value of a base that an integer vector gives', () => {
    for (const exponent of ['vec2(1.0)', 'vec2(vec2i(1, 1))']) {
      const { wgsl, glsl } = emitted(program(exponent, 'vec2(vec2i(-31, -16777183))'));
      for (const text of [wgsl, glsl]) {
        expect(text).not.toContain('pow(');
        expect(text).toContain('_pow_one_vec2f32(');
      }
      expect(wgsl).toContain(
        'fn _pow_one_vec2f32(x: vec2<f32>, n: vec2<f32>) -> vec2<f32> {\n  return x;',
      );
    }
  });

  it('leaves an integer vector of two values as written', () => {
    const { wgsl } = emitted(program('vec2(vec2i(2, 3))'));
    expect(wgsl).toContain('pow((v - 5.0), ');
  });
});

describe('a base that is never negative keeps pow(a, n)', () => {
  const bases = [
    'f32(2.0)',
    'abs(x)',
    'length(vec2(x, 1.0))',
    'sqrt(x)',
    'exp(x)',
    '(x * x)',
    'saturate(x)',
    'clamp(x, 0.0, 1.0)',
    'dot(vec2(x), vec2(x))',
    '(abs(x) / 2.0)',
    '(abs(x) ** 1.5)',
    '(x > 0.0 ? abs(x) : 1.0)',
    'abs(vec2(x, 1.0)).x',
    'vec2(abs(x), 1.0)[0]',
    'max(x, 0.0)',
    'min(abs(x), 4.0)',
    '(x * x + 1.0)',
  ];
  for (const base of bases) {
    it(base, () => {
      const { wgsl, glsl } = emitted(shader(`return ${base} ** 3.0;`));
      for (const text of [wgsl, glsl]) {
        expect(text).not.toContain('sign(');
        expect(text).not.toContain('pow(abs(abs(');
        expect(count(text, ', 3.0)')).toBeGreaterThan(0);
      }
    });
  }

  it('follows a binding of such a value', () => {
    const { wgsl } = emitted(shader('const a = abs(x); return a ** 3.0 + a ** 2.0;'));
    expect(wgsl).not.toContain('sign(');
    expect(wgsl).not.toContain('abs(a)');
  });

  it('takes an unsigned integer converted to f32, not a signed one', () => {
    const source = (type: string): string => `"use typeshade";
export function m(i: ${type}): f32 { return f32(i * i) ** 3.0; }
`;
    expect(emitted(source('u32')).wgsl).not.toContain('sign(');
    expect(emitted(source('i32')).wgsl).toContain('sign(');
  });

  it('does not let a local binding stand for a module variable of its name', () => {
    const head = 'let a: f32 = -1.0;';
    const { wgsl } = emitted(
      shader('if (x > 0.0) { const a = abs(x); return a; } return a ** 2.0;', head),
    );
    expect(wgsl).toContain('pow(abs(a), 2.0)');
  });

  it('does not take a possibly negative one', () => {
    for (const base of [
      'min(x, 0.0)',
      'max(x, -1.0)',
      'clamp(x, 0.0, x)',
      'max(x, (-2.0) ** 3.0)',
      '(x * -x)',
      '(x - 1.0)',
    ]) {
      const { wgsl } = emitted(shader(`return ${base} ** 2.0;`));
      expect(wgsl, base).toContain('pow(abs(');
    }
  });
});

const A = 'let a: array<f32, 4> = [1.0, 2.0, 3.0, 4.0];';

describe('the rewrite makes no constant expression', () => {
  it('keeps n = 0 a call, which no target evaluates', () => {
    for (const body of [
      'return 1.0 / (x ** 0.0 - 1.0);',
      'return clamp(0.5, x ** 0.0, 0.25);',
      'let r = 0.0; for (let i = 0; i < 3; i++) { r += min(1.0 / (x ** f32(i) - 1.0), 2.0); } return r;',
    ]) {
      const { wgsl, glsl } = emitted(shader(body));
      for (const text of [wgsl, glsl]) expect(text, body).toContain('_pow_zero_f32(x, 0.0)');
    }
  });

  it('keeps n = 0 a call under the inline plugin', () => {
    const { read } = emitted(
      shader('return f32(1 << u32(x ** 0.0 * 40.0)) + f32(5 / i32(x ** 0.0 - 1.0));'),
    );
    const text = emitModule(read.result.module, wgslBackend, { plugins: [inline()] });
    expect(count(text, '_pow_zero_f32(x, 0.0)')).toBe(1);
  });

  it('keeps the bound exponent of a constant base with n = 1', () => {
    const { wgsl } = emitted(shader('return x / (f32(-2.0) ** 1.0 + 2.0);'));
    expect(wgsl).toMatch(/pow\(abs\(-2\.0\), _c\d+\)/);
  });
});

describe('a function that is emitted alone', () => {
  const alone = (source: string): string => emitFuncs(emitted(source).read.result.module.funcs);

  it('calls the builtin in a helper where a local or an entry parameter has its name', () => {
    for (const [name, n, kind] of [
      ['sign', '3.0', 'odd'],
      ['step', '-1.0', 'reciprocal'],
      ['abs', '2.0', 'even'],
    ] as const) {
      const local = alone(
        shader(
          `let ${name} = 1.0; for (let i = 0; i < 9; i++) { ${name} += x * ${name}; } return x ** ${n} * ${name};`,
        ),
      );
      expect(local).toContain(`(_pow_${kind}_f32(x, ${n}) * ${name})`);
      const entry = alone(`"use typeshade";
@fragment export function fs(${name}: builtin<"position">): vec4 {
  return vec4((${name}.x - 1.0) ** ${n}, 0.0, 0.0, 1.0);
}
`);
      expect(entry).toContain(`_pow_${kind}_f32((${name}.x - 1.0), `);
    }
  });

  it('keeps the names of the locals', () => {
    const source = `"use typeshade";
let sign_: f32 = 2.0;
export function m(x: f32): f32 {
  let sign = x;
  for (let i = 0; i < 9; i++) { sign += sign_ * sign; }
  sign_ = sign;
  return sign ** 3.0;
}
`;
    expect(alone(source)).toMatch(/sign \+= \(sign_ \* sign\);[^]*_pow_odd_f32\(sign, 3\.0\)/);
  });
});

describe('the base runs once', () => {
  const head = `let seen: f32 = 0.0;
function g(x: f32): f32 { seen += 1.0; return x; }`;
  const bodies = [
    'return g(x) ** 3.0;',
    'return Math.pow(g(x), -1.0);',
    'return g(x) ** 0.0;',
    'if (x > 0.0 && g(x) ** 3.0 > 1.0) { return 1.0; } return 0.0;',
  ];
  for (const body of bodies) {
    it(body, () => {
      const { wgsl, glsl } = emitted(shader(body, head));
      expect(count(wgsl, 'g(x)')).toBe(1);
      expect(count(glsl, 'g(x)')).toBe(1);
    });
  }

  it('sends an expression through a helper, not twice', () => {
    const { wgsl, glsl } = emitted(shader('return sin(x) ** 3.0;'));
    for (const text of [wgsl, glsl]) {
      expect(count(text, 'sin(x)')).toBe(1);
      expect(text).toContain('_pow_odd_f32(sin(x), 3.0)');
    }
  });

  it('sends a vector expression through a helper of its type', () => {
    const { wgsl } = emitted(shader('return (sin(vec2(x)) ** vec2(3.0)).x;'));
    expect(wgsl).toContain('fn _pow_odd_vec2f32(');
    expect(count(wgsl, 'sin(')).toBe(1);
  });

  it('writes a member, a negation and an element twice, since each is only a read', () => {
    const { wgsl } = emitted(
      shader('const v = vec2(x, 1.0); return (-x) ** 3.0 + v.x ** 3.0 + a[1] ** 3.0;', A),
    );
    expect(wgsl).not.toContain('_pow_odd_');
    expect(count(wgsl, 'sign(')).toBe(3);
  });

  it('knows the square of an element', () => {
    const { wgsl } = emitted(shader('return (a[1] * a[1]) ** 3.0;', A));
    expect(wgsl).not.toContain('sign(');
  });

  it('gives the helper a name the module does not use', () => {
    const head = 'function _pow_odd_f32(x: f32): f32 { return x + 1.0; }';
    const { wgsl, glsl } = emitted(shader('return sin(x) ** 3.0 + _pow_odd_f32(x);', head));
    for (const text of [wgsl, glsl]) expect(text).toContain('_pow_odd_f32_1(sin(x), 3.0)');
  });
});

describe('the derivative of an integer power', () => {
  for (const mode of ['forward', 'reverse'] as const) {
    it(`writes pow(abs(x), 2.0) for d/dx x ** 3 at a negative x, ${mode} mode`, () => {
      const { read } = emitted(shader('return x ** 3.0;'));
      const d = grad(read.result.module, 'm', 'x', { mode });
      const wgsl = emitModule(d.module, wgslBackend);
      expect(wgsl).toContain('3.0 * pow(abs(x), 2.0)');
      expect(wgsl).not.toContain('pow(x, ');
      expect(emitGlslModule(d.module, 'fragment')).not.toContain('pow(x, ');
      if (mode === 'forward') expect(compileModule(d.module).fns[d.name]!(-0.5, 1)).toBe(0.75);
      else expect(compileModule(d.module).fns[d.name]!(-0.5, 1)).toEqual({ x: 0.75 });
    });
  }
});

describe('every optimization level writes the defined form', () => {
  it('at O0', () => {
    const { read } = emitted(shader('const k = 2.0; return x ** k;'));
    const wgsl = emitModuleAt(read.result.module, wgslBackend, 'O0');
    expect(wgsl).toContain('pow(abs(x), k)');
  });
});
