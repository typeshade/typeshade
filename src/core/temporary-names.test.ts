// Verifies: Rule 3.2.

import { describe, expect, it } from 'bun:test';
import { packModule } from '../compiler/ts/pack.js';
import { bothTake } from '../testing/both-halves.js';
import { compileModule } from './oracle.js';

const HEADER = '"use typeshade";\ndeclare const st: storage<f32[]>;\n';
const FULLSCREEN = 'vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0, 1)';
const POSITION = `interface O { p: builtin<"position">; }
@vertex export function v(i: builtin<"vertex_index">): O { return { p: ${FULLSCREEN} }; }
`;
const ST = [5, 3, 0.5, 0.75];

interface Taken {
  readonly wgsl: string;
  readonly fragment: string;
  readonly vertex: string;
  readonly cpu: (entry: string, ...args: unknown[]) => unknown;
}

function glslOf(stage: object | undefined, key: 'fragment' | 'vertex'): string {
  const text = (stage as Record<string, unknown> | undefined)?.[key];
  return typeof text === 'string' ? text : '';
}

function take(source: string): Taken {
  const { result } = bothTake(source);
  const pack = packModule(result.module, { console: false });
  const cpu = compileModule(result.module);
  cpu.setBinding('st', ST);
  return {
    wgsl: result.wgsl ?? '',
    fragment: glslOf(Object.values(pack.gl?.draws ?? {})[0], 'fragment'),
    vertex: glslOf(Object.values(pack.gl?.vertices ?? {})[0], 'vertex'),
    cpu: (entry, ...args) =>
      (cpu.fns as Record<string, (...a: unknown[]) => unknown>)[entry]!(...args),
  };
}

function temporaryOf(text: string, declaration: RegExp, authored: string): string {
  const name = declaration.exec(text)?.[1];
  expect(name, `a temporary declared by ${String(declaration)} in\n${text}`).toBeDefined();
  expect(name).not.toBe(authored);
  return name!;
}

function declaredTwice(text: string): string[] {
  const twice: string[] = [];
  for (const body of text.split(/\n(?=fn |@vertex|@fragment|[a-z0-9]+ \w+\()/u)) {
    const seen = new Set<string>();
    const header = /\(([^)]*)\)/u.exec(body)?.[1] ?? '';
    const names = [
      ...[...header.matchAll(/(?:@\w+\(\w+\) )?(?:\w+ )?(\w+)\s*:/gu)].map((m) => m[1]!),
      ...[...header.matchAll(/(?:float|int|uint|vec\d|bool) (\w+)(?:,|$)/gu)].map((m) => m[1]!),
      ...[...body.matchAll(/^\s+(?:let|var|float|int|uint|vec\d|bool) (\w+) =/gmu)].map(
        (m) => m[1]!,
      ),
    ];
    for (const name of names) {
      if (seen.has(name)) twice.push(name);
      seen.add(name);
    }
  }
  return twice;
}

function expectDeclaredOnce(taken: Taken): void {
  expect(declaredTwice(taken.wgsl), 'WGSL').toEqual([]);
  expect(declaredTwice(taken.fragment), 'GLSL fragment').toEqual([]);
  expect(declaredTwice(taken.vertex), 'GLSL vertex').toEqual([]);
}

describe('a compiler temporary never takes a name an authored declaration has (Rule 3.2)', () => {
  it('a fragment entry parameter `_cse0` is read where the source reads it (WebGL2 drew 191, not 159)', () => {
    const taken = take(
      `${HEADER}interface O { p: builtin<"position">; _cse0: location<0, f32>; }
@vertex export function v(i: builtin<"vertex_index">): O { return { p: ${FULLSCREEN}, _cse0: 0.25 }; }
@fragment export function f(_cse0: location<0, f32>): vec4 { return vec4(_cse0 + st[2] * st[3], st[2] * st[3], 0., 1.); }
`,
    );
    expectDeclaredOnce(taken);
    expect(taken.cpu('f', 0.25)).toEqual([0.625, 0.375, 0, 1]);
    const temporary = temporaryOf(
      taken.fragment,
      /float (\w+) = \(_sfetch\(st, int\(2\)\)/u,
      '_cse0',
    );
    expect(taken.fragment).toContain(
      `_ret = vec4((_cse0 + ${temporary}), ${temporary}, 0.0, 1.0);`,
    );
    expect(taken.wgsl).toMatch(/\(_cse0 \+ (\w+)\), \1, 0\.0, 1\.0\)/u);
  });

  it('a module constant `_lc0` is read where the source reads it (WebGPU drew 191, not 159)', () => {
    const taken = take(
      `${HEADER}const _lc0 = 0.25;\n${POSITION}@fragment export function f(): vec4 { return vec4(_lc0 + st[2] * st[3], st[2] * st[3], 0., 1.); }\n`,
    );
    expectDeclaredOnce(taken);
    expect(taken.cpu('f')).toEqual([0.625, 0.375, 0, 1]);
    const temporary = temporaryOf(taken.wgsl, /let (\w+) = \(_storage\d \* _storage\d\);/u, '_lc0');
    expect(taken.wgsl).toContain(`vec4<f32>((_lc0 + ${temporary}), ${temporary}, 0.0, 1.0)`);
    expect(taken.fragment).toContain('_lc0 + ');
  });

  it('a uniform `_cse0` and a uniform `_lc0` are read where the source reads them', () => {
    for (const authored of ['_cse0', '_lc0']) {
      const taken = take(
        `${HEADER}declare const ${authored}: uniform<f32>;\n${POSITION}@fragment export function f(): vec4 { return vec4(${authored} + st[2] * st[3], st[2] * st[3], 0., 1.); }\n`,
      );
      expectDeclaredOnce(taken);
      const glslTemporary = temporaryOf(
        taken.fragment,
        /float (\w+) = \(_sfetch\(st, int\(2\)\)/u,
        authored,
      );
      expect(taken.fragment).toMatch(new RegExp(`${authored}\\S* \\+ ${glslTemporary}\\)`, 'u'));
      const wgslTemporary = temporaryOf(
        taken.wgsl,
        /let (\w+) = \(_storage\d \* _storage\d\);/u,
        authored,
      );
      expect(taken.wgsl).toContain(`+ ${wgslTemporary}), ${wgslTemporary}`);
    }
  });

  it('a vertex input `_cse0` is read where the source reads it (WebGL2 drew 96, not 223)', () => {
    const taken = take(
      `${HEADER}interface Q { p: builtin<"position">; q: location<0, f32>; }
@vertex export function v(i: builtin<"vertex_index">, _cse0: location<0, f32>): Q { return { p: ${FULLSCREEN}, q: _cse0 + st[2] * st[3] + st[2] * st[3] }; }
@fragment export function f(o: Q): vec4 { return vec4(o.q, 0., 0., 1.); }
`,
    );
    expectDeclaredOnce(taken);
    expect(taken.cpu('v', 0, 0.125)).toMatchObject({ q: 0.875 });
    const temporary = temporaryOf(
      taken.vertex,
      /float (\w+) = \(_sfetch\(st, int\(2\)\)/u,
      '_cse0',
    );
    expect(taken.vertex).toContain(`_cse0 + ${temporary}`);
  });

  it('a helper parameter `_cse0` and `_licm0` leave the helper one declaration of each name', () => {
    for (const authored of ['_cse0', '_licm0', '_lc0', '_gv0']) {
      const taken = take(
        `${HEADER}function g(${authored}: f32): f32 { let acc = ${authored}; for (let j = 0; j < 3; j++) { acc += st[2] * st[3] * f32(j); } return acc + st[2] * st[3]; }
${POSITION}@fragment export function f(): vec4 { return vec4(g(0.25) + g(0.5), 0., 0., 1.); }
`,
      );
      expectDeclaredOnce(taken);
      expect(taken.cpu('f')).toEqual([3.75, 0, 0, 1]);
    }
  });
});
