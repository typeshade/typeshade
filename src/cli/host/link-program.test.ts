import { describe, expect, it } from 'bun:test';
import { programsIn, standIn } from '../explain/driver-fixtures.js';
import { shader } from '../../testing/results-cli.js';
import { LINE, HOST } from '../../testing/host-cli.js';

const explain = (files: Readonly<Record<string, string>>, ...more: readonly string[]) =>
  standIn(
    ['explain', '--host', 'host.shade.ts', '--driver', 'fxc', ...more, 'a.shade.ts'],
    Object.fromEntries(Object.entries(files).map(([n, t]) => [`/p/${n}`, t])),
  );

const linked = (page: string): readonly string[] => {
  const { vertex, fragment } = programsIn(page)[0]!;
  return [vertex, fragment];
};

describe('the text that --driver fxc links with --host (change 0231, rule 11)', () => {
  const rich = {
    'a.shade.ts': shader(`declare function hostShade(uv: vec2, n: i32): vec3;
declare function hostLift(x: f32): f32;
declare const hostGain: extern<f32>;
function half(x: f32): f32 { return x * 0.5; }
interface VsOut { position: builtin<"position">; uv: location<0, vec2> }
@vertex export function vs(corner: location<0, vec2>): VsOut {
  return { position: vec4(corner, hostLift(corner.x), 1), uv: corner };
}
@fragment export function fs(input: VsOut): location<0, vec4> {
  return vec4(hostShade(input.uv, 3) * half(hostGain), 1.);
}
`),
    'host.shade.ts': shader(`export const hostGain: f32 = 2.;
const STEPS: f32 = 4.;
function half(x: f32): f32 { return x / STEPS; }
export function hostLift(x: f32): f32 { return half(x) * hostGain; }
export function hostShade(uv: vec2, n: i32): vec3 {
  return vec3(uv, f32(n / 2)) * half(fwidth(uv.x));
}
export function unused(x: f32): f32 { return x; }
`),
  };

  it('gives each stage only what it reaches, after the header, with #line', () => {
    const run = explain(rich);
    expect(run.status).toBe(0);
    const [vertex, fragment] = linked(run.pages[0]!);
    expect(vertex).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;
      #line 1 1
      const float host_STEPS = 4.0;
      uniform float hostGain;
      float host_half(float host_x) {
        return (host_x / host_STEPS);
      }

      float hostLift(float host_x) {
        return (host_half(host_x) * hostGain);
      }
      #line 4 0

      layout(location = 0) in vec2 a_corner;
      out vec2 uv;

      void main() {
        vec2 corner = a_corner;
        float _seq0 = hostLift(corner.x);
        gl_Position = vec4(corner, _seq0, 1.0);
        uv = corner;
      }
      "
    `);
    expect(fragment).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;
      #line 1 1
      const float host_STEPS = 4.0;
      uniform float hostGain;
      float host_half(float host_x) {
        return (host_x / host_STEPS);
      }

      vec3 hostShade(vec2 host_uv, int host_n) {
        return (vec3(host_uv, float((host_n / 2))) * host_half(fwidth(host_uv.x)));
      }
      #line 4 0

      in vec2 uv;
      layout(location = 0) out vec4 _ret;

      void main() {
        vec3 _seq0 = hostShade(uv, 3);
        _ret = vec4((_seq0 * (hostGain * 0.5)), 1.0);
      }
      "
    `);
  });

  it('names the host functions and values of each stage in the report and leaves the counts alone', () => {
    const run = explain(rich);
    const lines = run.out.split('\n').filter((l) => l.includes('from host.shade.ts'));
    expect(lines.map((l) => l.trim())).toEqual([
      'host functions from host.shade.ts: hostLift',
      'host values from host.shade.ts: hostGain',
      'host functions from host.shade.ts: hostShade',
      'host values from host.shade.ts: hostGain',
    ]);
    const without = standIn(['explain', 'a.shade.ts'], { '/p/a.shade.ts': rich['a.shade.ts'] });
    const counted = (text: string) => text.split('\n').filter((l) => /^ {2}(half|vs|fs) /.test(l));
    expect(counted(run.out)).toEqual(counted(without.out));
    const json = explain(rich, '--format', 'json');
    expect(json.out).toContain('"file": "host.shade.ts"');
  });

  it('links the shader of the issue', () => {
    const run = explain({ 'a.shade.ts': LINE, 'host.shade.ts': HOST });
    expect(run.status).toBe(0);
    expect(linked(run.pages[0]!)[0]).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;
      #line 1 1
      vec4 hostProject(vec2 host_position) {
        return vec4((host_position * 0.01), 0.0, 1.0);
      }
      #line 4 0

      layout(location = 0) in vec2 a_corner;
      out vec2 uv;

      void main() {
        vec2 corner = a_corner;
        vec4 _seq0 = hostProject(corner);
        gl_Position = _seq0;
        uv = corner;
      }
      "
    `);
  });

  it('leaves the page alone when no definition is reached', () => {
    const a = shader(`declare function hostShade(uv: vec2, n: i32): vec3;
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(p.x); }
`);
    const run = explain({ 'a.shade.ts': a, 'host.shade.ts': rich['host.shade.ts'] });
    expect(linked(run.pages[0]!).join('')).not.toContain('#line');
    expect(run.out).not.toContain('from host.shade.ts');
  });

  it('takes a stand-in for each name that the host file does not define', () => {
    const run = explain({
      'a.shade.ts': rich['a.shade.ts'],
      'host.shade.ts': shader(`export function hostShade(uv: vec2, standin0: i32): vec3 {
  return vec3(uv, f32(standin0));
}
`),
    });
    expect(run.status).toBe(0);
    const [vertex, fragment] = linked(run.pages[0]!);
    expect(vertex!.split('#line 4 0')[0]).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;
      #line 1 1
      uniform float standin1;
      float hostLift(float standin1_0) { return standin1 + (standin1_0); }
      "
    `);
    expect(fragment!.split('#line 4 0')[0]).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;
      #line 1 1
      uniform float hostGain;
      vec3 hostShade(vec2 host_uv, int host_standin0) {
        return vec3(host_uv, float(host_standin0));
      }
      "
    `);
    const lines = run.out.split('\n').filter((l) => /host functions|host values|stand-ins/.test(l));
    expect(lines).toEqual([
      "    stand-ins for the host: hostLift. The slots hold the stand-in, not the host's code",
      '    host functions from host.shade.ts: hostShade',
      "    stand-ins for the host: hostGain. The slots hold the stand-in, not the host's code",
    ]);
  });

  it('refuses a host file that calls itself', () => {
    const run = explain({
      'a.shade.ts': shader(`declare function hostSum(n: i32): i32;
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f32(hostSum(i32(p.x)))); }
`),
      'host.shade.ts': shader(
        'export function hostSum(n: i32): i32 { return n <= 0 ? 0 : n + hostSum(n - 1); }\n',
      ),
    });
    expect(run.out + run.err).toContain(
      'the host file has a recursive call or a checked cast, which the link cannot hold',
    );
  });
});
