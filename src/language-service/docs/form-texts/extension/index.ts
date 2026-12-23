import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.extension;

const modByScalar = (type: string) => ({
  params: [t.mod.vectorDividend, t.mod.vectorDivisor],
  returns: t.mod.vectorResult(type),
});

export const EXTENSION_FORM_TEXTS: FormTexts = {
  'fill(T)': {
    typeParams: { T: t.fill.type, N: t.fill.length },
    params: [t.fill.param],
    returns: t.fill.returns,
  },
  'uniform(number | { group?: number; binding?: number }, number)': {
    typeParams: { T: t.uniform.type },
    params: [t.slot, t.binding],
    returns: t.uniform.returns,
  },
  'storage(number | { group?: number; binding?: number }, number)': {
    typeParams: { T: t.storage.type, A: t.storage.access },
    params: [t.slot, t.binding],
    returns: t.storage.returns,
  },
  'mod(A, B)': {
    typeParams: { A: t.mod.dividendType, B: t.mod.divisorType },
    params: [t.mod.dividend, t.mod.scalarDivisor],
    returns: t.mod.scalarResult,
  },
  'mod(vec2, number)': modByScalar('vec2'),
  'mod(vec3, number)': modByScalar('vec3'),
  'mod(vec4, number)': modByScalar('vec4'),
  'mod(vec2f64, number)': modByScalar('vec2f64'),
  'mod(vec3f64, number)': modByScalar('vec3f64'),
  'mod(vec4f64, number)': modByScalar('vec4f64'),
  'mod(T, T)': {
    typeParams: { T: t.mod.genericType },
    params: [t.mod.genericDividend, t.mod.genericDivisor],
    returns: t.mod.genericResult,
  },
  'random(f32 | vec2 | vec3)': {
    params: [t.random.param],
    returns: t.random.returns,
  },
  'structuredClone(T)': {
    typeParams: { T: t.clone.type },
    params: [t.clone.param],
    returns: t.clone.returns,
  },
  'zip(array<A, N>, array<B, N>, (a: A, b: B) => R)': {
    typeParams: {
      A: t.zip.firstElement,
      B: t.zip.secondElement,
      R: t.zip.resultElement,
      N: t.zip.length,
    },
    params: [t.zip.firstArray, t.zip.secondArray, t.zip.combine],
    returns: t.zip.returns,
  },
};
