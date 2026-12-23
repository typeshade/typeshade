import { ENGLISH } from '../../text/en/index.js';
import type { Quantifier } from '../../text/form-types/specification-builtin.js';
import type { FormTexts } from '../types.js';
import { merged } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.selection;

const SELECT_ARM =
  'T extends (...args: never[]) => unknown ? never : [ keyof T & ( | typeof textureTag | typeof storageTextureTag | typeof depthTextureTag | typeof samplerTag | typeof samplerComparisonTag ), ] extends [never] ? ( [T] extends [never] ? false : T extends { readonly length: infer L } ? typeof arrayTag extends keyof T ? number extends L ? true : false : false : false ) extends true ? never : true extends { [K in keyof T]: [T[K]] extends [never] ? false : T[K] extends { readonly length: infer L } ? typeof arrayTag extends keyof T[K] ? number extends L ? true : false : false : false }[keyof T] ? never : T : never';

const anyOrAll = (name: Quantifier): FormTexts => ({
  [`fn ${name}(bool) -> bool`]: {
    params: [t.test.scalar.param],
    returns: t.test.scalar.returns,
  },
  [`fn ${name}<N: num>(vec<N, bool>) -> bool`]: {
    typeParams: { V: t.test.vectorType },
    params: [t.test.vectorParam],
    returns: t.test.vectorResult(name),
  },
  [`${name}(bool | BoolVec)`]: {
    params: [t.test.eitherParam],
    returns: t.test.eitherResult(name),
  },
});

export const SELECTION_FORM_TEXTS: FormTexts = merged(
  {
    'fn select<N: num, T: scalar>(vec<N, T>, vec<N, T>, vec<N, bool>) -> vec<N, T>': {
      typeParams: { V: t.vectorType },
      ...t.byVector,
    },
    'fn select<T: scalar, N: num>(vec<N, T>, vec<N, T>, bool) -> vec<N, T>': {
      typeParams: { V: t.vectorType },
      ...t.byBool,
    },
    'fn select<T: scalar>(T, T, bool) -> T': {
      typeParams: {
        FalseValue: t.scalar.falseType,
        TrueValue: t.scalar.trueType,
      },
      params: t.scalar.params,
      returns: t.scalar.returns,
    },
    'select(T, T, bool | BoolVec)': {
      typeParams: { T: t.generic.type },
      params: t.generic.params,
      returns: t.generic.returns,
    },
    [`select(${SELECT_ARM}, ${SELECT_ARM}, bool)`]: {
      typeParams: { T: t.whole.type },
      params: t.whole.params,
      returns: t.whole.returns,
    },
  },
  anyOrAll('any'),
  anyOrAll('all'),
  {
    'fn storageBarrier()': { params: [] },
    'fn workgroupBarrier()': { params: [] },
  },
);
