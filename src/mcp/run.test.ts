import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { runOnCpu } from './run.js';

const SOURCE = `"use typeshade";
declare function hf(x: f32): f32;
declare const g: extern<f32>;
export function both(x: f32): f32 { return hf(x) * g; }
export function neither(x: f32): f32 { return x; }
`;

describe('the run tool and a symbol the host supplies', () => {
  const { module } = compile(SOURCE);

  it('names the symbols and says that it takes no implementation of them yet', () => {
    expect(() => runOnCpu(module, { function: 'both', args: [1] })).toThrow(
      'The run did not start:\n- both uses "g" and "hf", which the host supplies, and this tool ' +
        'does not take implementations of host symbols yet. Use compile(source, { externs }) ' +
        'from code.',
    );
  });

  it('runs a function that reaches none', () => {
    expect(runOnCpu(module, { function: 'neither', args: [3] })).toContain('neither returned 3');
  });
});

describe('the run tool and a parameter named like a module variable', () => {
  const { module } = compile(`"use typeshade";
let G = 7.;
function d(x: f32 = G): f32 { return x; }
export function h(G: f32): f32 { return d() + G; }
`);

  it('names the parameter as written', () => {
    expect(() => runOnCpu(module, { function: 'h', args: [] })).toThrow('h(G: f32) -> f32');
    expect(() => runOnCpu(module, { function: 'h', args: ['x'] })).toThrow('argument G: ');
  });
});
