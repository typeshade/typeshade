import { bothHalves } from '../../src/testing/both-halves.js';

interface Row {
  readonly group: string;
  readonly expr: string;
  readonly type: string;
}

const exprs: readonly [string, string][] = [
  ['core', '7 / 2'],
  ['core', '8 / 2'],
  ['core', 'i32(7) / 2'],
  ['core', '7 % 2'],
  ['core', 'clamp(5, 1, 2)'],
  ['author-writes-3', 'floor(7 / 2)'],
  ['author-writes-3', 'Math.floor(7 / 2)'],
  ['author-writes-3', 'i32(7 / 2)'],
  ['author-writes-3', '(7 / 2) | 0'],
  ['author-writes-3', 'Math.trunc(7 / 2)'],
  ['float', '7. / 2'],
  ['peers', 'min(5, 2)'],
  ['peers', 'max(5, 2)'],
  ['peers', 'abs(-5)'],
  ['peers', 'Math.min(5, 2)'],
  ['control', '7 * 2'],
  ['control', '7 - 2'],
  ['control', '2 ** 3'],
  ['control', '7 >> 1'],
];
const types = ['i32', 'u32', 'f32'];

const rows: Row[] = [];
for (const [group, expr] of exprs) for (const type of types) rows.push({ group, expr, type });

function program(scope: 'module' | 'fn-const' | 'fn-let', expr: string, type: string): string {
  const ret = type;
  if (scope === 'module') {
    return `"use typeshade";\nconst K: ${type} = ${expr};\nexport function f(): ${ret} {\n  return K;\n}\n`;
  }
  const kw = scope === 'fn-const' ? 'const' : 'let';
  return `"use typeshade";\nexport function f(): ${ret} {\n  ${kw} K: ${type} = ${expr};\n  return K;\n}\n`;
}

const out: unknown[] = [];

function run(label: string, source: string, evalName = 'f'): void {
  let rec: Record<string, unknown>;
  try {
    const h = bothHalves(source);
    const wgslLines = (h.result.wgsl ?? '')
      .split('\n')
      .filter((l) => /\bK\b|fn f\b|return/.test(l))
      .map((l) => l.trim());
    let evalValue: unknown = 'n/a';
    if (h.compiler.length === 0) {
      try {
        evalValue = h.result.eval(evalName);
      } catch (e) {
        evalValue = `eval threw: ${(e as Error).message.split('\n')[0]}`;
      }
    }
    rec = {
      label,
      source,
      compiler: h.compiler,
      allCompilerDiagnostics: h.result.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message}`),
      editor: h.editor,
      hoverK: (() => { try { return h.hover('K'); } catch { try { return h.hover('V'); } catch { return undefined; } } })(),
      wgsl: wgslLines,
      oracle: evalValue,
    };
  } catch (e) {
    rec = { label, source, threw: (e as Error).message };
  }
  out.push(rec);
}

for (const r of rows) {
  for (const scope of ['module', 'fn-const', 'fn-let'] as const) {
    if (scope === 'fn-let' && r.group !== 'core') continue;
    run(`${scope} | ${r.type} | ${r.expr}`, program(scope, r.expr, r.type));
  }
}

const unannotated: [string, string][] = [
  ['7 / 2', 'index'],
  ['7 / 2', 'i32param'],
  ['7 / 2', 'return-f32'],
  ['8 / 2', 'index'],
  ['8 / 2', 'i32param'],
  ['7 % 2', 'index'],
  ['7 % 2', 'i32param'],
  ['clamp(5, 1, 2)', 'index'],
  ['clamp(5, 1, 2)', 'i32param'],
  ['min(5, 2)', 'index'],
  ['7 * 2', 'index'],
];
const useOf = (use: string): string =>
  use === 'index'
    ? 'const A = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];\nexport function f(): i32 {\n  return A[K];\n}\n'
    : use === 'i32param'
      ? 'function g(n: i32): i32 {\n  return n;\n}\nexport function f(): i32 {\n  return g(K);\n}\n'
      : 'export function f(): f32 {\n  return K;\n}\n';
for (const [expr, use] of unannotated) {
  run(`module | none | ${expr} | use ${use}`, `"use typeshade";\nconst K = ${expr};\n${useOf(use)}`);
  const body = useOf(use);
  const fnBody = `"use typeshade";\n${body.replace(/export function f\(\): (\w+) \{\n/, (m) => m + `  const K = ${expr};\n`)}`;
  run(`fn-const | none | ${expr} | use ${use}`, fnBody);
}
run('module | f32 | 7 / 2 | use f32', `"use typeshade";\nconst K: f32 = 7 / 2;\nexport function f(): f32 {\n  return K;\n}\n`);
run('fn-const | f32 | 7 / 2 | use f32 -> index with i32(K)', `"use typeshade";\nconst A = [1, 2, 3, 4, 5, 6, 7, 8];\nexport function f(): i32 {\n  const K: f32 = 7 / 2;\n  return A[i32(K)];\n}\n`);


const positions: [string, (e: string) => string][] = [
  ['return i32', (e) => `export function f(): i32 {\n  return ${e};\n}\n`],
  ['argument i32', (e) => `function g(n: i32): i32 {\n  return n;\n}\nexport function f(): i32 {\n  return g(${e});\n}\n`],
  ['module let V: i32', (e) => `let V: i32 = ${e};\nexport function f(): i32 {\n  return V;\n}\n`],
];
for (const e of ['7 / 2', '8 / 2', '7 % 2', 'clamp(5, 1, 2)', 'i32(7 / 2)']) {
  for (const [name, mk] of positions) {
    run(`position | ${name} | ${e}`, `"use typeshade";\n${mk(e)}`);
  }
}

await Bun.write('/tmp/measure/raw/1965-results.json', JSON.stringify(out, null, 1));
for (const r of out as Record<string, any>[]) {
  console.log(`## ${r.label}`);
  if (r.threw) console.log('  THREW', r.threw);
  else {
    console.log('  compiler:', JSON.stringify(r.compiler), 'oracle:', JSON.stringify(r.oracle));
    console.log('  editor  :', JSON.stringify(r.editor), 'hover:', JSON.stringify(r.hoverK));
    if (r.wgsl.length) console.log('  wgsl    :', JSON.stringify(r.wgsl));
  }
}
