import { fn, Let, vec2fT } from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { df64_add, df64_twoSum } from './arithmetic.js';
import { df64_abs } from './compare.js';

const along = (axis: string) =>
  fn(`df64_${axis}`, { x: vec2fT }, ({ x }) => {
    const words = Let(callFn(axis, vec2fT, x));
    return df64_twoSum({ a: words.x, b: words.y });
  });

const derivativesOf = (accuracy: string) => {
  const [dx, dy] = [along(`dpdx${accuracy}`), along(`dpdy${accuracy}`)];
  const width = fn(`df64_fwidth${accuracy}`, { x: vec2fT }, ({ x }) =>
    df64_add({ a: df64_abs({ a: dx({ x }) }), b: df64_abs({ a: dy({ x }) }) }),
  );
  return [dx, dy, width];
};

export const DF64_DERIVATIVES = ['', 'Coarse', 'Fine'].flatMap(derivativesOf);
