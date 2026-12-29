// Verifies: Rule 7.9
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agrees, program, ramp, zeros } from '../../../testing/kernel-agreement.js';

const kernel = (body: string): string =>
  `export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    ${body}
  }
}`;
const args = [zeros(5), ramp(6, 0.5)];

const maybe = 'let c = 1.; const mb = (d: f32): f32 | undefined => { c += d; return c; };';
const pair = 'let la: array<f32, 2> = [1., 2.];';
const sum = 'xs.reduce((a, x) => a + x, 0.)';
const adds = 'xs.reduce((a, x) => { c += 1.; return a + x * c; }, 0.)';
const replaces = 'xs.reduce((p, q) => { la = [31., 41.]; return p + q; }, 0.)';

describe('an array method of a kernel function beside what stands on its left', () => {
  it.each([
    ['a read, a moved call and a method (issue #3048)', `out[i] = c + (mb(1.) ?? 0.) + ${sum};`],
    ['a method on the left of a moved call', `out[i] = ${adds} + c + (mb(1.) ?? 0.) * c;`],
    ['a method between two moved calls', `out[i] = c + (mb(1.) ?? 0.) * ${adds} + (mb(2.) ?? 0.);`],
    [
      'a moved call as the start value',
      `out[i] = c + xs.reduce((a, x) => a + x * c, mb(2.) ?? 0.);`,
    ],
    [
      'a moved call that a callback gives back',
      `out[i] = xs.reduce((a, x) => c + (mb(x) ?? 0.), 0.);`,
    ],
    ['a variable that the callback writes', `const r = c + ${adds}; out[i] = r + c;`],
    ['two methods and a read of each side', `out[i] = c + ${adds} + c * 10. + ${adds} + c * 100.;`],
    ['a compound assignment', `c += ${adds}; out[i] = c;`],
    ['a start value that a method makes', `out[i] = xs.reduce((a, x) => a + x, c + ${adds}) + c;`],
  ])('gives the value of TypeScript for %s', (_form, body) => {
    agrees(kernel(`${maybe} ${body}`), args);
  });

  it('takes an element of unknown index that the callback never writes (issue #2797)', () => {
    agrees(
      kernel(`let c: array<f32, 3> = [0., 3., 5.];
    const r = c[1 + i % 2] + xs.reduce((a, x) => { c[0] += 1.; return a + x; }, 0.);
    out[i] = r + c[0];`),
      args,
    );
  });
});

describe('an array method of a kernel function whose callback replaces the written object (issue #2917)', () => {
  const refusal = (place: string, name: string): string =>
    `"${place}" is written here, and a call in this statement may replace the ${name} that ` +
    `holds it. TypeScript writes into the ${name} from before the call, ` +
    (name === 'object' ? 'which is not supported yet.' : 'and WGSL into the new one.');

  it.each([
    ['an element', `la[1] = ${replaces};`],
    ['a compound assignment', `la[1] += ${replaces};`],
    ['a statement in a loop of its own', `xs.forEach((x) => { la[1] = ${replaces}; });`],
    ['the header of a loop', `for (la[1] = ${replaces}; la[1] < 5.; la[1] += 1.) { }`],
    [
      'a closure that replaces it',
      `const put = (): void => { la = [31., 41.]; };
    la[1] = xs.reduce((p, q) => { put(); return p + q; }, 0.);`,
    ],
  ])('refuses %s, in both halves', (_form, body) => {
    const source = kernel(`${pair} ${body} out[i] = la[0] * 100. + la[1];`);
    bothRefuse(program(source), 'TS8099', refusal('la[1]', 'object'));
  });

  it('refuses a callback in the index of the written element, in both halves', () => {
    const index = 'u32(xs.reduce((p, q) => { la = [31., 41.]; return 1.; }, 0.))';
    const source = kernel(`${pair} la[${index}] = 5.; out[i] = la[0] * 100. + la[1];`);
    bothRefuse(program(source), 'TS8099', refusal(`la[${index}]`, 'object'));
  });

  it('refuses a component of a vector, in both halves', () => {
    const call = 'xs.reduce((p, q) => { v = vec2(31., 41.); return p + q; }, 0.)';
    const source = kernel(`let v = vec2(1., 2.); v.y = ${call}; out[i] = v.x * 100. + v.y;`);
    bothRefuse(program(source), 'TS8099', refusal('v.y', 'vector'));
  });

  it.each([
    ['a callback that writes another element', 'la[0] = q'],
    ['a callback that replaces another array', 'lb = [q, p]'],
  ])('gives the value of TypeScript for %s', (_form, write) => {
    agrees(
      kernel(`${pair} let lb: array<f32, 2> = [3., 4.];
    la[1] = xs.reduce((p, q) => { ${write}; return p + q; }, 0.);
    out[i] = la[0] * 100. + la[1] + lb[0] * 7. + lb[1];`),
      args,
    );
  });
});
