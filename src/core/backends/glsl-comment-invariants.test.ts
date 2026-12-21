import { describe, expect, it } from 'bun:test';
import { glslEs300Backend } from './glsl.js';
import { boolT, f32T, i32T, u32T, vec3fT, voidT } from '../ir/index.js';
import type { ShaderType } from '../ir/index.js';

const backend = glslEs300Backend;
const type = (t: ShaderType): string => backend.typeName(t);
const mat = (cols: 2 | 3 | 4, rows: 2 | 3 | 4, elem = 'f32'): ShaderType =>
  ({ kind: 'mat', cols, rows, elem }) as ShaderType;
const codeOf = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (e) {
    return (e as { code?: string }).code ?? e?.constructor?.name;
  }
  return undefined;
};

describe('glslType spells a matrix column-major, square as matN', () => {
  it('spells a square matrix matN and the others matCxR', () => {
    expect(type(mat(2, 2))).toBe('mat2');
    expect(type(mat(4, 4))).toBe('mat4');
    expect(type(mat(2, 3))).toBe('mat2x3');
    expect(type(mat(3, 2))).toBe('mat3x2');
  });
  it('refuses the pre-lowering f64 family with SD0040', () => {
    expect(codeOf(() => type(mat(2, 2, 'f64')))).toBe('SD0040');
    expect(codeOf(() => type({ kind: 'f64' } as ShaderType))).toBe('SD0040');
    expect(codeOf(() => type({ kind: 'vec64', n: 3 } as ShaderType))).toBe('SD0040');
  });
  it('spells an array with its size and a void as void', () => {
    expect(type({ kind: 'array', elem: f32T, size: 4 } as ShaderType)).toBe('float[4]');
    expect(type({ kind: 'void' } as ShaderType)).toBe('void');
  });
});

describe('glslLit fails closed on a value no spelling can carry', () => {
  const lit = (v: number | boolean, t: ShaderType): string => backend.literal(v, t);
  it('spells a boolean and a bool that arrived as 0 or 1', () => {
    expect(lit(true, boolT)).toBe('true');
    expect(lit(false, boolT)).toBe('false');
    expect(lit(1, boolT)).toBe('true');
    expect(lit(0, boolT)).toBe('false');
  });
  it('refuses a bool that is neither 0 nor 1, NaN included', () => {
    expect(codeOf(() => lit(2, boolT))).toBe('SD0017');
    expect(codeOf(() => lit(Number.NaN, boolT))).toBe('SD0017');
  });
  it('refuses a non-scalar constant that carries a bare number', () => {
    expect(codeOf(() => lit(1, vec3fT))).toBe('SD0017');
  });
  it('spells an unsigned literal with u and a signed one without', () => {
    expect(lit(7, u32T)).toBe('7u');
    expect(lit(7, i32T)).toBe('7');
  });
});

describe('a module variable with no initializer starts at its zero', () => {
  const zero = (t: ShaderType): string =>
    backend.emitModuleVar!({ name: 'g', space: 'private', type: t }).replace(/^[^=]*= /u, '');
  it('writes the zero of a scalar, a vector, a matrix and an array', () => {
    expect(zero(f32T)).toBe('0.0;');
    expect(zero(boolT)).toBe('false;');
    expect(zero(vec3fT)).toBe('vec3(0.0);');
    expect(zero({ kind: 'vec', elem: 'bool', n: 2 } as ShaderType)).toBe('bvec2(false);');
    expect(zero(mat(3, 2))).toBe('mat3x2(0.0);');
    expect(zero({ kind: 'array', elem: f32T, size: 3 } as ShaderType)).toBe(
      'float[3](0.0, 0.0, 0.0);',
    );
  });
  it('refuses a struct, whose fields only the module being emitted lists', () => {
    expect(codeOf(() => zero({ kind: 'struct', name: 'S' } as ShaderType))).toBe('SD0030');
  });
  it('refuses a variable of a type that has no zero', () => {
    const texture = { kind: 'texture', dim: '2d', elem: 'f32' } as ShaderType;
    expect(codeOf(() => zero(texture))).toBe('SD0030');
  });
  it('refuses a workgroup variable', () => {
    const v = { name: 'w', space: 'workgroup', type: f32T } as const;
    expect(codeOf(() => backend.emitModuleVar!(v))).toBe('SD0030');
  });
});

describe('the backend spells what the shared walk asks of it', () => {
  it('spells each vector comparison as its builtin function', () => {
    const spell = (op: '<' | '<=' | '>' | '>=' | '==' | '!='): string =>
      backend.vectorCompare!(op, 'a', 'b');
    expect(spell('<')).toBe('lessThan(a, b)');
    expect(spell('<=')).toBe('lessThanEqual(a, b)');
    expect(spell('>')).toBe('greaterThan(a, b)');
    expect(spell('>=')).toBe('greaterThanEqual(a, b)');
    expect(spell('==')).toBe('equal(a, b)');
    expect(spell('!=')).toBe('notEqual(a, b)');
  });
  it('spells a float remainder as a truncating one, not as the flooring mod()', () => {
    expect(backend.floatMod!('a', 'b')).toBe('(a - b * trunc(a / b))');
  });
  it('matches the case label to the scrutinee and stacks several labels', () => {
    expect(backend.caseLabel!(3, u32T)).toBe('3u');
    expect(backend.caseLabel!(3, i32T)).toBe('3');
    expect(backend.caseLabels!(['1', '2u'])).toBe('case 1: case 2u:');
    expect(backend.caseBreak).toBe('break;');
  });
  it('declares a parameter inout only when its mode says so', () => {
    expect(backend.paramDecl!({ name: 'p', type: f32T, mode: 'inout' })).toBe('inout float p');
    expect(backend.paramDecl!({ name: 'p', type: f32T })).toBe('float p');
  });
  it('spells a struct as a plain GLSL struct with its fields in order', () => {
    const s = {
      name: 'S',
      fields: [
        { name: 'a', type: f32T },
        { name: 'b', type: vec3fT },
      ],
    };
    expect(backend.emitStruct!(s)).toBe('struct S {\n  float a;\n  vec3 b;\n};');
  });
});

describe('a raw statement lowers only through its glsl text', () => {
  it('returns the glsl text verbatim', () => {
    expect(backend.rawStmt!({ s: 'raw', glsl: 'x = 1.0;' })).toBe('x = 1.0;');
  });
  it('quotes at most 40 characters of a wgsl-only raw text', () => {
    const wgsl = `${'a'.repeat(40)}TAIL`;
    let message = '';
    try {
      backend.rawStmt!({ s: 'raw', wgsl });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('a'.repeat(40));
    expect(message).not.toContain('TAIL');
  });
});

describe('the backend declares a binding and refuses a function it cannot spell', () => {
  const texture = { kind: 'texture', dim: '2d', elem: 'f32' } as ShaderType;
  const binding = { group: 0, binding: 0, name: 't', space: 'uniform', type: texture } as const;
  it('keeps the precision a binding declares', () => {
    expect(backend.emitBinding!(binding)).toBe('uniform sampler2D t;');
    expect(backend.emitBinding!({ ...binding, precision: 'highp' })).toBe(
      'uniform highp sampler2D t;',
    );
  });
  it('refuses an entry function and a non-entry one that carries stage attrs', () => {
    const entry = { name: 'e', stage: 'vertex', params: [], ret: voidT, body: [] } as const;
    expect(codeOf(() => backend.emitFunc!(entry, undefined))).toBe('SD0030');
    const attrs = { name: 'f', attrs: ['@x'], params: [], ret: voidT, body: [] } as const;
    expect(codeOf(() => backend.emitFunc!(attrs, undefined))).toBe('SD0030');
    expect(backend.emitFunc!({ name: 'g', params: [], ret: voidT, body: [] }, undefined)).toBe(
      'void g() {\n\n}',
    );
  });
});
