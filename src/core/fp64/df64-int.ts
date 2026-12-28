import { f32T, fn, vec2fT, type FuncDecl } from '../ir/index.js';
import { dotOf } from './df64-int/dot.js';
import { df64_mul, df64_twoProd } from './df64-int/product.js';
import { df64_div } from './df64-int/quotient.js';
import { df64_sqrt } from './df64-int/root.js';
import { df64_add, df64_lessPair, df64_twoSum } from './df64-int/sum.js';
import { WIDTHS } from './df64-lib/vector-types.js';

const ofTwoWords = (name: string, exact: typeof df64_twoSum) =>
  fn(name, { a: f32T, b: f32T }, ({ a, b }) => exact({ a, b }));
const squareOfWord = (name: string) => fn(name, { a: f32T }, ({ a }) => df64_twoProd({ a, b: a }));
const ofTwoPairs = (name: string, rounded: typeof df64_add) =>
  fn(name, { a: vec2fT, b: vec2fT }, ({ a, b }) => rounded({ a, b }));
const squareOfPair = (name: string) => fn(name, { a: vec2fT }, ({ a }) => df64_mul({ a, b: a }));

export const DF64_INTEGER_LEAVES: ReadonlyMap<string, FuncDecl> = new Map(
  [
    df64_twoSum,
    ofTwoWords('df64_quickTwoSum', df64_twoSum),
    df64_twoProd,
    ofTwoWords('df64_twoProdInRange', df64_twoProd),
    squareOfWord('df64_twoSqrInRange'),
    df64_lessPair,
    df64_add,
    ofTwoPairs('df64_addInRange', df64_add),
    df64_mul,
    ofTwoPairs('df64_mulInRange', df64_mul),
    squareOfPair('df64_sqr'),
    squareOfPair('df64_sqrInRange'),
    ofTwoPairs('df64_product', df64_mul),
    ofTwoPairs('df64_sum', df64_add),
    df64_div,
    df64_sqrt,
    ...WIDTHS.map(dotOf),
  ].map(({ decl }) => [decl.name, decl]),
);
