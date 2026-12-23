import { describe, expect, it } from 'bun:test';
import type { ModuleDecl } from '../ir/index.js';
import { fragment, hosted } from './host-calls-fixtures.js';
import { constProp } from './opt/const-prop.js';
import { copyProp } from './opt/copy-prop.js';
import { deadBranch } from './opt/dead-branch.js';
import { loopLoadReuse } from './opt/loop-load-reuse.js';
import { sinkAggregateInit } from './opt/sink-aggregate-init.js';
import { splitLocalArrays } from './opt/sroa.js';
import { varToLet } from './opt/var-to-let.js';

const body = (m: ModuleDecl): string => JSON.stringify(m.funcs.at(-1)!.body);

const events = (m: ModuleDecl): string[] =>
  [...body(m).matchAll(/"fn":"(host\w)"|"name":"(ext_gain)"/g)].map((x) => x[1] ?? x[2]!);

function keeps(pass: (m: ModuleDecl) => ModuleDecl, m: ModuleDecl, order: readonly string[]): void {
  expect(events(m)).toEqual([...order]);
  const out = pass(m);
  expect(body(out)).not.toBe(body(m));
  expect(events(out)).toEqual([...order]);
}

const loop = (element: string): ModuleDecl =>
  hosted(
    `function hostF(x: f32): f32 { return x; }
declare const input: storage<array<f32>, "read_write">;
export function f(n: u32): array<f32, 6> {
  let values: array<f32, 6> = [0., 0., 0., 0., 0., 0.];
  for (let k: u32 = 0; k < 6; k++) {
    for (let r: u32 = 0; r < 3; r++) { values[k] += ${element}; }
  }
  return values;
}`,
    'hostF',
  );

describe('each optimizer pass keeps each host call and read in place (D5)', () => {
  it('const-prop', () => {
    keeps(
      constProp,
      fragment(`const two = 2.;
const a = ext_gain;
const b = hostF(two);
const c = hostF(two);
return a + b + c + ext_gain;`),
      ['ext_gain', 'hostF', 'hostF', 'ext_gain'],
    );
  });

  it('copy-prop', () => {
    keeps(
      copyProp,
      fragment(`const p = q;
const a = ext_gain;
const b = hostF(p);
const c = hostF(p);
return a + b + c + ext_gain;`),
      ['ext_gain', 'hostF', 'hostF', 'ext_gain'],
    );
  });

  it('var-to-let', () => {
    keeps(
      varToLet,
      fragment(`let a = ext_gain;
let b = hostF(q);
let unused = hostG(q);
return a + b + ext_gain;`),
      ['ext_gain', 'hostF', 'hostG', 'ext_gain'],
    );
  });

  it('loop-load-reuse moves no load of a loop that holds a host call', () => {
    const plain = loop('input[r]');
    expect(body(loopLoadReuse(plain))).not.toBe(body(plain));
    const m = loop('input[r] * hostF(1.)');
    expect(body(loopLoadReuse(m))).toBe(body(m));
  });

  it('sink-aggregate-init', () => {
    keeps(
      sinkAggregateInit,
      fragment(`let other: array<f32, 2> = [hostF(q), ext_gain];
let v: array<f32, 2> = other;
if (q > 0.) { v = [hostG(q), 0.]; }
return v[0] + v[1];`),
      ['hostF', 'ext_gain', 'hostG'],
    );
  });

  it('dead-branch', () => {
    keeps(
      deadBranch,
      fragment(`let r = 0.;
if (hostF(q) > 0.) { }
if (true) { r += hostG(q); }
return r;`),
      ['hostF', 'hostG'],
    );
  });

  it('sroa', () => {
    keeps(
      splitLocalArrays,
      fragment(`let v: array<f32, 2> = [hostF(q), hostG(q)];
v[0] += ext_gain;
return v[0] + v[1];`),
      ['hostF', 'hostG', 'ext_gain'],
    );
  });
});
