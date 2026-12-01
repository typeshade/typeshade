// Verifies: Rule 8.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compileTsSource } from './source-file.js';
import { compileTsSources } from './module.js';
import { withEditor } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const editorCycles = (files: readonly { fileName: string; source: string }[]): string[] => {
  const service = createTypeshadeLanguageService();
  for (const f of files) service.openDocument(`/p/${f.fileName}`, f.source);
  return files.flatMap((f) =>
    service
      .getDiagnostics(`/p/${f.fileName}`)
      .filter((d) => String(d.code) === 'TS8031')
      .map((d) => `${f.fileName} ${d.message}`),
  );
};

const fs = (body: string): string =>
  `"use typeshade"\n${body}\n@fragment\nexport function main_fs(): vec4 { return vec4(0., 0., 0., 1.) }\n`;

const errorsOf = (src: string): { code?: string; message: string; line: number }[] =>
  withEditor(compileTsSource)(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => ({ code: d.code, message: d.message, line: d.line }));

describe('#48 — a call cycle is rejected at the call site that closes it', () => {
  it('direct self-recursion', () => {
    const src = fs(`export function fact(n: i32): i32 {
  if (n <= 1) { return i32(1) }
  return n * fact(n - 1)
}`);
    const errors = errorsOf(src);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('TS8031');
    expect(errors[0]?.message).toContain('"fact" -> "fact"');
    expect(compileTsSource(src).wgsl).toBeUndefined();
  });

  it('mutual recursion, which the noRecursion lint rule does not see', () => {
    const errors = errorsOf(
      fs(`export function a(n: i32): i32 {
  if (n <= 0) { return i32(0) }
  return b(n - 1)
}
export function b(n: i32): i32 {
  if (n <= 0) { return i32(1) }
  return a(n - 1)
}`),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('"a" -> "b" -> "a"');
  });

  it('a three-hop cycle names every hop', () => {
    const errors = errorsOf(
      fs(`export function a(n: i32): i32 { if (n <= 0) { return i32(0) } return b(n - 1) }
export function b(n: i32): i32 { if (n <= 0) { return i32(0) } return c(n - 1) }
export function c(n: i32): i32 { if (n <= 0) { return i32(0) } return a(n - 1) }`),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('"a" -> "b" -> "c" -> "a"');
  });

  it('reports the CALL, not the directive — the whole reason this is not a core rule', () => {
    const errors = errorsOf(
      `"use typeshade";
export function fact(n: i32): i32 {
  if (n <= 1) { return i32(1); }
  return n * fact(n - 1);
}
@fragment export function main_fs(): vec4 { return vec4(0., 0., 0., 1.); }
`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('TS8031');
    expect(errors[0]?.line).toBe(4);
  });

  it('one diagnostic per cycle, however many functions reach it', () => {
    const errors = errorsOf(
      fs(`export function a(n: i32): i32 { if (n <= 0) { return i32(0) } return b(n - 1) }
export function b(n: i32): i32 { if (n <= 0) { return i32(0) } return a(n - 1) }
export function p(n: i32): i32 { return a(n) }
export function q(n: i32): i32 { return b(n) }
export function r(n: i32): i32 { return p(n) + q(n) }`),
    );
    expect(errors).toHaveLength(1);
  });
});

describe('#48 — a call in statically dead code is still a cycle, deliberately', () => {
  const rejects = (body: string): void => {
    const errors = errorsOf(fs(body));
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('TS8031');
  };

  it('a call under a literal-false branch', () => {
    rejects(`export function f(n: i32): i32 { if (false) { return f(n - 1) } return n }`);
  });

  it('a call under a condition that folds to false', () => {
    rejects(`export function f(n: i32): i32 { if (1 > 2) { return f(n - 1) } return n }`);
  });

  it('a call bound to a name nobody reads', () => {
    rejects(`export function f(n: i32): i32 { const unused = f(n - 1)\n return n }`);
  });

  it('the contrast case, which the optimizer does NOT fold, is rejected for the ordinary reason', () => {
    rejects(`const DEBUG: bool = false
export function f(n: i32): i32 { if (DEBUG) { return f(n - 1) } return n }`);
  });
});

describe('#48 — what is NOT a cycle still compiles', () => {
  it('a shared helper called twice from one function', () => {
    const src = fs(
      `export function twice(n: i32): i32 { return n * i32(2) }
export function quad(n: i32): i32 { return twice(twice(n)) }`,
    );
    expect(errorsOf(src)).toEqual([]);
    expect(compileTsSource(src).wgsl).toContain('fn quad');
  });

  it('a diamond — two callers of one callee — is not a cycle', () => {
    const src = fs(
      `export function leaf(n: i32): i32 { return n + i32(1) }
export function l(n: i32): i32 { return leaf(n) }
export function r(n: i32): i32 { return leaf(n) }
export function top(n: i32): i32 { return l(n) + r(n) }`,
    );
    expect(errorsOf(src)).toEqual([]);
  });

  it('intrinsic and constructor calls are not graph edges', () => {
    const src = fs(
      `export function wave(x: f32): f32 { return sin(x) * length(vec2(x, x)) }
export function twice(x: f32): f32 { return wave(x) + wave(x) }`,
    );
    expect(errorsOf(src)).toEqual([]);
  });

  it('a long acyclic chain is not mistaken for a cycle', () => {
    const chain = Array.from(
      { length: 12 },
      (_, i) =>
        `export function f${String(i)}(n: i32): i32 { return ${i === 11 ? 'n' : `f${String(i + 1)}(n)`} }`,
    ).join('\n');
    expect(errorsOf(fs(chain))).toEqual([]);
  });
});

describe('#48 — the cycle is reported once, not once per caller', () => {
  it('a self-recursive function called from two places is still one diagnostic', () => {
    const errors = errorsOf(
      fs(`export function down(n: i32): i32 { if (n <= 0) { return i32(0) } return down(n - 1) }
export function p(n: i32): i32 { return down(n) }
export function q(n: i32): i32 { return down(n) }`),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('"down" -> "down"');
  });
});

describe('#48 — across files, where a cycle can be spelled through an import', () => {
  const file = (fileName: string, source: string): { fileName: string; source: string } => ({
    fileName,
    source,
  });

  it('catches a cycle whose hop goes through an import ALIAS', () => {
    const files = [
      file(
        'a.ts',
        `"use typeshade";
import { helper as h } from "./b";
export function top(n: i32): i32 { if (n <= 0) { return i32(0); } return h(n - 1); }
`,
      ),
      file(
        'b.ts',
        `"use typeshade";
import { top } from "./a";
export function helper(n: i32): i32 { if (n <= 0) { return i32(1); } return top(n - 1); }
`,
      ),
    ];
    const r = compileTsSources(files);
    const errors = r.diagnostics.filter((d) => d.category === 'error');
    expect(editorCycles(files)).toEqual([`b.ts ${errors[0]?.message}`]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('TS8031');
    expect(errors[0]?.message).toContain('"top" -> "helper" -> "top"');
    expect(errors[0]?.fileName).toBe('b.ts');
    expect(r.wgsl).toBeUndefined();
  });

  it('the path doc-snippets certifies the docs through checks too', () => {
    const self = compileTsSources([
      file(
        'a.ts',
        `"use typeshade";
export function fact(n: i32): i32 { if (n <= 1) { return i32(1); } return n * fact(n - 1); }
@fragment export function fs(): vec4 { return vec4(f32(fact(i32(5))), 0., 0., 1.); }
`,
      ),
    ]);
    const selfErrors = self.diagnostics.filter((d) => d.category === 'error');
    expect(selfErrors).toHaveLength(1);
    expect(selfErrors[0]?.code).toBe('TS8031');
    expect(self.wgsl).toBeUndefined();

    const cross = compileTsSources([
      file(
        'a.ts',
        `"use typeshade";
import { helper as h } from "./b";
export function top(n: i32): i32 { if (n <= 0) { return i32(0); } return h(n - 1); }
`,
      ),
      file(
        'b.ts',
        `"use typeshade";
import { top } from "./a";
export function helper(n: i32): i32 { if (n <= 0) { return i32(1); } return top(n - 1); }
`,
      ),
    ]);
    const crossErrors = cross.diagnostics.filter((d) => d.category === 'error');
    expect(crossErrors).toHaveLength(1);
    expect(crossErrors[0]?.message).toContain('"top" -> "helper" -> "top"');
    expect(cross.wgsl).toBeUndefined();
  });

  it('an acyclic multi-file program still emits through that same path', () => {
    const r = compileTsSources([
      file(
        'a.ts',
        `"use typeshade";
import { helper as h } from "./b";
export function top(n: i32): i32 { return h(n); }
`,
      ),
      file('b.ts', `"use typeshade"\nexport function helper(n: i32): i32 { return n * i32(2) }\n`),
    ]);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('fn top');
  });

  it.todo('a function name declared in two files is refused');

  it('a same-named node in another file contributes its edges rather than vanishing', () => {
    const errors = compileTsSources([
      {
        fileName: 'a.ts',
        source: `"use typeshade"\nexport function helper(n: i32): i32 { return n + i32(1) }\n`,
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";
export function helper(n: i32): i32 { if (n <= 0) { return i32(0); } return helper(n - 1); }
`,
      },
    ]).diagnostics.filter((d) => d.category === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('TS8031');
  });

  it('an acyclic import chain still emits', () => {
    const r = compileTsSources([
      file(
        'a.ts',
        `"use typeshade";
import { helper as h } from "./b";
export function top(n: i32): i32 { return h(n); }
`,
      ),
      file('b.ts', `"use typeshade"\nexport function helper(n: i32): i32 { return n * i32(2) }\n`),
    ]);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('fn top');
  });
});
