// Verifies: Rule 6.7, Rule 7.1

import { describe, it, expect } from 'vitest';
import {
  createTypeshadeLanguageService,
  createTypeshadeLanguageServiceWith,
  analyzeSourceFile,
} from './service.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { exampleSource } from '../../examples/_example-file.js';

const HELLO = exampleSource('hello');

describe('getCompiledOutput', () => {
  it('reports imported-file errors with their own locations and never emits a partial module', () => {
    const service = createTypeshadeLanguageService();
    const library = '"use typeshade";\nexport function noise(p: vec2): f32 { return p.missing; }';
    const entry =
      '"use typeshade";\n' +
      'import { noise } from "./lib/noise.shade.ts";\n' +
      '@fragment export function main(): vec4 { return vec4(noise(vec2(0.))); }';
    service.openDocument('/leaf.shade.ts', entry);
    service.openDocument('/lib/noise.shade.ts', library);
    expect(service.getDiagnostics('/leaf.shade.ts')).toEqual([]);
    for (const target of ['wgsl', 'glsl-vertex', 'glsl-fragment'] as const) {
      const output = service.getCompiledOutput('/leaf.shade.ts', target)!;
      expect(output.text).toBe('');
      const error = output.diagnostics.find((d) => d.code === 'TS8022')!;
      expect(error.uri).toBe('/lib/noise.shade.ts');
      expect(error.range.start.line).toBe(1);
      expect(library.slice(error.span.start, error.span.start + error.span.length)).toBe(
        'p.missing',
      );
    }
    service.updateDocument('/lib/noise.shade.ts', library.replace('p.missing', 'p.x'));
    const clean = service.getCompiledOutput('/leaf.shade.ts', 'wgsl')!;
    expect(clean.diagnostics).toEqual([]);
    expect(clean.text).toContain('@fragment');
  });

  it('returns the same WGSL as compileTsSource for a clean program', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('hello.ts', HELLO);
    const output = service.getCompiledOutput('hello.ts', 'wgsl');
    const direct = compileTsSource(HELLO, { fileName: 'hello.ts' });
    expect(output).toBeDefined();
    expect(output!.diagnostics).toEqual([]);
    expect(output!.text).toBe(direct.wgsl);
    expect(output!.text.length).toBeGreaterThan(0);
  });

  it('returns undefined for a document that was never opened', () => {
    const service = createTypeshadeLanguageService();
    expect(service.getCompiledOutput('nope.ts', 'wgsl')).toBeUndefined();
  });

  it('leaves a compute-only GLSL pane empty without a backend diagnostic', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      '@compute([64, 1, 1]) export function cs(id: builtin<"global_invocation_id">): void {\n' +
      '  const x = id.x\n' +
      '}\n';
    service.openDocument('compute.ts', text);
    expect(service.getDiagnostics('compute.ts')).toEqual([]);
    expect(service.getCompiledOutput('compute.ts', 'wgsl')?.text).toContain('@compute');

    for (const target of ['glsl-vertex', 'glsl-fragment'] as const) {
      const output = service.getCompiledOutput('compute.ts', target);
      expect(output).toBeDefined();
      expect(output!.text).toBe('');
      expect(output!.diagnostics).toEqual([]);
    }
    expect(service.getDiagnostics('compute.ts')).toEqual([]);
  });

  it('produces GLSL fragment output distinct from the WGSL text', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('hello.ts', HELLO);
    const glsl = service.getCompiledOutput('hello.ts', 'glsl-fragment');
    expect(glsl).toBeDefined();
    expect(glsl!.diagnostics).toEqual([]);
    expect(glsl!.text).toContain('void main');
  });

  it('emits nothing for an error the front end places in a file the program does not hold', () => {
    const service = createTypeshadeLanguageServiceWith({}, (sourceFile, imports) => {
      const analysis = analyzeSourceFile(sourceFile, imports);
      const elsewhere = {
        message: 'A mistake in a file the program does not hold.',
        fileName: '/not-in-the-program.ts',
        line: 1,
        character: 1,
        endLine: 1,
        endCharacter: 2,
        category: 'error' as const,
        code: 'TS8099',
        start: 0,
        length: 1,
      };
      return {
        ...analysis,
        result: { ...analysis.result, diagnostics: [...analysis.result.diagnostics, elsewhere] },
      };
    });
    service.openDocument('hello.ts', HELLO);
    expect(service.getDiagnostics('hello.ts')).toEqual([]);
    for (const target of ['wgsl', 'glsl-vertex', 'glsl-fragment'] as const) {
      expect(service.getCompiledOutput('hello.ts', target)!.text, target).toBe('');
    }
  });

  it('reports a warning in an imported file, in that file, and emits all the same', () => {
    const lib = '"use typeshade";\nexport function pick(k: i32): f32 {\n  return f32(k);\n}\n';
    const main =
      '"use typeshade";\n' +
      'import { pick } from "./lib.js";\n' +
      '@fragment export function fs(p: builtin<"position">): vec4 {\n' +
      '  return vec4(pick(i32(p.x)));\n' +
      '}\n';
    const start = lib.indexOf('pick');
    const service = createTypeshadeLanguageServiceWith(
      { readDocument: (uri) => (uri === '/lib.ts' ? lib : undefined) },
      (sourceFile, imports) => {
        const analysis = analyzeSourceFile(sourceFile, imports);
        const warning = {
          message: 'A warning in the imported file.',
          fileName: '/lib.ts',
          line: 2,
          character: 17,
          endLine: 2,
          endCharacter: 21,
          category: 'warning' as const,
          code: 'TS8070',
          start,
          length: 4,
        };
        return {
          ...analysis,
          result: { ...analysis.result, diagnostics: [...analysis.result.diagnostics, warning] },
        };
      },
    );
    service.openDocument('/main.ts', main);
    expect(service.getDiagnostics('/main.ts')).toEqual([]);
    const out = service.getCompiledOutput('/main.ts', 'wgsl')!;
    expect(out.text).toMatch(/fn fs[\s\S]*f32\(i32\(/);
    expect(out.diagnostics).toEqual([
      {
        uri: '/lib.ts',
        span: { start, length: 4 },
        range: { start: { line: 1, character: 16 }, end: { line: 1, character: 20 } },
        severity: 'warning',
        message: 'A warning in the imported file.',
        code: 'TS8070',
        source: 'typeshade',
      },
    ]);
  });
});

describe('getDiagnostics: Stage 3 TypeShade checks (design doc §10 step 5)', () => {
  it('reports an unknown builtin with source typeshade, the right code, and a range over the literal', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      '@vertex\n' +
      'export function vs(@builtin("vertex_idx") i: u32): vec4 {\n' +
      '  return vec4(0., 0., 0., 1.)\n' +
      '}\n';
    service.openDocument('builtin-name.ts', text);
    const d = service
      .getDiagnostics('builtin-name.ts')
      .find((d) => d.source === 'typeshade' && d.code === 'TS8024');
    expect(d, 'expected a TS8024 (BUILTIN_NAME) diagnostic').toBeDefined();
    expect(d!.severity).toBe('error');
    expect(d!.message).toContain('Did you mean "vertex_index"?');
    expect(d!.range.start.line).toBe(2);
    expect(text.slice(d!.span.start, d!.span.start + d!.span.length)).toBe('"vertex_idx"');
  });

  it('reports a wrong-stage builtin with source typeshade and the right code', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      '@vertex export function vs(f: builtin<"front_facing">): vec4 {\n' +
      '  return vec4(0., 0., 0., 1.)\n' +
      '}\n';
    service.openDocument('builtin-stage.ts', text);
    const d = service
      .getDiagnostics('builtin-stage.ts')
      .find((d) => d.source === 'typeshade' && d.code === 'TS8025');
    expect(d, 'expected a TS8025 (BUILTIN_STAGE) diagnostic').toBeDefined();
    expect(d!.severity).toBe('error');
    expect(d!.range.start.line).toBe(1);
  });

  it('warns about a @compute workgroup shape over the default limits with source typeshade and the right code', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' + '@compute([64, 8, 1])\n' + 'export function cs(): void {\n' + '}\n';
    service.openDocument('workgroup.ts', text);
    const d = service
      .getDiagnostics('workgroup.ts')
      .find((d) => d.source === 'typeshade' && d.code === 'TS8026');
    expect(d, 'expected a TS8026 (WORKGROUP_SHAPE) diagnostic').toBeDefined();
    expect(d!.severity).toBe('warning');
    expect(d!.range.start.line).toBe(1);
  });

  it('reports nothing for an entry function with no return annotation that returns a value, and hovers its inferred type', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      '@fragment export function fs() {\n' +
      '  return vec4(1., 0., 0., 1.)\n' +
      '}\n';
    service.openDocument('no-return-type.ts', text);
    expect(service.getDiagnostics('no-return-type.ts')).toEqual([]);
    expect(service.getHover('no-return-type.ts', { line: 1, character: 27 })?.contents).toContain(
      'fs(): vec4',
    );
  });

  it('reports a non-square f64 matrix as unsupported with source typeshade and the right code', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'export function f(m: mat2x3<f64>): vec2 {\n' +
      '  return vec2(0., 0.)\n' +
      '}\n';
    service.openDocument('mat2.ts', text);
    const d = service
      .getDiagnostics('mat2.ts')
      .find((d) => d.source === 'typeshade' && d.code === 'TS8027');
    expect(d, 'expected a TS8027 (MAT_UNSUPPORTED) diagnostic').toBeDefined();
    expect(d!.severity).toBe('error');
  });

  it('reports nothing for mat2, which is now an ordinary type', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(
      'mat2ok.ts',
      '"use typeshade";\nexport function f(m: mat2<f32>): vec2 {\n  return m * vec2(1., 0.)\n}\n',
    );
    expect(service.getDiagnostics('mat2ok.ts')).toEqual([]);
  });
});

describe('positionAt / offsetAt', () => {
  it('round-trips on an open document', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('rt.ts', HELLO);
    const offset = 40;
    const position = service.positionAt('rt.ts', offset);
    expect(service.offsetAt('rt.ts', position)).toBe(offset);
  });

  it('handles a CRLF document at the same zero-based position as LF', () => {
    const service = createTypeshadeLanguageService();
    const crlf = '"use typeshade";\r\nexport function f(): f32 {\r\n  return 1\r\n}\r\n';
    service.openDocument('crlf.ts', crlf);
    const position = service.positionAt('crlf.ts', crlf.indexOf('f32'));
    expect(position.line).toBe(1);
    const back = service.offsetAt('crlf.ts', position);
    expect(crlf.slice(back, back + 3)).toBe('f32');
  });

  it('produces clean diagnostics on a CRLF document', () => {
    const service = createTypeshadeLanguageService();
    const crlf = HELLO.replace(/\n/g, '\r\n');
    service.openDocument('crlf-hello.ts', crlf);
    expect(service.getDiagnostics('crlf-hello.ts')).toEqual([]);
  });
});

describe('getDiagnostics: cache invalidation across imports (design doc §8)', () => {
  const B_OK = '"use typeshade";\nexport function k(): f32 {\n  return 1.\n}\n';
  const B_BROKEN = '"use typeshade";\nexport function k(): bool {\n  return true\n}\n';
  const A =
    '"use typeshade";\nimport { k } from "./b.js"\nexport function f(): f32 {\n  return k()\n}\n';
  const tsErrors = (service: ReturnType<typeof createTypeshadeLanguageService>) =>
    service
      .getDiagnostics('/a.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => d.code);
  const errors = (service: ReturnType<typeof createTypeshadeLanguageService>) =>
    service.getDiagnostics('/a.ts').map((d) => `${d.source} ${d.code}`);

  it('refreshes A when the document it imports changes, without A being touched', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/b.ts', B_OK, 1);
    service.openDocument('/a.ts', A, 1);
    expect(errors(service)).toEqual([]);
    service.updateDocument('/b.ts', B_BROKEN, 2);
    expect(errors(service)).toEqual(['typeshade TS8003']);
    service.updateDocument('/b.ts', B_OK, 3);
    expect(errors(service)).toEqual([]);
  });

  it('reflects a closed import as a missing module, then its reopening as resolved again', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/b.ts', B_OK, 1);
    service.openDocument('/a.ts', A, 1);
    expect(tsErrors(service)).toEqual([]);
    service.closeDocument('/b.ts');
    expect(errors(service)).toEqual(['typeshade TS8072']);
    service.openDocument('/b.ts', B_OK, 1);
    expect(errors(service)).toEqual([]);
  });

  it('follows a module referenced only through an import("...") type', () => {
    const service = createTypeshadeLanguageService();
    const C_OK = '"use typeshade";\nexport function c(): f32 {\n  return 1.\n}\n';
    const C_BROKEN = '"use typeshade";\nexport function c(): bool {\n  return true\n}\n';
    const A3 =
      '"use typeshade";\n' +
      'type M = typeof import("./c.js")\n' +
      'export function f(): f32 {\n  const m: M = null as any\n  return m.c()\n}\n';
    service.openDocument('/c.ts', C_OK, 1);
    service.openDocument('/a.ts', A3, 1);
    expect(tsErrors(service)).toEqual([]);
    service.updateDocument('/c.ts', C_BROKEN, 2);
    expect(tsErrors(service)).toContain(2322);
    service.updateDocument('/c.ts', C_OK, 3);
    expect(tsErrors(service)).toEqual([]);
  });

  it('follows the import chain transitively: a change two hops away refreshes the root', () => {
    const service = createTypeshadeLanguageService();
    const C_OK = '"use typeshade";\nexport function c(): f32 {\n  return 1.\n}\n';
    const C_BROKEN = '"use typeshade";\nexport function c(): bool {\n  return true\n}\n';
    const B = '"use typeshade";\nimport { c } from "./c.js"\nexport const K = c()\n';
    const A2 =
      '"use typeshade";\nimport { K } from "./b.js"\nexport function f(): f32 {\n  return K\n}\n';
    service.openDocument('/c.ts', C_OK, 1);
    service.openDocument('/b.ts', B, 1);
    service.openDocument('/a.ts', A2, 1);
    expect(tsErrors(service)).toEqual([]);
    service.updateDocument('/c.ts', C_BROKEN, 2);
    expect(tsErrors(service)).toContain(2322);
    service.updateDocument('/c.ts', C_OK, 3);
    expect(tsErrors(service)).toEqual([]);
  });
});
