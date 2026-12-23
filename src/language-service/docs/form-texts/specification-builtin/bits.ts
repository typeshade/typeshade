import { ENGLISH } from '../../text/en/index.js';
import type { BitCountName } from '../../text/form-types/specification-builtin.js';
import type { FormTexts } from '../types.js';
import { merged, shaped, triple } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.bits;

const bitwise = (name: BitCountName): FormTexts => {
  const { param, returns } = t.counting[name];
  return triple(name, 'iu32', ['value'], { params: [param], returns });
};

export const BIT_FORM_TEXTS: FormTexts = merged(
  bitwise('countOneBits'),
  bitwise('reverseBits'),
  bitwise('countLeadingZeros'),
  bitwise('countTrailingZeros'),
  bitwise('firstLeadingBit'),
  bitwise('firstTrailingBit'),
  {
    'fn extractBits<N: num, T: iu32>(vec<N, T>, u32, u32) -> vec<N, T>': shaped(
      {
        kind: 'vec',
        domain: 'iu32',
        names: ['e', 'offset', 'count'],
        fixed: [1, 2],
      },
      t.extract,
    ),
    'fn extractBits<T: iu32>(T, u32, u32) -> T': shaped(
      {
        kind: 'scalar',
        domain: 'iu32',
        names: ['e', 'offset', 'count'],
        fixed: [1, 2],
      },
      t.extract,
    ),
    'extractBits(T, number, number)': shaped(
      {
        kind: 'generic',
        domain: 'iu32',
        names: ['e', 'offset', 'count'],
        fixed: [1, 2],
      },
      t.extract,
    ),
    'fn insertBits<N: num, T: iu32>(vec<N, T>, vec<N, T>, u32, u32) -> vec<N, T>': shaped(
      {
        kind: 'vec',
        domain: 'iu32',
        names: ['e', 'newbits', 'offset', 'count'],
        fixed: [2, 3],
      },
      t.insert,
    ),
    'fn insertBits<T: iu32>(T, T, u32, u32) -> T': shaped(
      {
        kind: 'scalar',
        domain: 'iu32',
        names: ['e', 'newbits', 'offset', 'count'],
        fixed: [2, 3],
      },
      t.insert,
    ),
    'insertBits(T, T, number, number)': shaped(
      {
        kind: 'generic',
        domain: 'iu32',
        names: ['e', 'newbits', 'offset', 'count'],
        fixed: [2, 3],
      },
      t.insert,
    ),
    'fn ldexp<N: num, T: f32_f16, U: i32>(vec<N, T>, vec<N, U>) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: ['x', 'e'], fixed: [1], f64: true },
      {
        params: [t.ldexp.value, t.ldexp.vectorExponent],
        returns: t.ldexp.returns,
      },
    ),
    'fn ldexp<T: f32_f16, U: i32>(T, U) -> T': {
      ...shaped(
        { kind: 'scalar', domain: 'f32_f16', names: ['x', 'e'], fixed: [1], f64: true },
        {
          params: [t.ldexp.value, t.ldexp.scalarExponent],
          returns: t.ldexp.returns,
        },
      ),
      typeParams: {
        X: t.ldexp.valueType,
        E: t.ldexp.exponentType,
      },
    },
    'ldexp(T, Numeric)': shaped(
      { kind: 'generic', domain: 'f32_f16', names: ['x', 'e'], fixed: [1], f64: true },
      {
        params: [t.ldexp.value, t.ldexp.genericExponent],
        returns: t.ldexp.returns,
      },
    ),
  },
);
