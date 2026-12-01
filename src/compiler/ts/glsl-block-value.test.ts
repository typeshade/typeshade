import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import { emitGlslFragment } from '../../core/backends/glsl.js';
import { lowerUniformBlockValues } from '../../core/backends/glsl-block-values.js';
import { reflect } from '../../core/reflect.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { checkDocuments } from '../../language-service/check.js';
import { uninlined } from '../../core/testing/keep-helpers.js';

const VS = `interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}

@vertex export function vs(idx: builtin<"vertex_index">): VsOut {
  const x = f32(idx & 1) * 4. - 1.;
  const y = f32(idx >> 1) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) };
}`;

const program = (decls: string, body: string): string => `"use typeshade";

${decls}

${VS}

@fragment export function fs(v: VsOut): vec4 {
${body}
}
`;

const COPY = '  const z: U = { a: 0., b: vec2(0.) };\n  const c: U = v.uv.x > 9. ? u : z;';

const U = `class U {
  a: f32;
  b: vec2;
}

declare const u: uniform<U>;`;

const BLOCK = `layout(std140) uniform U {
  float a;
  vec2 b;
} u;`;

const TWIN = `struct U_value {
  float a;
  vec2 b;
};`;

const namesU = (glsl: string): string[] => glsl.split('\n').filter((l) => /\bU\b/.test(l));

const CASES: readonly (readonly [label: string, source: string, lines: readonly string[]])[] = [
  [
    'a helper that takes the struct',
    program(
      `${U}

function f(x: U): f32 {
  return x.a + x.b.y;
}`,
      `${COPY}\n  return vec4(f(c), v.uv.x, 0., 1.);`,
    ),
    ['float f(U_value x) {', '  U_value c = _sel0;', '  _ret = vec4(f(c), uv.x, 0.0, 1.0);'],
  ],
  [
    'a local that takes the uniform where a condition says',
    program(U, `${COPY}\n  return vec4(c.a, c.b.y, v.uv.x, 1.);`),
    ['  U_value c = _sel0;', '    _sel0 = U_value(u.a, u.b);'],
  ],
  [
    'a method called on the uniform',
    program(
      `class U {
  a: f32;
  b: vec2;
  sum(): f32 {
    return this.a + this.b.y;
  }
}

declare const u: uniform<U>;`,
      `${COPY}\n  return vec4(c.sum(), v.uv.x, 0., 1.);`,
    ),
    [
      'float U_sum(U_value self_) {',
      '  U_value c = _sel0;',
      '  _ret = vec4(U_sum(c), uv.x, 0.0, 1.0);',
    ],
  ],
  [
    'a field of another block',
    program(
      `${U}

class W {
  inner: U;
  k: f32;
}

declare const w: uniform<W>;`,
      '  return vec4(w.inner.a + u.a, w.k, v.uv.x, 1.);',
    ),
    ['layout(std140) uniform W {', '  U_value inner;'],
  ],
];

describe('a uniform block struct used as a value, on GLSL ES 3.00', () => {
  for (const [label, src, lines] of CASES) {
    describe(label, () => {
      it('uninlined(() => compile()): no diagnostic, and the value takes the twin beside the unchanged block', () => {
        const r = uninlined(() => compile(src));
        expect(r.diagnostics).toEqual([]);
        expect(r.wgsl).toContain('var<uniform> u: U;');
        const glsl = r.glsl!.fragment;
        expect(glsl).toContain(TWIN);
        expect(glsl).toContain(BLOCK);
        for (const line of lines) expect(glsl.split('\n')).toContain(line);
        expect(namesU(glsl)).toEqual(['layout(std140) uniform U {']);
      });

      it("the language service: no diagnostic, and its GLSL pane is compile()'s text", () => {
        const service = createTypeshadeLanguageService();
        service.openDocument('a.ts', src);
        expect(service.getDiagnostics('a.ts')).toEqual([]);
        const pane = service.getCompiledOutput('a.ts', 'glsl-fragment')!;
        expect(pane.diagnostics).toEqual([]);
        expect(pane.text).toContain(TWIN);
        expect(pane.text).toBe(compile(src).glsl!.fragment);
      });

      it('tshc check reports nothing', () => {
        const report = checkDocuments([{ path: 'a.shade.ts', uri: 'a.shade.ts', text: src }]);
        expect(report.diagnostics).toEqual([]);
      });
    });
  }
});

describe('a method that writes its object, called on a name of the block', () => {
  const src = program(
    `class U {
  a: f32;
  b: vec2;
  bump(): void {
    this.a = this.a + 1.;
  }
}

declare const u: uniform<U>;`,
    '  let c: U = u;\n  c.bump();\n  return vec4(c.a, c.b.y, v.uv.x, 1.);',
  );

  it('is refused by compile() and by the language service', () => {
    const said = compile(src)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => d.message);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/"U\.bump" changes its object, and "c" is a read-only resource/);
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', src);
    expect(
      service
        .getDiagnostics('a.ts')
        .filter((d) => d.severity === 'error')
        .map((d) => d.message),
    ).toEqual(said);
  });
});

describe('what does not move', () => {
  it('the block keeps the name reflect() gives a host for getUniformBlockIndex', () => {
    const r = compile(CASES[0]![1]);
    const entry = reflect(r.module)
      .bindGroups.flatMap((g) => g.entries)
      .find((e) => e.name === 'u');
    expect(entry?.structName).toBe('U');
    expect(r.glsl!.fragment).toContain(BLOCK);
  });

  it('a module that only reads members declares no twin, and is lowered to itself', () => {
    const src = program(U, '  return vec4(u.a, u.b.y, v.uv.x, 1.);');
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.glsl!.fragment).toContain(BLOCK);
    expect(r.glsl!.fragment).not.toContain('U_value');
    expect(lowerUniformBlockValues(r.module)).toBe(r.module);
  });

  it('a local const copy was already folded away, and still is', () => {
    const r = compile(program(U, '  const c = u;\n  return vec4(c.a, c.b.y, v.uv.x, 1.);'));
    expect(r.diagnostics).toEqual([]);
    expect(r.glsl!.fragment).toContain('  _ret = vec4(u.a, u.b.y, uv.x, 1.0);');
    expect(r.glsl!.fragment).not.toContain('U_value');
  });
});

describe('the twin and its name', () => {
  it('is numbered past a name the module already has', () => {
    const r = uninlined(() =>
      compile(
        program(
          `class U {
  a: f32;
  b: vec2;
  value(): f32 {
    return this.a;
  }
}

declare const u: uniform<U>;`,
          `${COPY}\n  return vec4(c.value(), v.uv.x, 0., 1.);`,
        ),
      ),
    );
    expect(r.diagnostics).toEqual([]);
    const glsl = r.glsl!.fragment.split('\n');
    expect(glsl).toContain('struct U_value_1 {');
    expect(glsl).toContain('float U_value(U_value_1 self_) {');
    expect(glsl).toContain('  U_value_1 c = _sel0;');
    expect(glsl).toContain('  _ret = vec4(U_value(c), uv.x, 0.0, 1.0);');
  });

  it('never carries a double underscore, which ANGLE refuses in any name', () => {
    const r = compile(
      program(
        `class Pad_ {
  a: f32;
}

declare const u: uniform<Pad_>;

function f(x: Pad_): f32 {
  return x.a;
}`,
        '  const z: Pad_ = { a: 0. };\n  const c: Pad_ = v.uv.x > 9. ? u : z;\n  return vec4(f(c), v.uv.x, 0., 1.);',
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.glsl!.fragment).toContain('struct Pad_value {');
    expect(r.glsl!.fragment).not.toContain('__');
  });

  it('is declared in the stage that uses it, and only there', () => {
    const src = `"use typeshade";

${U}

function f(x: U): f32 {
  return x.a + x.b.y;
}

${VS.replace('return {', 'const z: U = { a: 0., b: vec2(0.) };\n  const c: U = x > 9. ? u : z;\n  return {').replace('uv: vec2(x, y)', 'uv: vec2(x, y * f(c))')}

@fragment export function fs(v: VsOut): vec4 {
  return vec4(v.uv, u.a, 1.);
}
`;
    const r = uninlined(() => compile(src));
    expect(r.diagnostics).toEqual([]);
    expect(r.glsl!.vertex).toContain(TWIN);
    expect(r.glsl!.vertex).toContain('  U_value c = _sel0;');
    expect(r.glsl!.vertex).toContain('  uv = vec2(x, (y * f(c)));');
    expect(r.glsl!.fragment).not.toContain('U_value');
  });

  it("is a plain struct in a declarations-only fragment's manifest, and the block is not", () => {
    const f = emitGlslFragment(compile(CASES[0]![1]).module, 'fragment');
    expect(f.source).toContain(TWIN);
    expect(f.declares.structs).toContain('U_value');
    expect(f.declares.structs).not.toContain('U');
    expect(f.declares.bindings).toContain('u');
  });
});

describe('a call on the block itself reads it by name (Rule 8.28, change 0103)', () => {
  it('a helper and a method called on the block take no twin and rebuild nothing', () => {
    const r = uninlined(() =>
      compile(
        program(
          `class U {
  a: f32;
  b: vec2;
  sum(): f32 {
    return this.a + this.b.y;
  }
}

declare const u: uniform<U>;

function f(x: U): f32 {
  return x.a + x.b.y;
}`,
          '  return vec4(f(u), u.sum(), v.uv.x, 1.);',
        ),
      ),
    );
    expect(r.diagnostics).toEqual([]);
    const glsl = r.glsl!.fragment.split('\n');
    expect(glsl).toContain('float f_u() {');
    expect(glsl).toContain('float U_sum_u() {');
    expect(glsl).toContain('  return (u.a + u.b.y);');
    expect(glsl).toContain('  _ret = vec4(f_u(), U_sum_u(), uv.x, 1.0);');
    expect(r.glsl!.fragment).toContain(BLOCK);
    expect(r.glsl!.fragment).not.toContain('U_value');
    expect(r.wgsl).toContain('fn f(x: ptr<uniform, U>) -> f32 {');
    expect(r.wgsl).toContain('fn U_sum(self_: ptr<uniform, U>) -> f32 {');
  });
});
