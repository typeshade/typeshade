import { bothHalves } from '../src/testing/both-halves.js';
import { hostFace } from '../src/compiler/ts/host-face.js';
import { packModule } from '../src/compiler/ts/pack.js';
import { buildGlCompute } from '../src/core/passes/gl-compute.js';
import { emitModule } from '../src/core/backends/wgsl.js';
import { repack } from '../src/emit.js';
import { liftRunTimeConstants } from '../src/compiler/ts/lift-run-time-constants.js';

const H = '"use typeshade";\n';
const FS = '@fragment export function fs(uv: location<0, vec2>): vec4 {';

const show = (x: unknown): string =>
  Array.isArray(x)
    ? `[${x.map(show).join(', ')}]`
    : typeof x === 'number'
      ? String(x)
      : JSON.stringify(x);

function lines(text: string | undefined, re: RegExp): string {
  if (text === undefined) return '  (none)';
  const out = text.split('\n').filter((l) => re.test(l));
  return out.length === 0 ? '  (no matching line)' : out.map((l) => `  ${l.trim()}`).join('\n');
}

function run(title: string, source: string, o: { call?: [string, unknown[]]; hoverOf?: string; rx?: RegExp } = {}): void {
  console.log(`\n=== ${title}`);
  const rx = o.rx ?? /_k_|\bconst |var<private>|float v|float K|float M|\bv = |\bv: f32/;
  let h;
  try {
    h = bothHalves(source);
  } catch (e) {
    console.log(`bothHalves threw: ${(e as Error).message.split('\n')[0]}`);
    return;
  }
  console.log(`compile diagnostics: ${h.compiler.length === 0 ? 'none' : h.compiler.join(' | ')}`);
  console.log(`editor diagnostics: ${h.editor.length === 0 ? 'none' : h.editor.join(' | ')}`);
  if (o.hoverOf !== undefined) console.log(`hover(${o.hoverOf}): ${h.hover(o.hoverOf)}`);
  console.log('WGSL:');
  console.log(lines(h.result.wgsl, rx));
  console.log('GLSL fragment:');
  console.log(lines(h.result.glsl?.fragment, rx));
  if (o.call !== undefined && h.compiler.length === 0) {
    try {
      console.log(`oracle ${o.call[0]}: ${show(h.result.eval(o.call[0], o.call[1]))}`);
    } catch (e) {
      console.log(`oracle ${o.call[0]} threw: ${(e as Error).message.split('\n')[0]}`);
    }
  }
}

const fsCall: [string, unknown[]] = ['fs', [[0.5, 0.5]]];

run(
  'A+B constant, constant reading a tainted constant, module variable (fs)',
  `${H}const K: f32 = sqrt(-1.);\nconst L = K * 2;\nlet v: f32 = acos(1.5);\n${FS} v = v + 1; return vec4(K, L, v, 1); }\nexport function readV(): f32 { return v; }\n`,
  { call: fsCall, hoverOf: 'L =' },
);
run('A+B oracle of the non-entry reader readV', `${H}let v: f32 = acos(1.5);\nexport function readV(): f32 { return v; }\n${FS} v = v + 1; return vec4(v, 0, 0, 1); }\n`, { call: ['readV', []] });
run('C mix', `${H}const M: f32 = mix(0., 3e38, 3.);\n${FS} return vec4(M, 0, 0, 1); }\n`, { call: fsCall });

const forms = ['sqrt(-1.)', 'acos(1.5)', '1. / 0.', '1. % 0.', 'exp(100.)', '10. ** 40.', '3e38 * 10.', '3e38 + 3e38'];
forms.forEach((f, i) => {
  run(`D const K${i} = ${f}`, `${H}const K${i}: f32 = ${f};\n${FS} return vec4(K${i}, 0, 0, 1); }\n`, { call: fsCall, rx: /_k_|\bconst |K\d/ });
});
for (const f of ['sqrt(-1.)', '1. / 0.']) {
  run(`E module variable = ${f}`, `${H}let v: f32 = ${f};\n${FS} v = v + 1; return vec4(v, 0, 0, 1); }\n`, { call: fsCall });
}

run(
  'F2 helper and two entries (p2)',
  `${H}const K: f32 = sqrt(-1.);\nconst L = K * 2;\nconst M: f32 = mix(0., 3e38, 3.);\nlet v: f32 = acos(1.5);\n` +
    `function readK(x: f32): f32 { let s = 0.; for (let i = 0; i < 4; i++) { s = s + K + L + M + x; } return s; }\n` +
    `@vertex export function vs(i: builtin<"vertex_index">): vec4 { v = v + 1; return vec4(L, M, v, 1); }\n` +
    `@fragment export function fs(): vec4 { v = v + 1; return vec4(K, L, readK(v), 1); }\n`,
  { call: ['fs', []] },
);

run('F3 exported constant (host view)', `${H}export const K: f32 = sqrt(-1.);\n${FS} return vec4(K, 0, 0, 1); }\n`, { call: fsCall });
const exp = hostFace(`${H}export const K: f32 = sqrt(-1.);\nexport function readK(): f32 { return K; }\n${FS} return vec4(K, 0, 0, 1); }\n`, { fileName: 'x.shade.ts' });
console.log('host view of exported const:\n' + (exp.view ?? '(none)').split('\n').filter((l) => /K|diagn/.test(l)).join('\n'));
console.log('host exports: ' + JSON.stringify((exp.exports ?? []).map((e) => `${e.kind}:${e.name}`)));

const files: Record<string, string> = {
  '/w/lib.shade.ts': `${H}export const K: f32 = sqrt(-1.);\n`,
  '/w/app.shade.ts': `${H}import { K } from "./lib.shade.ts";\n${FS} return vec4(K, 0, 0, 1); }\nexport function readK(): f32 { return K; }\n`,
};
{
  console.log('\n=== F4 imported constant');
  const { compile } = await import('../src/compiler/ts/compile.js');
  const r = compile(files['/w/app.shade.ts']!, { fileName: '/w/app.shade.ts', readDocument: (f) => files[f] });
  console.log(`compile diagnostics: ${r.diagnostics.map((d) => `${d.code}: ${d.message}`).join(' | ') || 'none'}`);
  console.log('WGSL:\n' + lines(r.wgsl, /_k_|\bconst |K\b/));
  try { console.log(`oracle fs: ${show(r.eval('fs', [[0.5, 0.5]]))}  readK: ${show(r.eval('readK', []))}`); } catch (e) { console.log(`oracle threw ${(e as Error).message.split('\n')[0]}`); }
}

run(
  'F5 @compute entry reading a lifted constant and a lifted variable',
  `${H}const K: f32 = sqrt(-1.);\nlet v: f32 = acos(1.5);\ndeclare const out: storage<f32[], "read_write">;\n@compute([1]) export function main() { v = v + 1; out[0] = K; out[1] = v; }\n`,
  { rx: /_k_|\bconst |var<private>|\bv = /, call: ['main', []] },
);
{
  console.log('\n=== F5b WebGL2 pass program of the @compute entry (buildGlCompute on compile().module and on the pack)');
  const src = `${H}const K: f32 = sqrt(-1.);\nlet v: f32 = acos(1.5);\ndeclare const out: storage<f32[], "read_write">;\n@compute([1]) export function main() { v = v + 1; out[0] = K; out[1] = v; }\n`;
  const { compile } = await import('../src/compiler/ts/compile.js');
  const r = compile(src, { fileName: 'c.shade.ts' });
  console.log(`diagnostics: ${r.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message.slice(0, 200)}`).join(' | ') || 'none'}`);
  try { const p = buildGlCompute(r.module, 'main'); console.log(`buildGlCompute(compile().module): ok, keys ${Object.keys(p).join(',')}`); } catch (e) { console.log(`buildGlCompute(compile().module) threw: ${(e as Error).message.slice(0, 160)}`); }
  const pk = packModule(r.module);
  console.log(`packModule entries: ${pk.entries.map((e) => `${e.name}: keys ${Object.keys(e).join('/')}; gl ${JSON.stringify(Object.keys((e as { gl?: object }).gl ?? {}))}`).join(' ; ')}`);
  const hf = hostFace(src, { fileName: 'c.shade.ts' });
  console.log(`hostFace exports: ${JSON.stringify((hf.exports ?? []).map((e) => `${e.kind}:${e.name}`))} diag ${JSON.stringify(hf.diagnostics.map((d) => d.message.slice(0, 100)))}`);
  try { const p2 = buildGlCompute(liftRunTimeConstants(r.module), 'main'); console.log(`buildGlCompute(lifted copy): ok, keys ${Object.keys(p2).join(',')}`); } catch (e) { console.log(`buildGlCompute(lifted copy) threw: ${(e as Error).message.slice(0, 160)}`); }
  console.log(`manifest wgsl const lines: ${pk.wgsl.split('\n').filter((l) => /\bconst |_k_|var<private>/.test(l)).join(' || ')}`);
}

run(
  'F7 kernel function reading a lifted constant',
  `${H}const K: f32 = sqrt(-1.);\nexport function fill(a: f32[]): void { for (let i = 0; i < a.length; i++) { a[i] = K; } }\n${FS} return vec4(K, 0, 0, 1); }\n`,
  { rx: /_k_|\bconst /, call: ['fill', [[7, 7]]] },
);
{
  const f = hostFace(`${H}const K: f32 = sqrt(-1.);\nexport function fill(a: f32[]): void { for (let i = 0; i < a.length; i++) { a[i] = K; } }\n`, { fileName: 'k.shade.ts' });
  console.log('kernel host exports: ' + JSON.stringify((f.exports ?? []).map((e) => `${e.kind}:${e.name}`)) + ' diag ' + JSON.stringify(f.diagnostics.map((d) => d.message.slice(0, 120))));
  console.log('kernel gpu face: ' + JSON.stringify((f.exports ?? []).filter((e) => e.kind === 'kernel').map((e) => (e as { face?: { noGpu?: string } }).face?.noGpu ?? 'has GPU face')));
}

run('F11 name collision, local named _k_K beside a lifted K', `${H}const K: f32 = sqrt(-1.);\n${FS} let _k_K = 3.; return vec4(K, _k_K, 0, 1); }\n`, { call: fsCall });
run('F11b local named _c5 beside a lifted K', `${H}const K: f32 = sqrt(-1.);\n${FS} let _c5 = 3.; return vec4(K, _c5, 0, 1); }\n`, { call: fsCall });
run('F11c module constant named _k_K beside K', `${H}const K: f32 = sqrt(-1.);\nconst _k_K: f32 = 3.;\n${FS} return vec4(K, _k_K, 0, 1); }\n`, { call: fsCall });

{
  console.log('\n=== G second writer paths on the module as compile() returns it');
  const { compile } = await import('../src/compiler/ts/compile.js');
  const src = `${H}const K: f32 = sqrt(-1.);\n${FS} return vec4(K, 0, 0, 1); }\n`;
  const r = compile(src, { fileName: 'g.shade.ts' });
  console.log('compile().wgsl const lines: ' + lines(r.wgsl, /_k_|\bconst /));
  console.log('emitModule(compile().module) const lines (public API on the module):\n' + lines(emitModule(r.module), /_k_|\bconst /));
  const pk = packModule(r.module, { ir: true });
  console.log('packModule(module).wgsl const lines:\n' + lines(pk.wgsl, /_k_|\bconst /));
  const rp = repack(pk as never);
  console.log('repack(manifest).wgsl const lines:\n' + lines(rp.wgsl, /_k_|\bconst /));
  console.log('repack wgsl equals manifest wgsl: ' + String(rp.wgsl === pk.wgsl));
}
