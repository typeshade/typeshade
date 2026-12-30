import { openHost } from '../src/cli/host/host-file.js';
import { linkedProgram } from '../src/cli/host/link-program.js';
import type { CliHost } from '../src/cli/run.js';
import { compile, emitGlslModule, emitModule } from '../src/index.js';

const SHADER = `"use typeshade";
declare function hostProject(position: vec2): vec4;
declare function hostShade(uv: vec2, n: i32): vec3;
declare const hostGain: extern<f32>;
declare const hostTilt: extern<mat2>;
function half(x: f32): f32 { return x * 0.5; }
interface VsOut { position: builtin<"position">; uv: location<0, vec2> }
@vertex export function vs(corner: location<0, vec2>): VsOut {
  return { position: hostProject(corner * hostGain), uv: corner };
}
@fragment export function fs(input: VsOut): location<0, vec4> {
  return vec4(hostShade(input.uv, 3) * half(hostGain), 1.);
}
`;

const HOST = `"use typeshade";
export const hostGain: f32 = 2.;
export const hostTilt: mat2 = mat2(1., 0., 0., 1.);
const STEPS: f32 = 4.;
function half(x: f32): f32 { return x / STEPS; }
export function hostProject(position: vec2): vec4 {
  return vec4(hostTilt * position * half(hostGain), 0., 1.);
}
export function hostShade(uv: vec2, n: i32): vec3 {
  return vec3(uv, f32(n / 2)) * half(fwidth(uv.x));
}
`;

const fragmentOnly = (declared: string, result: string): string => `"use typeshade";
${declared}
@fragment export function fs(p: builtin<"position">): location<0, vec4> { return vec4(${result}); }
`;

const NAMES_SHADER = fragmentOnly(
  `declare function hA(x: f32): f32;
declare function hB(x: f32): f32;
declare const gain: extern<f32>;`,
  'hA(p.x) + hB(p.y), gain, 1., 1.',
);

const CAPTURES = `"use typeshade";
const g: f32 = 3.;
export { g as gain };
function foo(x: f32): f32 { let a = x; for (let i = 0; i < 4; i++) { a = sin(a); } return a; }
export { foo as hB };
export function hA(gain: f32): f32 {
  let host_foo = gain;
  for (let host_k = 0; host_k < 3; host_k++) { host_foo += g; }
  return gain * g + foo(host_foo) + host_foo;
}
`;

const ALIASES = `"use typeshade";
function k(x: f32): f32 { return x * 2.; }
const g: f32 = 3.;
export { k as hA, k as hB, g as gain };
`;

const DOUBLE = `let a = f64(x); for (let i = 0; i < 9; i++) { a = a * a + 0.1; } return f32(a);`;

const DOUBLE_SHADER = fragmentOnly(
  `declare function hA(x: f32): f32;
function own(x: f32): f32 { ${DOUBLE} }`,
  'hA(p.x), own(p.y), 0., 1.',
);

const UNREACHED = `"use typeshade";
interface host0_P { gain: f32; n: i32 }
function r(t: host0_P): f32 {
  return t.n <= 0 ? t.gain : r({ gain: t.gain * 2., n: t.n - 1 }) + r({ gain: t.gain, n: t.n - 2 });
}
export function hR(x: f32): f32 { return r({ gain: x, n: 3 }); }
export function hA(x: f32): f32 { return x * 2.; }
`;

const UNREACHED_SHADER = fragmentOnly(
  `declare function hA(x: f32): f32;
declare function hR(x: f32): f32;`,
  'hA(p.x)',
);

const PAIRS = [
  { name: 'pair', shader: SHADER, host: HOST, vertex: 'vs' },
  { name: 'captures', shader: NAMES_SHADER, host: CAPTURES },
  { name: 'aliases', shader: NAMES_SHADER, host: ALIASES },
  {
    name: 'two-doubles',
    shader: DOUBLE_SHADER,
    host: `"use typeshade";\nexport function hA(x: f32): f32 { ${DOUBLE} }\n`,
  },
  { name: 'unreached-recursion', shader: UNREACHED_SHADER, host: UNREACHED },
];

const FULL_SCREEN = `#version 300 es
void main() {
  gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0);
}
`;

function linked(pair: (typeof PAIRS)[number]): { wgsl: string; vertex: string; fragment: string } {
  const { shader, host: given } = pair;
  const files: Record<string, string> = { '/p/a.shade.ts': shader, '/p/host.shade.ts': given };
  const cli: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: () => {},
    kind: (path) => (files[path] === undefined ? undefined : 'file'),
    isSymbolicLink: () => false,
    realPath: (path) => path,
    list: () => [],
    stdout: () => {},
    stderr: () => {},
  };
  const host = openHost(cli, 'host.shade.ts');
  if (typeof host === 'string') throw new Error(`compile-gate: ${host}`);
  const { module } = compile(shader, { fileName: 'a.shade.ts' });
  const { definitions, problems } = host.match('/p/a.shade.ts', module);
  if (problems.length > 0) throw new Error(`compile-gate: ${problems[0]!}`);
  const text = linkedProgram(
    {
      vertex: pair.vertex === undefined ? FULL_SCREEN : emitGlslModule(module, 'vertex'),
      fragment: emitGlslModule(module, 'fragment'),
    },
    module,
    { vertex: pair.vertex, fragment: 'fs' },
    { name: host.name, definitions },
  );
  return { wgsl: emitModule(definitions.module), vertex: text.vertex, fragment: text.fragment };
}

export function hostLinkJobs() {
  return PAIRS.map((pair) => {
    const { wgsl, vertex, fragment } = linked(pair);
    return {
      id: `host-link/${pair.name}`,
      wgsl,
      glsl: { vertex, fragment },
      pipeline: null,
      pipelineSkip: 'the GLSL that `explain --host` links; the WGSL is that of the host file',
    };
  });
}
