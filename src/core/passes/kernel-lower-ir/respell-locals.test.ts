// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import type { FuncDecl, Stmt } from '../../ir/nodes.js';
import { kernelWorkgroups } from '../../kernel-workgroup.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { proveKernels } from '../parallel-loop.js';
import { authoredIn, respelledKernel, respellKernelLocals } from './respell-locals.js';

function kernel(body: string): { fn: FuncDecl; module: ReturnType<typeof compile>['module'] } {
  const r = compile(
    `"use typeshade";\nexport function k(a: array<f32>, out: array<f32>): void { ${body} }`,
  );
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return { fn: r.module.funcs.find((f) => f.name === 'k')!, module: r.module };
}

function declared(body: readonly Stmt[]): string[] {
  const names: string[] = [];
  const walk = (s: Stmt): Stmt => {
    if (s.s === 'let' || s.s === 'var') names.push(s.name);
    if (s.s === 'for' && s.counted !== undefined) names.push(`for:${s.counted.name}`);
    return mapStmtExpr(s, (e) => e, walk);
  };
  body.forEach(walk);
  return names;
}

function referenced(body: readonly Stmt[]): Set<string> {
  const names = new Set<string>();
  const walk = (s: Stmt): Stmt =>
    mapStmtExpr(
      s,
      function visit(e) {
        if (e.op === 'varref') names.add(e.name);
        return e;
      },
      walk,
    );
  body.forEach(walk);
  return names;
}

const LOOP = 'for (let i: u32 = 0; i < out.length; i++)';

describe('respellKernelLocals gives a local of an entry name the next free spelling (Rule 3.2, #2139)', () => {
  it('renames a let, its uses and a counted loop counter', () => {
    const { fn } = kernel(
      `${LOOP} { let _k = a[i] * 2.; out[i] = _k; } for (let _c: u32 = 0; _c < out.length; _c++) { out[_c] = a[_c]; }`,
    );
    const { body, spelled } = respellKernelLocals(fn.body, []);
    expect([...spelled]).toEqual([
      ['_k', '_k_1'],
      ['_c', '_c_1'],
    ]);
    expect(declared(body)).toContain('_k_1');
    expect(declared(body)).toContain('for:_c_1');
    expect(declared(body)).not.toContain('_k');
    expect(referenced(body).has('_k')).toBe(false);
    expect(referenced(body).has('_k_1')).toBe(true);
    expect(referenced(body).has('_c')).toBe(false);
  });

  it('renames a var', () => {
    const { fn } = kernel(`let _live: f32 = 0.; ${LOOP} { out[i] = a[i] + _live; }`);
    const { body, spelled } = respellKernelLocals(fn.body, []);
    expect(spelled.get('_live')).toBe('_live_1');
    expect(declared(body)).toContain('_live_1');
    expect(referenced(body).has('_live')).toBe(false);
  });

  it('skips a spelling that an authored name already has', () => {
    const { fn } = kernel(`${LOOP} { let _k = a[i]; let _k_1 = _k * 2.; out[i] = _k_1; }`);
    const { spelled } = respellKernelLocals(fn.body, []);
    expect(spelled.get('_k')).toBe('_k_2');
  });

  it('skips a spelling that the caller says is taken', () => {
    const { fn } = kernel(`${LOOP} { let _k = a[i]; out[i] = _k; }`);
    expect(respellKernelLocals(fn.body, ['_k_1', '_k_2']).spelled.get('_k')).toBe('_k_3');
  });

  it('leaves every other name, and the body itself when no name clashes', () => {
    const { fn } = kernel(`${LOOP} { let x = a[i]; out[i] = x; }`);
    const { body, spelled } = respellKernelLocals(fn.body, []);
    expect(spelled.size).toBe(0);
    expect(body).toBe(fn.body);
  });
});

describe('respelledKernel respells the lowering copy and keeps the authored function (Rule 3.2, #2139)', () => {
  it('gives the lowering a function, a module and a proof that agree on the fresh spelling', () => {
    const { fn, module } = kernel(`${LOOP} { let _k = a[i] * 2.; out[i] = _k; }`);
    const proof = proveKernels(module)[0]!;
    const copy = respelledKernel(fn, module, proof)!;
    expect(declared(copy.fn.body)).toContain('_k_1');
    expect(declared(fn.body)).toContain('_k');
    expect(copy.module.funcs.find((f) => f.name === 'k')).toBe(copy.fn);
    expect(copy.proof.fn).toBe('k');
    expect(copy.proof.loops[0]!.ok).toBe(true);
    expect(copy.authored.get('_k_1')).toBe('_k');
  });

  it('returns nothing for a kernel with no clashing name', () => {
    const { fn, module } = kernel(`${LOOP} { out[i] = a[i]; }`);
    expect(respelledKernel(fn, module, proveKernels(module)[0]!)).toBeUndefined();
  });

  it('says the authored name in a refusal', () => {
    const authored = new Map([['_k_1', '_k']]);
    expect(authoredIn({ noGpu: 'it reduces "_k_1", which no op folds' }, authored)).toEqual({
      noGpu: 'it reduces "_k", which no op folds',
    });
    expect(authoredIn({ noWebgl2: 'loop 1 reduces "_k_1"' }, authored)).toEqual({
      noWebgl2: 'loop 1 reduces "_k"',
    });
    expect(authoredIn({ module: 1 }, authored)).toEqual({ module: 1 });
  });
});

describe('respelledKernel keeps the declared workgroup (Rule 3.2, #2139)', () => {
  it('the copy carries the extent that the original declares', () => {
    const { fn, module } = kernel(
      'for (let i: u32 = 0; i < out.length; i++) { let _k = a[i]; out[i] = _k; }',
    );
    kernelWorkgroups.set(fn, 128);
    const respelled = respelledKernel(fn, module, proveKernels(module)[0]!)!;
    expect(respelled.fn).not.toBe(fn);
    expect(kernelWorkgroups.get(respelled.fn)).toBe(128);
  });

  it('a kernel without a declared extent stays absent', () => {
    const { fn, module } = kernel(
      'for (let i: u32 = 0; i < out.length; i++) { let _k = a[i]; out[i] = _k; }',
    );
    const respelled = respelledKernel(fn, module, proveKernels(module)[0]!)!;
    expect(kernelWorkgroups.has(respelled.fn)).toBe(false);
  });
});
