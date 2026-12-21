// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { packModule } from '../../compiler/ts/pack.js';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { GLSL_WRITER_GLOBALS } from '../reserved-words.js';

const HELPER_NAMES = [...GLSL_WRITER_GLOBALS];
const READS = (name: string, at: string): string =>
  `(st[${at}] + f32(su[${at}]) + f32(si[${at}]) + f32(i32(st[${at}])) + f32(u32(st[${at}])) + 0. * f32(${name} > 0.))`;

const DECLARATIONS = `"use typeshade";
declare const st: storage<f32[]>;
declare const su: storage<u32[]>;
declare const si: storage<i32[]>;
interface Out { p: builtin<"position">; }
`;

const VERTEX = `@vertex export function vs(i: builtin<"vertex_index">): Out { return { p: vec4(f32(i), 0, 0, 1) }; }\n`;
const FRAGMENT = `@fragment export function fs(): vec4 { return vec4(0.5, 0, 0, 1); }\n`;

interface Case {
  readonly where: string;
  readonly source: (name: string) => string;
  readonly stage: 'vertex' | 'fragment';
}

const LOOPED = (name: string, header: string): string =>
  `function h(${header}): f32 { let acc = 0.; for (let j = 0; j < 3; j++) { acc += ${READS(name, `u32(${name} + f32(j))`)}; } return acc; }\n`;

const CASES: readonly Case[] = [
  {
    where: 'a local of a fragment entry',
    stage: 'fragment',
    source: (n) =>
      DECLARATIONS +
      VERTEX +
      `@fragment export function fs(): vec4 { let ${n} = 0.25; return vec4(${READS(n, `u32(${n})`)}, 0, 0, 1); }\n`,
  },
  {
    where: 'a local of a vertex entry',
    stage: 'vertex',
    source: (n) =>
      DECLARATIONS +
      FRAGMENT +
      `@vertex export function vs(i: builtin<"vertex_index">): Out { let ${n} = 0.25 + f32(i); return { p: vec4(${READS(n, `u32(${n})`)}, 0, 0, 1) }; }\n`,
  },
  {
    where: 'a local of a helper that stays a function',
    stage: 'fragment',
    source: (n) =>
      DECLARATIONS +
      VERTEX +
      LOOPED(n, 'x: f32').replace('let acc', `let ${n} = x * 2.; let acc`) +
      `@fragment export function fs(): vec4 { return vec4(h(0.25) + h(0.5), 0, 0, 1); }\n`,
  },
  {
    where: 'a parameter of a helper that stays a function',
    stage: 'fragment',
    source: (n) =>
      DECLARATIONS +
      VERTEX +
      LOOPED(n, `${n}: f32`) +
      `@fragment export function fs(): vec4 { return vec4(h(0.25) + h(0.5), 0, 0, 1); }\n`,
  },
  {
    where: 'a parameter of a helper that a vertex entry calls',
    stage: 'vertex',
    source: (n) =>
      DECLARATIONS +
      FRAGMENT +
      LOOPED(n, `${n}: f32`) +
      `@vertex export function vs(i: builtin<"vertex_index">): Out { return { p: vec4(h(0.25) + h(0.5), 0, 0, 1) }; }\n`,
  },
];

const stageText = (source: string, stage: 'vertex' | 'fragment'): string => {
  const glsl = bothTake(source).result.glsl;
  return (stage === 'vertex' ? glsl?.vertex : glsl?.fragment) ?? '';
};

describe('a name the GLSL writer declares is not the name of a local (Rule 3.2)', () => {
  for (const name of HELPER_NAMES) {
    for (const c of CASES) {
      it(`${name} as ${c.where} gets a fresh GLSL spelling and keeps its name on WGSL`, () => {
        const source = c.source(name);
        const both = bothTake(source);
        const text = stageText(source, c.stage);
        expect(text).not.toMatch(new RegExp(`\\b(float|int|uint) ${name}\\b(?!\\()`, 'u'));
        expect(text).toMatch(new RegExp(`\\b(float|int|uint) ${name}_\\b`, 'u'));
        expect(both.result.wgsl).toContain(name);
        if (name !== '_start' && name !== 'typeshade_frag_pos') {
          expect(text).toMatch(/\b_sfetch\(|\b_f2[iu]\(/u);
        }
      });
    }
  }

  it.each(['_f2i', '_f2u'])(
    'gives %s, a parameter of a kernel helper, a fresh GLSL spelling',
    (name) => {
      const source =
        DECLARATIONS +
        `declare const xs: storage<f32[], "read_write">;\n` +
        LOOPED(name, `${name}: f32`) +
        `@compute([1]) export function k(gid: builtin<"global_invocation_id">) { xs[gid.x] = h(1.0) + h(2.0); }\n`;
      const both = bothTake(source);
      const entry = packModule(both.result.module!, { console: false }).gl?.computes?.['k'];
      const kernel = entry !== undefined && 'vertex' in entry ? entry.vertex : '';
      expect(kernel).not.toBe('');
      expect(kernel).not.toMatch(new RegExp(`\\b(float|int|uint) ${name}\\b(?!\\()`, 'u'));
      expect(kernel).toMatch(new RegExp(`\\b(float|int|uint) ${name}_\\b`, 'u'));
      expect(both.result.wgsl).toContain(name);
    },
  );

  it('leaves a program with no such local as it was', () => {
    const source =
      DECLARATIONS +
      VERTEX +
      `@fragment export function fs(): vec4 { let a = 0.25; return vec4(${READS('a', 'u32(a)')}, 0, 0, 1); }\n`;
    const text = stageText(source, 'fragment');
    expect(text).toContain('float a = 0.25;');
    expect(text).toContain('_sfetch(st, int(');
  });

  it('runs the CPU oracle and the WGSL under the authored name', () => {
    const source =
      DECLARATIONS +
      VERTEX +
      `@fragment export function fs(): vec4 { let _sfetch = 2.; return vec4(st[0] + _sfetch, 0, 0, 1); }\n`;
    const both = bothTake(source);
    const module = both.result.module!;
    const cm = compileModule(module);
    cm.setBinding('st', [1]);
    expect(cm.fns.fs!()).toEqual([3, 0, 0, 1]);
    expect(packModule(module, { console: false }).wgsl).toContain('_sfetch');
  });
});
