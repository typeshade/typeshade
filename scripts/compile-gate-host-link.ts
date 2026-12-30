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

function linked(): { wgsl: string; vertex: string; fragment: string } {
  const files: Record<string, string> = { '/p/a.shade.ts': SHADER, '/p/host.shade.ts': HOST };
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
  const { module } = compile(SHADER, { fileName: 'a.shade.ts' });
  const { definitions, problems } = host.match('/p/a.shade.ts', module);
  if (problems.length > 0) throw new Error(`compile-gate: ${problems[0]!}`);
  const pair = linkedProgram(
    {
      vertex: emitGlslModule(module, 'vertex'),
      fragment: emitGlslModule(module, 'fragment'),
    },
    module,
    { vertex: 'vs', fragment: 'fs' },
    { name: host.name, definitions },
  );
  return { wgsl: emitModule(definitions.module), vertex: pair.vertex, fragment: pair.fragment };
}

export function hostLinkJobs() {
  const { wgsl, vertex, fragment } = linked();
  return [
    {
      id: 'host-link/pair',
      wgsl,
      glsl: { vertex, fragment },
      pipeline: null,
      pipelineSkip: 'the GLSL that `explain --host` links; the WGSL is that of the host file',
    },
  ];
}
