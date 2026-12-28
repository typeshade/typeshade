import { describe, expect, it } from 'bun:test';
import type { ModuleDecl } from '../ir/index.js';
import { flushSubnormals } from '../testing/flush-subnormals.js';
import { f64T } from '../ir/index.js';
import { calls, EXACT, operates, type F64Form } from '../testing/f64-forms/form.js';
import { emulatedRun, moduleOf } from '../testing/f64-forms/parity.js';

type Row = readonly [form: string, args: readonly number[], expected: number];

const form = (name: string, body: F64Form['body'], params: number): F64Form => ({
  name: `of_${name}`,
  params: Array.from({ length: params }, () => f64T),
  ret: f64T,
  body,
  sample: () => [],
  within: EXACT,
});
const FORMS: readonly F64Form[] = [
  form('remainder', operates('%'), 2),
  ...['abs', 'atan', 'f64Cbrt'].map((name) => form(name, calls(name), 1)),
  ...['atan2', 'mod'].map((name) => form(name, calls(name), 2)),
];

const LARGE = 3.4028234e38;
const TINY = 2 ** -126;
const FAR = Infinity;

const ROWS: Readonly<Record<string, readonly Row[]>> = {
  'at an end of the range': [
    ['f64Cbrt', [LARGE], Math.cbrt(LARGE)],
    ['f64Cbrt', [-LARGE], -Math.cbrt(LARGE)],
    ['f64Cbrt', [TINY], Math.cbrt(TINY)],
    ['f64Cbrt', [FAR], FAR],
    ['mod', [-1e-20, 1e-19], 9e-20],
    ['mod', [-1e-22, 3e-22], 2e-22],
    ['mod', [-(2 ** -76), 2 ** -75], 2 ** -76],
    ['mod', [1e-22, -3e-22], -2e-22],
    ['mod', [-1e-30, 1e-10], 1e-10 - 1e-30],
  ],
  'whose quotient the pair does not hold': [
    ['remainder', [1e30, 89], 0],
    ['remainder', [1e30, 200], 0],
    ['remainder', [1e38, 0.1], 0],
    ['remainder', [1e38, 1e-10], 0],
    ['remainder', [-1e25, 2 * Math.PI], 0],
    ['remainder', [576461164620283900, 40.85357666015625], 0],
    ['mod', [-1e38, 0.1], 0],
    ['remainder', [FAR, 2], NaN],
    ['remainder', [1, 0], NaN],
    ['remainder', [2, FAR], 2],
  ],
  'beside an infinity or a NaN': [
    ['atan2', [FAR, 1e38], Math.PI / 2],
    ['atan2', [-FAR, -1e38], -Math.PI / 2],
    ['atan2', [1e38, FAR], 0],
    ['atan2', [1e38, -FAR], Math.PI],
    ['atan2', [FAR, FAR], Math.PI / 4],
    ['atan2', [-FAR, -FAR], (-3 * Math.PI) / 4],
    ['atan', [FAR], Math.PI / 2],
    ['atan2', [NaN, 0], NaN],
    ['atan2', [0, NaN], NaN],
    ['atan2', [NaN, FAR], NaN],
    ['atan2', [FAR, NaN], NaN],
    ['atan2', [0, 0], 0],
    ['atan2', [0, -1], Math.PI],
  ],
};

const DEVICES: Readonly<Record<string, (m: ModuleDecl) => ModuleDecl>> = {
  'keeps subnormals': (m) => m,
  'flushes subnormals': flushSubnormals,
};

describe.each(
  (['float', 'integer'] as const).flatMap((flavor) =>
    Object.keys(DEVICES).map((device) => [flavor, device] as const),
  ),
)('an f64 of the %s flavour on a device that %s', (flavor, device) => {
  const run = emulatedRun(moduleOf(FORMS), flavor, DEVICES[device]!);

  it.each(
    Object.entries(ROWS).flatMap(([which, rows]) =>
      rows.map(([name, args, expected]) => ({ which, name, args, expected })),
    ),
  )('gives $name of $args, $which', ({ name, args, expected }) => {
    const [got] = run(`of_${name}`, ...args);
    if (!Number.isFinite(expected) || expected === 0) expect(got! + 0).toBe(expected);
    else expect(Math.abs(got! - expected)).toBeLessThanOrEqual(Math.abs(expected) * 2 ** -44);
  });

  it('gives the absolute value of -0 the sign of 0', () => {
    expect(Object.is(run('of_abs', -0)[0], 0)).toBe(true);
  });
});
