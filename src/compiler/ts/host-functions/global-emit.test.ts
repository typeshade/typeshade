// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { emitGlslFragment } from '../../../core/backends/glsl.js';
import { emitModule } from '../../../core/backends/wgsl.js';
import { mangleModule } from '../../../core/passes/mangle.js';
import { reflect } from '../../../core/reflect.js';
import { obfuscate } from '../../../emit-prod.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';
import { packModule } from '../pack.js';

const D = '"use typeshade";\n';
const HOST = `${D}declare function h(x: f32): f32;\ndeclare const g: extern<f32>;\n`;

const EXAMPLE = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
`;

const NAMES = 'hostProject and u_gain';

const bodyOf = (text: string, head: string): string =>
  text
    .slice(text.indexOf(head) + head.length, text.indexOf('\n}', text.indexOf(head)))
    .trim()
    .replace(/\n\s+/g, '\n');

describe('the example of the proposal (D1, D2)', () => {
  const compiled = bothTake(EXAMPLE).result;

  it('holds the read and the call, and no declaration, in the pinned bodies', () => {
    expect(bodyOf(compiled.glsl!.vertex, 'void main() {')).toBe(
      'vec2 p = a_p;\nvec4 _seq0 = hostProject((p * u_gain), 0.0);\ngl_Position = _seq0;',
    );
    expect(compiled.wgsl).toContain('hostProject((p * u_gain), 0.0)');
    for (const text of [compiled.wgsl!, compiled.glsl!.vertex])
      expect(text.match(/u_gain/g)).toHaveLength(1);
  });

  it('keeps the names under mangle and obfuscate', () => {
    const mangled = mangleModule(compiled.module).module;
    const glsl = (m: typeof compiled.module, plugins?: ReturnType<typeof obfuscate>): string =>
      emitGlslFragment(m, 'vertex', { entryPoints: true, ...(plugins ? { plugins } : {}) }).source;
    for (const text of [
      emitModule(mangled),
      glsl(mangled),
      emitModule(compiled.module, { plugins: obfuscate() }),
      glsl(compiled.module, obfuscate()),
    ]) {
      expect(text).toMatch(/\*\s*u_gain/);
      expect(text).toContain('hostProject(');
    }
  });

  it('lists both in reflect() and in requires', () => {
    expect(reflect(compiled.module).requires[1]).toEqual({
      kind: 'global',
      name: 'u_gain',
      wgsl: 'u_gain',
      glsl: 'u_gain',
      type: 'f32',
    });
    expect(emitGlslFragment(compiled.module).requires).toEqual(['hostProject', 'u_gain']);
  });

  it('spells a name a target reserves with "_"', () => {
    const { result } = bothTake(
      `${D}declare const ref: extern<f32>;\ndeclare const sin: extern<f32>;\n` +
        `@fragment\nexport function fs(ref_: location<0, f32>): location<0, vec4> { return vec4(ref + sin + ref_); }\n`,
      { allowedWarnings: [] },
    );
    expect(result.wgsl).toContain('((ref_ + sin_) + ref_1)');
    expect(result.glsl!.fragment).toContain('((ref + sin_) + ref_)');
    expect(reflect(result.module).requires).toEqual([
      { kind: 'global', name: 'ref', wgsl: 'ref_', glsl: 'ref', type: 'f32' },
      { kind: 'global', name: 'sin', wgsl: 'sin_', glsl: 'sin_', type: 'f32' },
    ]);
  });

  it('gives way to the host name from a local', () => {
    const { result } = bothTake(
      `${D}declare const g: extern<f32>;\n@fragment\nexport function fs(): location<0, vec4> { const a = g; { const g = 2.; return vec4(a + g); } }\n`,
    );
    expect(result.wgsl!.match(/\bg\b/g)).toHaveLength(1);
  });

  it('gives no GLSL for a name only WGSL spells', () => {
    const both = bothHalves(
      `${D}declare const a__b: extern<f32>;\n@fragment\nexport function fs(): location<0, vec4> { return vec4(a__b); }\n`,
    );
    expect(both.compiler).toEqual([]);
    expect(both.result.wgsl).toContain('a__b');
    expect(both.result.glsl).toBeUndefined();
    expect(both.result.diagnostics.map((d) => d.code)).toEqual(['TS8015']);
  });

  it('gives no glsl.library for a helper that reads one, and says why', () => {
    const { result } = bothHalves(
      `${D}declare const g: extern<f32>;\nexport function f(): f32 { return g; }\n`,
    );
    expect(result.glsl?.library).toBeUndefined();
    expect(result.diagnostics.map((d) => d.message)).toEqual([
      'Backend emit failed: the module needs host symbols (g) that glsl.library does not list, ' +
        'so it is not given; read requires of emitGlslFragment instead',
    ]);
    const unread = bothHalves(
      `${D}declare const g: extern<f32>;\nexport function f(): f32 { return 1.; }\n`,
    );
    expect(unread.result.glsl?.library).toContain('float f()');
  });
});

const helper = (body: string): string =>
  `${HOST}export function f(): f32 {\n${body}\n}\n@fragment\nexport function fs(): location<0, vec4> { return vec4(f()); }\n`;

describe('a read of a host global beside a host call (D5)', () => {
  const emitted = (body: string): string =>
    bodyOf(bothTake(helper(body)).result.wgsl!, 'fn f() -> f32 {');

  it('keeps its order inside one expression', () => {
    expect(emitted('  return g + h(1.) + g;')).toBe(
      'let _seq0 = g;\nlet _seq1 = h(1.0);\nreturn ((_seq0 + _seq1) + g);',
    );
  });

  it('is not merged across a call', () => {
    expect(emitted('  const a = g;\n  h(1.);\n  const b = g;\n  return a + b;')).toBe(
      'let a = g;\n_ = h(1.0);\nlet b = g;\nreturn (a + b);',
    );
    expect(emitted('  return g * g + h(1.) + g * g;')).toContain('(g * g)');
    expect(emitted('  return g * g + h(1.) + g * g;').match(/g \* g/g)).toHaveLength(2);
  });

  it('is one value where no call stands between', () => {
    const wgsl = bothTake(helper('  return g * g + g * g;')).result.wgsl!;
    expect(wgsl.match(/g \* g/g)).toHaveLength(1);
  });

  it('keeps the order of a select', () => {
    expect(emitted('  return select(g, h(1.), g > 0.);')).toBe(
      'let _seq0 = g;\nlet _seq1 = h(1.0);\nreturn select(_seq0, _seq1, (g > 0.0));',
    );
  });

  it('has a uniformity that no one knows, so a derivative under it stays', () => {
    const { result } = bothTake(
      `${D}declare const g: extern<f32>;\n@fragment\nexport function fs(x: location<0, f32>): location<0, vec4> { if (g > 0.) { return vec4(dpdx(x)); } return vec4(0.); }\n`,
    );
    expect(result.wgsl).toContain('if ((g > 0.0)) {\n    return vec4<f32>(dpdx(x));');
  });
});

describe('the type of a host global where a number is inferred (OD-7)', () => {
  const source = (body: string): string =>
    `${D}declare const n: extern<u32>;\nexport function f(): u32 { ${body} }\n`;
  const options = { allowedWarnings: ['Backend emit failed: the module needs host symbols'] };

  it('decides the type of a literal beside it', () => {
    const both = bothTake(source('const i = n + 1; return i * 2;'), options);
    expect(both.result.wgsl).toContain('(n + 1u)');
    expect(both.hover('i = n')).toContain('const i: u32');
  });

  it('refuses a mix with another type', () => {
    bothRefuse(
      source('const i: i32 = n; return u32(i);'),
      'TS8003',
      'Type mismatch: cannot let/const i i32 and u32 — WGSL has no implicit integer conversion. ' +
        'Cast one side: i32(…) or u32(…), e.g. a + i32(b).',
    );
  });
});

describe('the guards of a host global', () => {
  const source = `${D}declare const g: extern<f32>;\n@fragment\nexport function fs(): location<0, vec4> { return vec4(g); }\n`;
  const refused =
    "The module needs g, which the host's shader text supplies. A build for typeshade/runtime " +
    'with a host global is not supported yet: join the text of emitGlslFragment() or compile() ' +
    'with yours in the build.';

  it('refuses a build for the runtime and eval', () => {
    const { result } = bothTake(source);
    expect(() => packModule(result.module)).toThrow(`packModule(): ${refused}`);
    expect(() => result.eval('fs')).toThrow(
      'Cannot evaluate "fs": it uses "g", which the host supplies. Pass a value: ' +
        'compile(source, { externs: { g: … } }).',
    );
    const face = hostFace(source, { fileName: 'a.shade.ts' });
    expect(face.diagnostics.map((d) => d.message)).toEqual([refused]);
  });

  it('names both kinds', () => {
    const { result } = bothTake(EXAMPLE);
    expect(() => packModule(result.module)).toThrow(
      `The module needs ${NAMES}, which the host's shader text supplies. A build for ` +
        'typeshade/runtime with a host symbol is not supported yet',
    );
    expect(() => result.eval('vs', [[0, 0]])).toThrow(
      'Cannot evaluate "vs": it uses "hostProject" and "u_gain", which the host supplies. Pass ' +
        'them: compile(source, { externs: { hostProject: (p, height) => …, u_gain: … } }).',
    );
  });

  it('takes a declaration that no function reads', () => {
    const { result } = bothTake(
      `${D}declare const g: extern<f32>;\n@fragment\nexport function fs(): location<0, vec4> { return vec4(1.); }\n`,
    );
    expect(() => packModule(result.module)).not.toThrow();
    expect(reflect(result.module).requires).toEqual([]);
  });

  it('is never in the host view, and so is a helper that reads it', () => {
    const face = hostFace(
      `${D}export declare const g: extern<f32>;\nexport function f(): f32 { return g; }\n`,
      { fileName: 'a.shade.ts' },
    );
    expect(face.exports).toEqual([
      {
        kind: 'never',
        name: 'g',
        reason:
          "the host's shader text supplies it, so a host file has no value to read (Rule 8.20)",
      },
      {
        kind: 'never',
        name: 'f',
        reason:
          "it reaches g, which the host's shader text supplies, and a host call of it is not " +
          'supported yet (Rule 8.20)',
      },
    ]);
  });
});

describe('the editor on a host global (D10)', () => {
  const service = createTypeshadeLanguageService();
  const source = `${D}/** The gain of the host. */\ndeclare const g: extern<f32>;\nexport function f(): f32 { return g; }\n`;
  service.openDocument('a.shade.ts', source);
  const use = { line: 3, character: source.split('\n')[3]!.lastIndexOf('g;') };

  it('shows the type, the doc comment and who supplies it', () => {
    const shown = service.getHover('a.shade.ts', use)!.contents;
    expect(shown).toContain('const g: f32');
    expect(shown).toContain('supplied by the host');
    expect(shown).toContain('The gain of the host.');
  });

  it('goes to the declaration and completes the name', () => {
    expect(
      service.getDefinition('a.shade.ts', use).map((d) => [d.uri, d.range.start.line]),
    ).toEqual([['a.shade.ts', 2]]);
    expect(service.getCompletions('a.shade.ts', use).map((c) => c.label)).toContain('g');
  });

  it('completes extern as a type, with its documentation', () => {
    const typed = `${D}declare const k: ext\n`;
    service.openDocument('b.shade.ts', typed);
    const item = service
      .getCompletions('b.shade.ts', { line: 1, character: 20 })
      .find((c) => c.label === 'extern');
    expect(item?.documentation).toContain("A global that the host's own shader text declares");
  });
});
