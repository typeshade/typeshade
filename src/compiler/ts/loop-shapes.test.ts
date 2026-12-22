// Verifies: Rule 7.5, Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { ScriptKind } from 'typescript/ast';
import type { FunctionDeclaration } from 'typescript/ast';
import { parseSourceFile } from './program/source-file.js';
import { compileTsSource, type TsCompilerDiagnostic } from './source-file.js';
import { compile } from './compile.js';
import { createLoweringScope } from './lower/dispatch.js';
import { lowerStatements } from './lower/statement.js';
import { checkDocuments } from '../../language-service/check.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import type { Stmt } from '../../core/ir/nodes.js';

function loop(head: string): string {
  return `"use typeshade";
    export function f(): f32 {
      let a = 0.;
      for (${head}) {
        a += 1.;
      }
      return a;
    }
  `;
}

function diagnose(head: string): string {
  const r = compileTsSource(loop(head));
  expect(r.diagnostics.length).toBeGreaterThan(0);
  return r.diagnostics[0]!.message;
}

function errorsOf(src: string): { code?: string; message: string }[] {
  return compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => ({ code: d.code, message: d.message }));
}

function editorErrorsOf(src: string): { code?: string; message: string }[] {
  return checkDocuments([{ path: 'loop.shade.ts', uri: '/p/loop.shade.ts', text: src }])
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => ({ code: d.code, message: d.message }));
}

function accepts(head: string): void {
  const r = compileTsSource(loop(head));
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
}

function countedOf(src: string): unknown {
  const c = compile(src);
  expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  let found: { counted?: unknown } | undefined;
  const walk = (body: readonly Stmt[]): void => {
    for (const s of body) {
      if (found) return;
      if (s.s === 'for') found = s;
      else if (s.s === 'if') {
        s.arms.forEach((a) => walk(a.body));
        if (s.elseBody) walk(s.elseBody);
      }
    }
  };
  for (const f of c.module.funcs) walk(f.body);
  expect(found, 'no for loop in the module').toBeDefined();
  return found!.counted;
}

function trips(head: string): unknown {
  const c = compile(loop(head));
  expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return c.eval('f', []);
}

describe('a trip count has no ceiling (Rule 7.5, #203)', () => {
  it('accepts a loop of any length, where 256 trips used to be the most', () => {
    expect(trips('let i: i32 = 0; i < 1024; i++')).toBe(1024);
    expect(trips('let i: u32 = u32(0); i < u32(100000); i++')).toBe(100000);
    expect(trips('let i: i32 = 0; i < 4096; i += 4')).toBe(1024);
    expect(trips('let i: i32 = 257; i > 0; i -= 1')).toBe(257);
    expect(trips('let i: i32 = 8; i < 4; i++')).toBe(0);
  });

  it('keeps "does not exit" for a loop that really does not', () => {
    expect(diagnose('let i: i32 = 0; i < 16; i -= 1')).toBe(
      'for (i = 0; i < 16; i -= 1) does not exit.',
    );
    expect(diagnose('let i: i32 = 0; i < 64; i *= 2')).toBe(
      'for (i = 0; i < 64; i *= 2) does not exit.',
    );
  });
});

describe('a multiplicative step is a counted loop', () => {
  it('accepts *= and /=, and emits the update as written', () => {
    const r = compileTsSource(loop('let i: i32 = 1; i < 64; i *= 2'));
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('i *= 2');
    const down = compileTsSource(loop('let i: i32 = 64; i > 1; i /= 2'));
    expect(down.diagnostics).toEqual([]);
    expect(down.wgsl).toContain('i /= 2');
  });

  it('accepts -= too, which was refused for the same reason', () => {
    accepts('let i: i32 = 8; i > 0; i -= 1');
    accepts('let i: i32 = 16; i > 0; i -= 4');
  });

  it('runs the right number of times on the CPU', () => {
    const c = compile(`
      "use typeshade";
      export function doubling(): f32 {
        let a = 0.;
        for (let i: i32 = 1; i < 64; i *= 2) {
          a += 1.;
        }
        return a;
      }
      export function halving(): f32 {
        let a = 0.;
        for (let i: i32 = 64; i > 1; i /= 2) {
          a += 1.;
        }
        return a;
      }
      export function down(): f32 {
        let a = 0.;
        for (let i: i32 = 8; i > 0; i -= 2) {
          a += 1.;
        }
        return a;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('doubling', [])).toBe(6);
    expect(c.eval('halving', [])).toBe(6);
    expect(c.eval('down', [])).toBe(4);
  });

  it('refuses a step that cannot advance, each for its own reason', () => {
    expect(diagnose('let i: i32 = 0; i < 16; i += 0')).toBe(
      'for step "i += 0" never advances "i": a step of 0 leaves it where it is.',
    );
    expect(diagnose('let i: i32 = 1; i < 64; i *= 1')).toBe(
      'for step "i *= 1" never advances "i": multiplying or dividing by 1 leaves it where it is.',
    );
    expect(diagnose('let i: i32 = 1; i < 64; i *= 0')).toBe(
      'for step "i *= 0" never advances "i": multiplying by 0 pins it at 0.',
    );
    expect(diagnose('let i: i32 = 64; i > 1; i /= 0')).toBe(
      'for step "i /= 0" never advances "i": dividing by 0 cannot move it.',
    );
  });

  it('refuses a step the induction type cannot hold, at the source', () => {
    expect(diagnose('let i: i32 = 1; i < 64; i *= 2.5')).toBe(
      'for step "i *= 2.5" does not fit "i", which is i32: 2.5 is not a whole number.',
    );
    expect(diagnose('let i: i32 = 0; i < 16; i += 3000000000')).toBe(
      'for step "i += 3000000000" does not fit "i", which is i32: 3000000000 is outside its range.',
    );
    expect(diagnose('let i: u32 = u32(0); i < u32(16); i += -1')).toBe(
      'for step "i += -1" does not fit "i", which is u32: -1 is outside its range.',
    );
    const mismatch =
      'Type mismatch: cannot += i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';
    expect(diagnose('let i: i32 = 0; i < 16; i += 2.0')).toBe(mismatch);
    expect(diagnose('let i: i32 = 0; i < 16; i += (1.5 + 1.5)')).toBe(mismatch);
  });

  it('takes an update that is none of the counted forms as an open loop', () => {
    for (const update of ['i %= 3', 'i = i * i', 'i = i * 2', 'i <<= 1', 'i++, a++']) {
      const src = loop(`let i: i32 = 1; i < 16; ${update}`);
      expect(errorsOf(src), update).toEqual([]);
      expect(editorErrorsOf(src), update).toEqual([]);
      expect(countedOf(src), update).toBeUndefined();
    }
    expect(errorsOf(loop('let i: i32 = 1; i < 16; -i'))).toEqual([
      { code: 'TS8099', message: 'Unsupported update operator.' },
    ]);
    const r = compileTsSource(`"use typeshade";
      export function f(n: i32): f32 {
        let a = 0.;
        for (let i: i32 = 1; i < 64; i *= n) {
          a += 1.;
        }
        return a;
      }
    `);
    expect(r.diagnostics.map((d) => ({ code: d.code, message: d.message }))).toEqual([]);
  });
});

describe('the exact count handles every comparison', () => {
  it('counts <, <=, > and >= and the step sizes between them', () => {
    accepts('let i: i32 = 0; i < 16; i += 3');
    accepts('let i: i32 = 0; i <= 16; i += 3');
    accepts('let i: i32 = 16; i > 0; i -= 3');
    accepts('let i: i32 = 16; i >= 0; i -= 3');
    expect(trips('let i: i32 = 0; i <= 1024; i += 2')).toBe(513);
    expect(trips('let i: i32 = 0; i < 1024; i += 2')).toBe(512);
    expect(trips('let i: i32 = 0; i > -1024; i--')).toBe(1024);
    expect(trips('let i: i32 = 0; i >= -1024; i -= 1')).toBe(1025);
  });

  it('counts !== as hitting a value, not as crossing a threshold', () => {
    accepts('let i: i32 = 0; i !== 16; i += 2');
    expect(trips('let i: i32 = 0; i !== 1024; i++')).toBe(1024);
    expect(diagnose('let i: i32 = 0; i !== 9; i += 2')).toBe(
      'for (i = 0; i != 9; i += 2) does not exit.',
    );
    expect(diagnose('let i: i32 = 2147483645; i !== 2147483650; i += 1')).toBe(
      'The value has to fit: 2147483650 is outside i32, which holds -2147483648 to 2147483647 (§13).',
    );
  });

  it('separates a loop that never exits from one that runs out of the type', () => {
    expect(diagnose('let i: i32 = 1; i < 2147483647; i *= 3')).toBe(
      'for (i = 1; i < 2147483647; i *= 3) walks "i" outside the range of i32 before the condition fails.',
    );
    expect(diagnose('let i: i32 = 2147483000; i < 2147483647; i += 1000')).toBe(
      'for (i = 2147483000; i < 2147483647; i += 1000) walks "i" outside the range of i32 before the condition fails.',
    );
    accepts('let i: u32 = u32(4); i > u32(0); i -= 1');
  });
});

function kernel(body: string, top = ''): string {
  return `"use typeshade";
    declare const out: storage<array<f32>, "read_write">;
    ${top}
    @compute([64]) export function main(): void {
      ${body}
      out[1] = 2.;
    }
  `;
}

describe('a for update is lowered or refused, never dropped (Rules 7.5, 12.6)', () => {
  it("takes a member, an element or another name as an open loop's update", () => {
    for (const body of [
      'let v = vec2(0., 0.); for (let i: i32 = 0; i < 16; v.x += 1.) { out[0] = 5.; }',
      'let xs: array<i32, 2> = [0, 0]; for (let i: i32 = 0; i < 8; xs[0] += 1) { out[0] = 5.; }',
      'let v = vec2(0., 0.); for (let i: i32 = 0; i < 8; v.x++) { }',
      'let j: i32 = 0; for (let i: i32 = 0; i < 8; j += 1) { }',
    ]) {
      const src = kernel(body);
      expect(errorsOf(src), body).toEqual([]);
      expect(editorErrorsOf(src), body).toEqual([]);
      expect(countedOf(src), body).toBeUndefined();
    }
  });

  it('refuses an unknown name with the sentence `zz++` gets', () => {
    const unknown = { code: 'TS8022', message: 'Cannot assign to unknown name "zz".' };
    for (const update of ['zz += 1', 'zz++']) {
      const src = kernel(`for (let i: i32 = 0; i < 16; ${update}) { out[0] = 5.; }`);
      expect(errorsOf(src), update).toEqual([unknown]);
    }
    const src = kernel('for (let i: i32 = 0; i < 16; zz = zz + 1) { out[0] = 5.; }');
    expect(errorsOf(src)).toEqual([
      unknown,
      { code: 'TS8022', message: 'Unknown identifier "zz".' },
    ]);
  });

  it('leaves an error for every for loop it does not lower', () => {
    for (const head of [
      'let i: i32 = 0; i < 16; v.x += 1.',
      'let i: i32 = 0; i < 16; xs[0] += 1',
      'let i: i32 = 0; i < 16; zz += 1',
      'let i: i32 = 0; i < 16; i = i * 2',
      'let i: i32 = 0; i < 16; i %= 3',
      'let i: i32 = 0; i < 8 && i !== 3; i++',
      'let i: i32 = 0; i < 16; i = i + 1',
    ]) {
      const r = compile(
        kernel(`let v = vec2(0., 0.); let xs: array<i32, 2> = [0, 0];
        for (${head}) { out[0] = 5.; }`),
      );
      const failed = r.diagnostics.some((d) => d.category === 'error');
      expect(failed || /\bfor \(var (i|_w): i32/.test(r.wgsl ?? ''), head).toBe(true);
    }
  });

  it('refuses the loop, with a reason, when a refusal inside it said nothing', () => {
    const sourceFile = parseSourceFile(
      'dropped.ts',
      'function f() {\nfor (let i: i32 = 0; i < 16; zz += 1) { }\n}',
      ScriptKind.TS,
    );
    const body = (sourceFile.statements[0] as FunctionDeclaration).body!.statements;
    const silent: TsCompilerDiagnostic[] = [];
    const push = silent.push.bind(silent);
    silent.push = (...ds) => push(...ds.filter((d) => d.code === 'TS8099'));
    expect(lowerStatements(body, sourceFile, createLoweringScope(), silent)).toEqual([]);
    expect(silent.map((d) => ({ code: d.code, message: d.message }))).toEqual([
      {
        code: 'TS8099',
        message:
          'for loop could not be lowered, and no other diagnostic says why. It is refused ' +
          'rather than left out of the module; report it as a compiler bug.',
      },
    ]);
  });

  it('adds nothing to the refusal of a declaration the header reads (Rule 12.4)', () => {
    const g = 'function g(x: i32): i32 { return x; }';
    for (const [top, declaration, header] of [
      ['declare const n: i32;', '', 'let i: i32 = 0; i < n; i++'],
      ['declare const n: i32;', '', 'let i: i32 = n; i < 8; i++'],
      ['declare const n: i32;', '', 'let i: i32 = 0; i < 8 && n > 0; i++'],
      ['declare const n: i32;', '', 'let i: i32 = 0; i < 8; i = i + n'],
      [g, 'const s: i32 = g(1.5);', 'let i: i32 = 0; i < 8; i += s'],
      ['declare const zz: i32;', '', 'let i: i32 = 0; i < 8; zz += 1'],
    ]) {
      const alone = kernel(declaration, top);
      const src = kernel(`${declaration} for (${header}) { out[0] = 5.; }`, top);
      expect(errorsOf(alone), header).toHaveLength(1);
      expect(errorsOf(src), header).toEqual(errorsOf(alone));
      if (!header.includes('zz')) expect(editorErrorsOf(src), header).toEqual(errorsOf(alone));
    }
  });

  it('adds nothing to the refusal of a function the header calls (Rule 12.4)', () => {
    const optional = {
      code: 'TS8020',
      message:
        '"x?: T = d" gives "x" two fillers: a parameter is optional, or has a default, not both ' +
        '(TypeScript\'s TS1015). Write "x?: T" or "x: T = d".',
    };
    const unknownType = {
      code: 'TS8002',
      message:
        'Unknown type "Foo". Declare it in this file, or import it from another shader module.',
    };
    for (const [top, expected] of [
      ['function lim(x?: i32 = 1): i32 { return 1; }', optional],
      ['function lim(x: Foo): i32 { return 1; }', unknownType],
      ['function lim(x: i32): Foo { return 1; }', unknownType],
    ] as const) {
      for (const header of [
        'let i: i32 = 0; i < lim(1); i++',
        'let i: i32 = lim(1); i < 8; i++',
        'let i: i32 = 0; i < 8; i += lim(1)',
        'let i: i32 = 0; i < 8 && lim(1) > 0; i++',
      ]) {
        const src = kernel(`for (${header}) { out[0] = 5.; }`, top);
        expect(errorsOf(src), `${top} ${header}`).toEqual([expected]);
        expect(editorErrorsOf(src), `${top} ${header}`).toEqual([expected]);
      }
    }
  });
});

describe('i = i + c is the step i += c spelled out (Rule 7.5)', () => {
  it('counts i = i + c, i = c + i and i = i - c', () => {
    expect(trips('let i: i32 = 0; i < 8; i = i + 1')).toBe(8);
    expect(trips('let i: i32 = 0; i < 8; i = 2 + i')).toBe(4);
    expect(trips('let i: i32 = 8; i > 0; i = i - 1')).toBe(8);
    expect(trips('let i: u32 = 0; i < 16; i = i + 4')).toBe(4);
    expect(emitModuleAt(compile(loop('let i: i32 = 0; i < 8; i = i + 1')).module, 'O1')).toContain(
      'i = (i + 1)',
    );
  });

  it('types i + c as the same assignment in a body is typed (Rule 7.1)', () => {
    const mismatch = (a: string, b: string): { code: string; message: string } => ({
      code: 'TS8003',
      message:
        b === 'u32'
          ? `Type mismatch: cannot + ${a} and ${b} — WGSL has no implicit integer conversion. ` +
            'Cast one side: i32(…) or u32(…), e.g. a + i32(b).'
          : `Type mismatch: cannot + ${a} and ${b} — no implicit int/float conversion. Cast ` +
            'explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    });
    for (const [step, top, error] of [
      ['i + 2.', '', mismatch('i32', 'f32')],
      ['i + 2.5', '', mismatch('i32', 'f32')],
      ['i + f32(2)', '', mismatch('i32', 'f32')],
      ['f32(2) + i', '', mismatch('f32', 'i32')],
      ['i + u32(1)', '', mismatch('i32', 'u32')],
      ['i + s', 'const s: u32 = 2;', mismatch('i32', 'u32')],
    ] as const) {
      const header = kernel(`for (let i: i32 = 0; i < 8; i = ${step}) { out[0] = 5.; }`, top);
      const body = kernel(`let i: i32 = 0; i = ${step};`, top);
      expect(errorsOf(header), step).toEqual([error]);
      expect(errorsOf(body), step).toEqual([error]);
    }
    expect(trips('let i: u32 = 0; i < 16; i = i + u32(4)')).toBe(4);
  });

  it('refuses what i += c refuses', () => {
    expect(errorsOf(loop('let i: i32 = 0; i < 16; i = i - 1'))).toEqual([
      { code: 'TS8007', message: 'for (i = 0; i < 16; i -= 1) does not exit.' },
    ]);
    expect(countedOf(loop('let i: i32 = 0; i < 16; i = 1 - i'))).toBeUndefined();
  });
});

describe('an && exit makes an open loop (Rule 7.5, change 0136)', () => {
  it('compiles a for whose exit joins the bound with another test', () => {
    for (const exit of [
      'i < 8 && i !== 3',
      'i !== 3 && i < 8',
      'i < 8 && a < 4.',
      'i < 8 && !(a > 4.)',
    ]) {
      const src = loop(`let i: i32 = 0; ${exit}; i++`);
      expect(errorsOf(src), exit).toEqual([]);
      expect(editorErrorsOf(src), exit).toEqual([]);
      expect(countedOf(src), exit).toBeUndefined();
    }
  });

  it('types an unannotated counter from the clause that compares it', () => {
    const src = kernel(
      'for (let i = 0; i < data.length && data[i] > 0.; i++) { out[0] = 5.; }',
      'declare const data: storage<array<f32>>;',
    );
    expect(errorsOf(src)).toEqual([]);
    expect(editorErrorsOf(src)).toEqual([]);
  });

  it('runs the trips the while with the same exit runs', () => {
    for (const exit of [
      'i < 8 && i !== a + 2',
      'i !== b + 1 && i < 8',
      'i < 8 && i < a + 3',
      'i < 8 && (a > 0 || b > 0) && c > 0',
      'i < 8 && (a > 0 ? b > 0 : c > 0) && b > 0',
      'i < 8 && (a > 0 || b > 0) && (c > 0 || a > 1)',
      'i < 8 && !(a > 0 && b > 0)',
    ]) {
      const c = compile(`"use typeshade";
        export function header(a: i32, b: i32, c: i32): i32 {
          let n: i32 = 0;
          let i: i32 = 0;
          while (${exit}) { n++; i++; }
          return n;
        }
        export function open(a: i32, b: i32, c: i32): i32 {
          let n: i32 = 0;
          for (let i: i32 = 0; ${exit}; i++) { n++; }
          return n;
        }
      `);
      expect(
        c.diagnostics.filter((d) => d.category === 'error'),
        exit,
      ).toEqual([]);
      for (const a of [0, 1, 2]) {
        for (const b of [0, 1, 2]) {
          for (const k of [0, 1]) {
            const args = [a, b, k];
            expect(c.eval('open', args), `${exit} at ${args.join(',')}`).toBe(
              c.eval('header', args),
            );
          }
        }
      }
    }
  });
});

describe('while on a constant that is true (Rule 7.5)', () => {
  const never = (cond: string): { code: string; message: string } => ({
    code: 'TS8007',
    message:
      `while (${cond}) has no break or return in its body, so it never ends. Leave it with a ` +
      'break, or write the exit into the condition.',
  });

  it('refuses while (ON) as it refuses while (true)', () => {
    expect(errorsOf(kernel('while (true) { out[0] = 5.; }'))).toEqual([never('true')]);
    expect(errorsOf(kernel('while (ON) { out[0] = 5.; }', 'const ON = true;'))).toEqual([
      never('ON'),
    ]);
    expect(
      errorsOf(kernel('while (C.ON) { out[0] = 5.; }', 'class C { static readonly ON = true; }')),
    ).toEqual([never('C.ON')]);
    expect(
      errorsOf(kernel('while (N.ON) { out[0] = 5.; }', 'namespace N { export const ON = true; }')),
    ).toEqual([never('N.ON')]);
    expect(
      errorsOf(kernel('const go = ON; while (go) { out[0] = 5.; }', 'const ON = true;')),
    ).toEqual([never('go')]);
  });

  it('refuses a condition that is true through !, && or a comparison', () => {
    const top = 'const ON = true; const OFF = false; const PAUSED = false; const N = 4;';
    for (const cond of ['!OFF', '!false', '!PAUSED', 'ON && ON', 'OFF || ON', 'N > 0']) {
      expect(errorsOf(kernel(`while (${cond}) { out[0] = 5.; }`, top)), cond).toEqual([
        never(cond),
      ]);
    }
  });

  it('accepts one with a way out, and one that is false', () => {
    const top = 'const ON = true; const OFF = false; const N = 4;';
    expect(
      errorsOf(kernel('while (ON) { if (out[0] > 3.) { break; } out[0] += 1.; }', top)),
    ).toEqual([]);
    expect(
      errorsOf(kernel('while (!OFF) { if (out[0] > 3.) { break; } out[0] += 1.; }', top)),
    ).toEqual([]);
    for (const cond of ['OFF', '!ON', 'ON && OFF', 'N < 0', 'ON && out[0] < 3.']) {
      expect(errorsOf(kernel(`while (${cond}) { out[0] += 1.; }`, top)), cond).toEqual([]);
    }
  });

  it('reads a float comparison as the target computes it, in f32', () => {
    const top =
      'const A = 0.1; const B = 0.2; const C = 0.3; const X = 16777217.; const E = 1e-46;';
    for (const cond of ['A + B > 0.3', 'A + B !== C', 'X > 16777216.', 'E > 0.', 'A > 0.1']) {
      const src = kernel(`while (${cond}) { out[0] += 1.; }`, top);
      expect(errorsOf(src), cond).toEqual([]);
      expect(editorErrorsOf(src), cond).toEqual([]);
    }
    const local = kernel(
      'const L = (A + B) - A; while (L > 0.) { out[0] += 1.; }',
      'const A = 1.; const B = 1. / 1073741824.;',
    );
    expect(errorsOf(local)).toEqual([]);
    const exact = 'const H = 0.5; const Q = -0.25;';
    for (const cond of ['H > 0.', 'H > Q', '-Q === 0.25', '1. > 0.']) {
      expect(errorsOf(kernel(`while (${cond}) { out[0] = 5.; }`, exact)), cond).toEqual([
        never(cond),
      ]);
    }
  });
});

describe('a while condition is a bool, as an if or a for condition is (Rules 7.5, 12.6)', () => {
  const top = 'class P { x: f32 = 1.; } enum E { A = 1 }';
  const said = (type: string, remedy = ''): { code: string; message: string } => ({
    code: 'TS8003',
    message: `while condition must be bool, got ${type}.${remedy}`,
  });

  it('refuses any other type, with the comparison or the reduction that says it', () => {
    for (const [body, expected] of [
      [
        'let k = out[0]; while (k) { k -= 1.; }',
        said('f32', ' Compare it with zero: while (k !== 0.).'),
      ],
      [
        'let j: u32 = 3; while (j) { j--; }',
        said('u32', ' Compare it with zero: while (j !== 0).'),
      ],
      ['while (E.A) { break; }', said('i32')],
      [
        'while (out[0] - 1.) { break; }',
        said('f32', ' Compare it with zero: while ((out[0] - 1.) !== 0.).'),
      ],
      [
        'const b = vec2(out[0], 1.) > vec2(0.); while (b) { break; }',
        said('vec2b', ' Reduce it: while (any(b)) or while (all(b)).'),
      ],
      ['const u = vec3u(1, 2, 3); while (u) { break; }', said('vec3u')],
      ['while (new P()) { break; }', said('P')],
      ['const a: array<f32, 2> = [1., 2.]; while (a) { break; }', said('array<f32, 2>')],
    ] as const) {
      const src = kernel(body, top);
      expect(errorsOf(src), body).toEqual([expected]);
      expect(editorErrorsOf(src), body).toEqual([expected]);
    }
  });

  it('compiles each remedy, and the bool conditions it always took', () => {
    for (const body of [
      'let k = out[0]; while (k !== 0.) { k -= 1.; }',
      'let j: u32 = 3; while (j !== 0) { j--; }',
      'while ((out[0] - 1.) !== 0.) { break; }',
      'const b = vec2(out[0], 1.) > vec2(0.); while (any(b)) { break; } while (all(b)) { break; }',
      'let k = 3; while (k > 0.) { k -= 1.; }',
      'const go = out[0] > 1.; while (go && out[1] < 3.) { break; }',
      'while (!(out[0] < 0.)) { break; }',
    ]) {
      const src = kernel(body, top);
      expect(errorsOf(src), body).toEqual([]);
      expect(editorErrorsOf(src), body).toEqual([]);
    }
  });
});

describe("a loop's hidden counter is the compiler's own name (Rule 2.2)", () => {
  it('lets an author name a local _w beside a while, and write two whiles', () => {
    const c = compile(`"use typeshade";
      export function f(): i32 {
        let i: i32 = 0;
        while (i < 4) { i++; }
        let _w: i32 = 10;
        while (i < 8) { i++; }
        while (_w < 13) { _w++; }
        return i + _w;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [])).toBe(21);
  });

  it("reads an author's _i inside a for-of, not the counter", () => {
    const c = compile(`"use typeshade";
      export function f(): f32 {
        let xs: array<f32, 4> = [1., 2., 3., 4.];
        let s = 0.;
        let _i: u32 = 7;
        for (const y of xs) { s += y + f32(_i); }
        return s;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [])).toBe(38);
    expect(
      errorsOf(`"use typeshade";
        export function g(): f32 {
          let xs: array<f32, 2> = [1., 2.];
          let s = 0.;
          for (const y of xs) { s += y + f32(_i); }
          return s;
        }
      `),
    ).toEqual([{ code: 'TS8022', message: 'Unknown identifier "_i".' }]);
  });

  it('is not the name of a function or a struct the loop uses', () => {
    const c = compile(`"use typeshade";
      function _w(x: f32): f32 { return x * 2.; }
      function _i(x: f32): f32 { return x + 1.; }
      export function f(): f32 {
        let k = 0.;
        while (k < 4.) { k = _w(k) + 1.; }
        let xs: array<f32, 2> = [1., 2.];
        for (const y of xs) { k += _i(y); }
        return k;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const w = emitModuleAt(c.module, 'O1');
    expect(w).toContain('for (var _w_1: i32 = 0;');
    expect(w).toContain('for (var _i_1: u32 = 0u;');
    expect(c.eval('f', [])).toBe(12);
    const struct = compile(`"use typeshade";
      class _w { a: f32 = 0.; }
      export function f(): f32 {
        let k = 0.;
        while (k < 4.) { const q = new _w(); q.a = k; k = q.a + 1.; }
        return k;
      }
    `);
    expect(struct.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(struct.wgsl).toContain('for (var _w_1: i32 = 0;');
    expect(struct.eval('f', [])).toBe(4);
  });
});

describe('the editor says what compile() says of a loop (Rules 12.4, 12.7)', () => {
  it('shows each refusal of this change as the one diagnostic compile() gives', () => {
    const top = 'const ON = true; const PAUSED = false;';
    const never = (cond: string): { code: string; message: string } => ({
      code: 'TS8007',
      message:
        `while (${cond}) has no break or return in its body, so it never ends. Leave it with ` +
        'a break, or write the exit into the condition.',
    });
    for (const [body, expected] of [
      [
        'for (let i: i32 = 0; i < 8; zz += 1) { }',
        { code: 'TS8022', message: 'Cannot assign to unknown name "zz".' },
      ],
      [
        'for (let i: i32 = 0; i < 8; i = i + 2.) { }',
        {
          code: 'TS8003',
          message:
            'Type mismatch: cannot + i32 and f32 — no implicit int/float conversion. Cast ' +
            'explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
        },
      ],
      ['while (ON) { out[0] = 5.; }', never('ON')],
      ['while (!PAUSED) { out[0] = 5.; }', never('!PAUSED')],
    ] as const) {
      const src = kernel(body, top);
      expect(errorsOf(src), body).toEqual([expected]);
      expect(editorErrorsOf(src), body).toEqual([expected]);
    }
    for (const body of [
      'let v = vec2(0., 0.); for (let i: i32 = 0; i < 16; v.x += 1.) { }',
      'let xs: array<i32, 2> = [0, 0]; for (let i: i32 = 0; i < 8; xs[0] += 1) { }',
      'for (let i: i32 = 0; i < 8; i <<= 1) { }',
      'for (let i: i32 = 0; i < 8 && i !== 3; i++) { }',
    ]) {
      const src = kernel(body, top);
      expect(errorsOf(src), body).toEqual([]);
      expect(editorErrorsOf(src), body).toEqual([]);
    }
  });
});

describe('a for with no initializer is an open loop (#788, change 0136)', () => {
  it('compiles and counts, in compile() and in the editor alike', () => {
    const src =
      '"use typeshade";\nexport function f(): f32 {\n  let s = 0.;\n  let i: u32 = 0;\n  for (; i < 4; i++) {\n    s += 1.;\n  }\n  return s;\n}\n';
    expect(errorsOf(src)).toEqual([]);
    expect(editorErrorsOf(src)).toEqual([]);
    expect(compile(src).eval('f', [])).toBe(4);
  });
});
