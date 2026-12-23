import { expect } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import type { Expr, ModuleDecl } from '../ir/index.js';
import type { ExternDecl } from '../ir/host-functions.js';
import { mapStmt } from './opt/ir-transform.js';

export function hosted(source: string, ...names: readonly string[]): ModuleDecl {
  const r = compile(`"use typeshade";\n${source}`, { fileName: 'm.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const m = r.module;
  const externs: ExternDecl[] = m.funcs
    .filter((f) => names.includes(f.name))
    .map((f) => ({ kind: 'function', name: f.name, params: f.params, ret: f.ret }));
  const globals = m.bindings.filter((b) => b.name.startsWith('ext_'));
  externs.push(...globals.map((b) => ({ name: b.name, type: b.type })));
  const isGlobal = new Set(globals.map((b) => b.name));
  const mark = (e: Expr): Expr => {
    if (e.op === 'varref' && e.name === 'sw_q') return { op: 'param', type: e.type, name: 'q' };
    if (e.op === 'varref' && isGlobal.has(e.name))
      return { op: 'externref', type: e.type, name: e.name };
    if (e.op === 'call' && names.includes(e.fn)) {
      const { declRef: _declRef, ...rest } = e;
      return { ...rest, host: true };
    }
    return e;
  };
  return {
    ...m,
    externs,
    bindings: m.bindings.filter((b) => !isGlobal.has(b.name) && b.name !== 'sw_q'),
    funcs: m.funcs
      .filter((f) => !names.includes(f.name))
      .map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, mark)) })),
  };
}

export const HOST = `function hostF(x: f32): f32 { return x; }
function hostG(x: f32): f32 { return x + 1.; }
declare const ext_gain: uniform<f32>;
`;

export function fragment(body: string, extra = '', names = ['hostF', 'hostG']): ModuleDecl {
  return hosted(
    `${HOST}${extra}
@fragment export function fs(q: location<0, f32>): location<0, f32> {
${body}
}`,
    ...names,
  );
}
