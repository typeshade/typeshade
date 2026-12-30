import { describe, expect, it } from 'bun:test';
import { shader } from '../../testing/results-cli.js';
import { hosted, results } from '../../testing/host-cli.js';

describe('what typeshade results says of the host (change 0231, rules 7 and 9)', () => {
  it('names each function and value with no definition and --host', () => {
    const run = results(
      {
        'a.shade.ts': shader(`declare function hostA(x: f32): f32;
declare function hostB(x: f32): f32;
declare const hostGain: extern<f32>;
export function one(x: f32): f32 { return hostA(x); }
export function two(x: f32): f32 { return hostA(hostB(x)); }
export function gain(x: f32): f32 { return x * hostGain; }
`),
      },
      'a.shade.ts',
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      'one   it calls the host function hostA: give its body with --host',
    );
    expect(run.stdout).toContain(
      'two   it calls the host functions hostA and hostB: give them with --host',
    );
    expect(run.stdout).toContain('gain  it reads the host value hostGain: give it with --host');
  });

  it('gives no row and no branch of the host file, and a derivative a stand-in', () => {
    const run = hosted(
      `function sign2(x: f32): f32 { if (x > 0.) { return x; } return -x; }
export function hostEdge(x: f32): f32 { return sign2(x) + fwidth(x); }
`,
      `declare function hostEdge(x: f32): f32;
@fragment export function fs(p: location<0, vec2>): location<0, vec4> { return vec4(hostEdge(p.x)); }
`,
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      '1 function, 64 runs each\n   1  run, with stand-ins for textures or derivatives:\n      fs\n',
    );
    expect(run.stdout).not.toContain('sign2');
    expect(run.stdout).not.toContain('no run came here');
  });

  it('counts the loops of the host file in the limit of a run', () => {
    const run = hosted(
      `export function hostSlow(x: f32): f32 {
  let s = x;
  for (let i = 0; i < 2000000; i++) { s += 1.; }
  return s;
}
`,
      `declare function hostSlow(x: f32): f32;
export function g(x: f32): f32 { return hostSlow(x); }
`,
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('1  not checked');
  });

  it('says of a barrier in a host body what it says of one in the shader', () => {
    const run = hosted(
      `function wait(x: f32): f32 { workgroupBarrier(); return x; }
export function hostWait(x: f32): f32 { return wait(x); }
`,
      `declare function hostWait(x: f32): f32;
export function g(x: f32): f32 { return hostWait(x); }
`,
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      'a.shade.ts:3  g  it waits at a barrier for the other invocations of its workgroup\n',
    );
    expect(run.stdout).not.toContain('dispatch(');
  });
});
