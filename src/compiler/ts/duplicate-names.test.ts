import { describe, expect, it } from 'bun:test';
import { compileTsSources } from './module.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

interface Source {
  fileName: string;
  source: string;
}

const loop = (factor: string): string =>
  `{ let a = x; for (let i = 0; i < 3; i++) { a = a * ${factor} - 1.0; } return a; }`;

const entry = (imports: string, call: string): string =>
  `"use typeshade";\n${imports}\n@fragment\nexport function main(): vec4f { return ${call}; }\n`;

const editorErrors = (files: readonly Source[]): string[] => {
  const service = createTypeshadeLanguageService();
  for (const f of files) service.openDocument(`/p/${f.fileName}`, f.source);
  return files.flatMap((f) =>
    service
      .getDiagnostics(`/p/${f.fileName}`)
      .filter((d) => d.severity === 'error')
      .map((d) => `${f.fileName} ${d.code} ${d.message}`),
  );
};

const declaredNames = (wgsl: string): string[] =>
  [...wgsl.matchAll(/^(?:fn|struct) (\w+)/gm)].map((m) => m[1]!);

const bothTakeFiles = (files: readonly Source[]): string => {
  const result = compileTsSources([...files]);
  expect(result.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  expect(editorErrors(files)).toEqual([]);
  const wgsl = result.wgsl!;
  const names = declaredNames(wgsl);
  expect(new Set(names).size).toBe(names.length);
  return wgsl;
};

describe('a name declared in two files is legal; the compiler renames (Rule 3.9, Rule 3.2)', () => {
  it('an entry helper and an imported helper of one name', () => {
    const wgsl = bothTakeFiles([
      {
        fileName: 'a.ts',
        source: entry(
          'import { g } from "./b";\nfunction h(x: f32): f32 ' + loop('1.5'),
          'vec4f(h(g(0.5)), 0, 0, 1)',
        ),
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";\nfunction h(x: f32): f32 ${loop('2.5')}\nexport function g(x: f32): f32 { return h(x); }\n`,
      },
    ]);
    expect(wgsl).toMatch(/fn h\(/);
    expect(wgsl).toMatch(/fn b_h\(/);
  });

  it('two private helpers of one name in two imported files', () => {
    const wgsl = bothTakeFiles([
      {
        fileName: 'a.ts',
        source: entry(
          'import { g } from "./b";\nimport { k } from "./c";',
          'vec4f(g(0.5), k(0.5), 0, 1)',
        ),
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";\nfunction h(x: f32): f32 ${loop('2.5')}\nexport function g(x: f32): f32 { return h(x); }\n`,
      },
      {
        fileName: 'c.ts',
        source: `"use typeshade";\nfunction h(x: f32): f32 ${loop('3.5')}\nexport function k(x: f32): f32 { return h(x); }\n`,
      },
    ]);
    expect(wgsl).toMatch(/fn h\(/);
    expect(wgsl).toMatch(/fn c_h\(/);
  });

  it('one exported name imported from two files under two aliases', () => {
    const wgsl = bothTakeFiles([
      {
        fileName: 'a.ts',
        source: entry(
          'import { h as hb } from "./b";\nimport { h as hc } from "./c";',
          'vec4f(hb(0.5), hc(0.5), 0, 1)',
        ),
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";\nexport function h(x: f32): f32 ${loop('2.5')}\n`,
      },
      {
        fileName: 'c.ts',
        source: `"use typeshade";\nexport function h(x: f32): f32 ${loop('3.5')}\n`,
      },
    ]);
    expect(wgsl).toMatch(/fn h\(/);
    expect(wgsl).toMatch(/fn c_h\(/);
  });

  it('two files of one basename in two directories', () => {
    const wgsl = bothTakeFiles([
      {
        fileName: 'a.ts',
        source: entry(
          'import { g } from "./x/m";\nimport { k } from "./y/m";',
          'vec4f(g(0.5), k(0.5), 0, 1)',
        ),
      },
      {
        fileName: 'x/m.ts',
        source: `"use typeshade";\nfunction h(x: f32): f32 ${loop('2.5')}\nexport function g(x: f32): f32 { return h(x); }\n`,
      },
      {
        fileName: 'y/m.ts',
        source: `"use typeshade";\nfunction h(x: f32): f32 ${loop('3.5')}\nexport function k(x: f32): f32 { return h(x); }\n`,
      },
    ]);
    expect(wgsl).toMatch(/fn h\(/);
    expect(wgsl).toMatch(/fn m_h\(/);
  });

  it('a class of one name in two files, with a method', () => {
    const cls = (factor: string): string =>
      `class P { x: f32 = 0; step(): f32 { for (let i = 0; i < 3; i++) { this.x = this.x * ${factor} - 1.0; } return this.x; } }`;
    const wgsl = bothTakeFiles([
      {
        fileName: 'a.ts',
        source: entry(
          'import { g } from "./b";\nimport { k } from "./c";',
          'vec4f(g(0.5), k(0.5), 0, 1)',
        ),
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";\n${cls('2.0')}\nexport function g(x: f32): f32 { const p = new P(); p.x = x; return p.step(); }\n`,
      },
      {
        fileName: 'c.ts',
        source: `"use typeshade";\n${cls('3.0')}\nexport function k(x: f32): f32 { const p = new P(); p.x = x; return p.step(); }\n`,
      },
    ]);
    expect(wgsl).toMatch(/struct P\b/);
    expect(wgsl).toMatch(/struct c_P\b/);
    expect(wgsl).toMatch(/fn c_P_step\(/);
  });
});
