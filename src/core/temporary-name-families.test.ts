// Verifies: Rule 3.2.

import { describe, expect, it } from 'bun:test';
import { packModule } from '../compiler/ts/pack.js';
import { bothHalves, bothTake } from '../testing/both-halves.js';

const HEADER = `"use typeshade";
declare const st: storage<f32[]>;
declare const si: storage<i32[]>;
`;
const POSITION = `interface O { p: builtin<"position">; }
@vertex export function v(i: builtin<"vertex_index">): O { return { p: vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0, 1) }; }
`;

interface Family {
  readonly family: string;
  readonly declarations?: string;
  readonly body: (n: string) => string;
  readonly fires: RegExp;
  readonly webgpuOnly?: true;
  readonly names: readonly string[];
}

const FAMILIES: readonly Family[] = [
  {
    family: '_cse and _lc (cse, cse-local)',
    body: (n) => `return vec4(${n} + st[2] * st[3], st[2] * st[3], 0., 1.);`,
    fires: /\b_(?:cse|lc)0\b/u,
    names: ['_cse0', '_lc0'],
  },
  {
    family: '_licm and _gv (licm, gvn)',
    body: (n) =>
      `let acc = ${n}; for (let j = 0; j < 3; j++) { acc += st[2] * st[3] * f32(j); } return vec4(acc, 0., 0., 1.);`,
    fires: /\b_(?:gv|cse)0\b/u,
    names: ['_gv0', '_cse0'],
  },
  {
    family: '_licm of a nested loop (licm, loop-load-reuse)',
    body: (n) =>
      `let a = ${n}; let r = 0.; for (let o = 0; o < 4; o++) { for (let j = 0; j < 3; j++) { r += st[j] * f32(o) + a; } } return vec4(r * 0.01, 0., 0., 1.);`,
    fires: /\b_licm0\b/u,
    names: ['_licm0', '_licm1', '_gv0'],
  },
  {
    family: '_sc (cse-local short-circuit)',
    body: (n) =>
      `let a = ${n}; let d = vec2(st[2], a) - vec2(st[3], st[1]); let ok = st[0] > 1. && length(d - vec2(0.1, 0.2)) <= dot(d - vec2(0.1, 0.2), vec2(1., 2.)); return vec4(select(0., 1., ok), a, 0., 1.);`,
    fires: /\b_sc0\b/u,
    names: ['_sc0', '_lc1'],
  },
  {
    family: '_storage (storage-load-reuse)',
    body: (n) =>
      `let a = ${n}; let x = st[1] * a; let y = st[1] + st[2]; let z = st[2] * st[1]; return vec4(x + y * 0.1, z * 0.1, a, 1.);`,
    fires: /\b_storage0\b|\b_cse0\b/u,
    names: ['_storage0', '_storage1', '_cse1'],
  },
  {
    family: '_ifc (if-convert)',
    body: (n) =>
      `let a = ${n}; let r = 0.; for (let j = 0; j < 3; j++) { if (si[j] > 0) { r += st[0] * a; } else { r -= st[1]; } } return vec4(r, 0., 0., 1.);`,
    fires: /\b_ifc0\b/u,
    names: ['_ifc0', '_ifc1'],
  },
  {
    family: '_sel (select-composite)',
    declarations: 'interface P { a: f32; b: f32; }\n',
    body: (n) =>
      `let p: P = ${n} > 0. ? { a: 1., b: ${n} } : { a: 2., b: 3. }; return vec4(p.a, p.b, 0., 1.);`,
    fires: /\b_sel0\b/u,
    names: ['_sel0'],
  },
  {
    family: '_uN_ (unroll)',
    body: (n) =>
      `let a = ${n}; let r = 0.; for (let j = 0; j < 3; j++) { let t = st[j] * a; r += t * t; } return vec4(r * 0.01, 0., 0., 1.);`,
    fires: /\b_u0_t\b/u,
    names: ['_u0_t', '_u1_t'],
  },
  {
    family: '_iN (inline-small)',
    declarations:
      'interface P2 { a: f32; b: f32; }\nfunction mk(x: f32, y: f32): P2 { return { a: x * 2., b: y + x }; }\nfunction use2(p: P2, k: f32): f32 { return p.a * k + p.b; }\n',
    body: (n) =>
      `let a = ${n}; return vec4(use2(mk(st[0], a), st[2]) * 0.1, use2(mk(a, st[1]), st[3]) * 0.1, 0., 1.);`,
    fires: /\b_i0a0\b/u,
    names: ['_i0a0'],
  },
  {
    family: 'the sequence entry field (_seqN)',
    declarations:
      'declare const rw: storage<f32[], "read_write">;\nfunction bump(x: f32): bool { rw[0] = rw[0] + x; return rw[0] > 0.; }\n',
    body: (n) =>
      `let a = ${n}; let ok = st[0] > 1. && bump(a); return vec4(ok ? a : 0., rw[0] * 0.01, 0., 1.);`,
    fires: /\b_seq0\b/u,
    webgpuOnly: true,
    names: ['_seq0'],
  },
];

const POSITIONS: Readonly<Record<string, (n: string, family: Family) => string>> = {
  uniform: (n, family) =>
    `${HEADER}${family.declarations ?? ''}declare const ${n}: uniform<f32>;\n${POSITION}@fragment export function f(): vec4 { ${family.body(n)} }\n`,
  const: (n, family) =>
    `${HEADER}${family.declarations ?? ''}const ${n} = 0.25;\n${POSITION}@fragment export function f(): vec4 { ${family.body(n)} }\n`,
  parameter: (n, family) =>
    `${HEADER}${family.declarations ?? ''}function g(${n}: f32): vec4 { ${family.body(n)} }\n${POSITION}@fragment export function f(): vec4 { return g(0.25); }\n`,
};

function emitted(source: string, family: Family): { wgsl: string; fragment: string } {
  if (family.webgpuOnly) {
    const halves = bothHalves(source);
    expect(halves.editor).toEqual([]);
    expect(halves.result.diagnostics.map((d) => d.code)).toEqual(['TS8015']);
    return { wgsl: halves.result.wgsl ?? '', fragment: '' };
  }
  const { result } = bothTake(source);
  const pack = packModule(result.module, { console: false });
  const draw = Object.values(pack.gl?.draws ?? {})[0] as { fragment?: string } | undefined;
  return { wgsl: result.wgsl ?? '', fragment: draw?.fragment ?? '' };
}

function localDeclarations(text: string): string[] {
  return [
    ...text.matchAll(/^\s+(?:let|var|float|int|uint|bool|vec\d|ivec\d|uvec\d) (\w+)(?: =|;)/gmu),
  ].map((m) => m[1]!);
}

function parameterDeclaredTwice(text: string, name: string): boolean {
  const body = /\b(?:fn|vec4|float) g\(([^)]*)\)[^{]*\{([\s\S]*?)\n\}/u.exec(text);
  if (!body) return false;
  const inHeader = new RegExp(`\\b${name}\\b`, 'u').test(body[1]!);
  return inHeader && localDeclarations(body[2]!).includes(name);
}

function nearMiss(name: string): string {
  return name.replace(
    /(\d+)(_?[a-z0-9]*)$/iu,
    (_m, digits: string, rest: string) => `${Number(digits) + 5}${rest}`,
  );
}

function renamed(text: string, from: string, to: string): string {
  return text.replaceAll(new RegExp(`(?<![A-Za-z0-9])${from}(?![A-Za-z0-9])`, 'gu'), to);
}

describe('every family of compiler temporaries avoids an authored name (Rule 3.2)', () => {
  for (const family of FAMILIES) {
    describe(family.family, () => {
      it('the program still makes the temporary of the family', () => {
        const { wgsl, fragment } = emitted(POSITIONS.uniform!('qq', family), family);
        expect(wgsl + fragment).toMatch(family.fires);
      });

      for (const name of family.names) {
        for (const [position, build] of Object.entries(POSITIONS)) {
          it(`${name} as a ${position} is not declared again as a local`, () => {
            const { wgsl, fragment } = emitted(build(name, family), family);
            if (position === 'parameter') {
              expect(parameterDeclaredTwice(wgsl, name), 'WGSL').toBe(false);
              expect(parameterDeclaredTwice(fragment, name), 'GLSL').toBe(false);
            } else {
              expect(localDeclarations(wgsl), 'WGSL').not.toContain(name);
              expect(localDeclarations(fragment), 'GLSL').not.toContain(name);
            }
          });
        }

        it(`${nearMiss(name)}, a near miss of ${name}, leaves the text of the same program`, () => {
          const miss = nearMiss(name);
          for (const position of ['uniform', 'const'] as const) {
            const plain = emitted(POSITIONS[position]!('qq', family), family);
            const near = emitted(POSITIONS[position]!(miss, family), family);
            expect(renamed(near.wgsl, miss, 'qq'), `WGSL ${position}`).toBe(plain.wgsl);
            expect(renamed(near.fragment, miss, 'qq'), `GLSL ${position}`).toBe(plain.fragment);
          }
        });
      }
    });
  }
});
