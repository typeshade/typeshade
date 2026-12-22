// Verifies: Rule 9.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const bothResult = (source: string) => bothTake(source).result;

const program = (expr: string, ret = 'vec3'): string =>
  `"use typeshade";\nexport function f(v: vec3, w: vec3, x: f32): ${ret} {\n  return ${expr};\n}\n`;

describe('a Math member takes a scalar, in both halves', () => {
  it('takes a scalar call of every member family, with the WGSL of the builtin', () => {
    const r = bothResult(`"use typeshade";
export function f(x: f32, y: f32): f32 {
  return Math.sqrt(x) + Math.max(x, y) + Math.min(x, 1.) + Math.pow(x, y) + Math.atan(y, x) + Math.cbrt(x) + Math.hypot(x, y);
}
`);
    expect(r.wgsl).toContain('sqrt(x)');
    expect(r.eval('f', [4, 3])).toBeCloseTo(
      Math.sqrt(4) + Math.max(4, 3) + Math.min(4, 1) + 4 ** 3 + Math.atan2(3, 4) + Math.cbrt(4) + 5,
      4,
    );
  });

  it('types a member as f32 in the editor', () => {
    const source = program('vec3(Math.max(x, 0.))');
    const hover = bothTake(source).hover('max(x, 0.)') ?? '';
    expect(hover).toContain('max(a: f32, b: f32): f32');
    expect(hover).not.toContain('vec');
  });
});

describe('a vector argument is refused in both halves, with the WGSL name that takes it', () => {
  it.each([
    ['Math.sqrt(v)', 'Math.sqrt takes a number; for a vec3 write sqrt(v).'],
    ['Math.sin(v + w)', 'Math.sin takes a number; for a vec3 write sin(v + w).'],
    ['Math.max(v, 0.)', 'Math.max takes a number; for a vec3 write max(v, 0.).'],
    ['Math.min(v, w)', 'Math.min takes a number; for a vec3 write min(v, w).'],
    ['Math.pow(v, w)', 'Math.pow takes a number; for a vec3 write v ** w.'],
    ['Math.atan(v, w)', 'Math.atan takes a number; for a vec3 write atan2(v, w).'],
    ['Math.cbrt(v)', 'Math.cbrt takes a number.'],
    ['Math.hypot(v, w)', 'Math.hypot takes a number.'],
    ['Math.fround(v)', 'Math.fround takes a number.'],
  ])('%s', (expr, text) => {
    bothRefuse(program(expr), 'TS8003', text);
  });

  it('names the type of the vector argument that is not the first', () => {
    bothRefuse(
      program('Math.max(x, v)'),
      'TS8003',
      'Math.max takes a number; for a vec3 write max(x, v).',
    );
  });

  it('refuses a matrix too', () => {
    bothRefuse(
      `"use typeshade";\nexport function f(m: mat3): mat3 {\n  return Math.abs(m);\n}\n`,
      'TS8003',
      'Math.abs takes a number; for a mat3x3 write abs(m).',
    );
  });
});

describe('the WGSL name takes the vector, and a component is a scalar', () => {
  it('takes sqrt, max, min, abs and ** on vectors', () => {
    const r = bothResult(program('sqrt(abs(v)) + max(v, 0.) + min(v, w) + v ** w'));
    expect(r.wgsl).toContain('sqrt(');
    expect(r.wgsl).toContain('max(');
  });

  it('takes Math on a component', () => {
    bothTake(program('vec3(Math.sqrt(Math.abs(v.x)), Math.max(v.y, 0.), Math.min(v.z, w.z))'));
  });
});

describe('a name bound to a Math member is scalar too, min and max included (change 0113)', () => {
  const OPEN = (member: string, written: string, fix: string): string =>
    `"${written}" here is Math.${member}, which takes a scalar; ${fix}.`;

  it('refuses a bound max and min on a vector, with the sentence that names the fix', () => {
    bothRefuse(
      `"use typeshade";\nconst { max } = Math;\nexport function f(v: vec3): vec3 { return max(v, 0.); }\n`,
      'TS8003',
      OPEN('max', 'max', 'leave max out of the pattern to call the builtin, which takes a vector'),
    );
    bothRefuse(
      `"use typeshade";\nconst m = Math.min;\nexport function f(v: vec3, w: vec3): vec3 { return m(v, w); }\n`,
      'TS8003',
      OPEN('min', 'm', 'call the builtin min, which takes a vector'),
    );
  });

  it('takes a bound max and min on scalars', () => {
    const r = bothResult(
      `"use typeshade";\nconst { max, min } = Math;\nexport function f(x: f32): f32 { return max(min(x, 1.), 0.); }\n`,
    );
    expect(r.eval('f', [2])).toBe(1);
  });
});

describe('Math.fround(x) is f32(x), in both halves', () => {
  const source = (param: string, expr: string, ret: string): string =>
    `"use typeshade";\nexport function f(x: ${param}): ${ret} {\n  const y = ${expr};\n  return y;\n}\n`;

  it.each(['f32', 'f64', 'i32', 'u32'])('gives an f32 from a %s', (param) => {
    const halves = bothTake(source(param, 'Math.fround(x)', 'f32'));
    expect(halves.hover('y =')).toContain('const y: f32');
    expect(halves.result.wgsl).toBe(bothTake(source(param, 'f32(x)', 'f32')).result.wgsl);
  });

  it.each([
    ['0.1', 'f32(0.1)'],
    ['3', 'f32(3.0)'],
  ])('gives an f32 from the literal %s', (literal, emitted) => {
    const halves = bothTake(source('f32', `Math.fround(${literal})`, 'f32'));
    expect(halves.hover('y =')).toContain('const y: f32');
    expect(halves.result.wgsl).toContain(`let y = ${emitted};`);
  });

  it('narrows an f64 where the CPU tier runs it (Rule 11.7)', () => {
    const halves = bothTake(source('f64', 'x - f64(Math.fround(x))', 'f64'));
    const cpu = compileModule(halves.result.module, { precision: 'f32', gpuStubs: true });
    expect(cpu.fns.f!(0.1 as never)).toBe(0.1 - Math.fround(0.1));
  });

  it('narrows an f64 through a name bound to the member', () => {
    const halves = bothTake(
      `"use typeshade";\nconst { fround } = Math;\nexport function f(x: f64): f32 {\n  return fround(x);\n}\n`,
    );
    expect(halves.result.wgsl).toContain('return df64_narrow(x);');
  });

  it.each(['bool', 'vec3'])('refuses a %s', (param) => {
    bothRefuse(source(param, 'Math.fround(x)', 'f32'), 'TS8003', 'Math.fround takes a number.');
  });

  it('refuses an argument with two readings, naming the call that is written', () => {
    bothRefuse(
      source('f32', 'Math.fround(3000000000 | 0)', 'f32'),
      'TS8003',
      '"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "Math.fround()" does not say which value it means. Write "i32(3000000000 | 0)" for the i32 value.',
    );
  });

  const loop = (start: string, bound: string, step: string, add: string): string =>
    `"use typeshade";\nexport function f(x: f32): f32 {\n  let s = 0.;\n  for (let i = ${start}; ${bound}; ${step}) {\n    s += ${add};\n  }\n  return s;\n}\n`;

  it.each(['Math.fround(0)', 'fround(0)', '+Math.fround(0)', 'Math.fround(0) + 0'])(
    'keeps a for counter that starts at %s an f32 (Rule 7.5)',
    (start) => {
      const halves = bothTake(
        loop(start, 'i < x', 'i += 0.5', 'i').replace(
          'export function',
          'const { fround } = Math;\nexport function',
        ),
      );
      expect(halves.hover('i = ')).toContain('let i: f32');
      expect(halves.result.eval('f', [1])).toBe(0.5);
    },
  );

  it('divides an f32 counter started by Math.fround as TypeScript does', () => {
    const halves = bothTake(loop('Math.fround(0)', 'i < 4', 'i++', 'i / 2'));
    expect(halves.result.wgsl).toContain('var i: f32 = f32(0.0)');
    expect(halves.result.eval('f', [0])).toBe(3);
  });

  it('refuses a call with no argument', () => {
    bothRefuse(
      source('f32', 'Math.fround()', 'f32'),
      'TS8019',
      'Math.fround expects 1 argument(s), got 0.',
    );
  });
});
