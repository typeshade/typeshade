import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { emitModuleAt } from '../../backends/wgsl.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import { buildManifest } from '../../manifest.js';
import { optimizeAt } from '../opt/optimize.js';
import { DISCARD_EFFECT, fnWrites, HOST_STATE, SYNC_WRITE } from '../effects.js';

const READ = 'textureLoad(ids, vec2i(1, 0), 0).x';
const inALoop = (call: string): string =>
  `let r = ${READ}; for (let i = 0; i < 3; i++) { r += ${READ} * ${call}; } r += ${READ};`;
const moduleOf = (source: string): ModuleDecl =>
  bothTake(
    `"use typeshade";
declare const ids: texture_2d<f32>;
declare const kept: texture_storage_2d<"r32float", "read">;
declare const put: texture_storage_2d<"r32float", "write">;
declare const out: storage<array<f32>>;
${source}`,
    { allowedWarnings: ['TS8070', 'TS8015'] },
  ).result.module;

const cut = (): ModuleDecl =>
  moduleOf(`function cut(v: f32): f32 { if (v < 0.5) { discard; } return v * 2.; }
@fragment export function none(uv: location<0, vec2f>): vec4f { return vec4f(cut(uv.x)); }
@fragment export function some(uv: location<0, vec2f>): vec4f { ${inALoop('cut(r)')} return vec4f(r); }`);
const meet = (): ModuleDecl =>
  moduleOf(`function meet(v: f32): f32 { workgroupBarrier(); return v * 2.; }
@compute([1]) export function none(): void { out[0] = meet(1.); }
@compute([1]) export function some(): void { ${inALoop('meet(r)')} out[0] = r; }`);
const ask = (): ModuleDecl =>
  moduleOf(`declare function h(x: f32): f32;
export function none(o: array<f32>, t: texture_2d<f32>): void { o[0] = h(o[0]); }
@compute([1]) export function reads(): void { out[0] = ${READ}; }`);

describe('a call that writes no memory, beside a sampled and a storage texture', () => {
  it.each([
    ['a discard', cut, 'cut', DISCARD_EFFECT],
    ['a barrier', meet, 'meet', SYNC_WRITE],
    ['a call of the host', ask, 'none', HOST_STATE],
  ])('writes nothing but its marker: %s', (_name, module, fn, marker) => {
    expect([...fnWrites(module()).get(fn)!.outside]).toEqual([marker]);
  });

  it.each([
    ['a discard', cut, [['none', []], ['some', [['ids', false]]]]], // prettier-ignore
    ['a barrier', meet, [['none', [['out', true]]], ['some', [['ids', false], ['out', true]]]]], // prettier-ignore
    ['a call of the host', ask, [['reads', [['ids', false], ['out', true]]]]], // prettier-ignore
  ])('gives the manifest no texture that the entry does not read: %s', (_name, module, want) => {
    const { entries } = buildManifest(module());
    expect(entries.map((e) => [e.name, e.bindings?.map((b) => [b.name, b.writes])])).toEqual(
      want as never,
    );
  });

  it('leaves one load of a sampled texture in a loop with a discard', () => {
    const text = emitModuleAt(optimizeAt(cut(), 'O2'), 'O0');
    expect(text.split('textureLoad(ids')).toHaveLength(2);
  });
});
