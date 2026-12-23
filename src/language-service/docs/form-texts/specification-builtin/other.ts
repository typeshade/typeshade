import { ENGLISH } from '../../text/en/index.js';
import type { ParamAndResult } from '../../text/form-types/facts.js';
import type { FormText, FormTexts } from '../types.js';

const t = ENGLISH.forms.specificationBuiltin.other;

const single = ({ param, returns }: ParamAndResult): FormText => ({
  params: [param],
  returns,
});

const typed = (type: string, text: ParamAndResult): FormText => ({
  typeParams: { T: type },
  ...single(text),
});

const BASE: FormTexts = {
  'array(V)': { typeParams: { V: t.tupleArray.type }, ...single(t.tupleArray) },
  'array(readonly T[])': {
    typeParams: { T: t.listArray.type, N: t.listArray.length },
    ...single(t.listArray),
  },
  'fn quantizeToF16(f32) -> f32': single(t.quantize),
  'fn quantizeToF16<N: num>(vec<N, f32>) -> vec<N, f32>': {
    typeParams: { V: t.quantizeVector.type },
    ...single(t.quantizeVector),
  },
  'quantizeToF16(T)': typed(t.quantizeVector.type, t.quantizeVector),
  'workgroupUniformLoad(T)': typed(t.uniformLoad.type, t.uniformLoad),
  'fn dot4U8Packed(u32, u32) -> u32': t.dot4U8,
  'fn dot4I8Packed(u32, u32) -> i32': t.dot4I8,
  'bitcast(BitcastArg<T>)': typed(t.bitcast.type, t.bitcast),
};

export const OTHER_FORM_TEXTS: FormTexts = {
  ...BASE,
  'quantizeToF16(f32)': BASE['fn quantizeToF16(f32) -> f32']!,
  'dot4U8Packed(u32, u32)': BASE['fn dot4U8Packed(u32, u32) -> u32']!,
  'dot4I8Packed(u32, u32)': BASE['fn dot4I8Packed(u32, u32) -> i32']!,
};
