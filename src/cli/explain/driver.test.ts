import { describe, expect, it } from 'bun:test';
import { LIMIT_MS } from './driver.js';
import { EDGE, standIn } from './driver-fixtures.js';

const SCENE = `"use typeshade";
@vertex
export function vs(@builtin("vertex_index") i: u32): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment
export function fs(p: builtin<"position">): vec4 {
  return vec4(sin(p.x), 0., 0., 1.);
}
`;

const ONLY_FRAGMENTS = `"use typeshade";
@fragment
export function a(p: builtin<"position">): vec4 { return vec4(p.x); }
@fragment
export function b(p: builtin<"position">): vec4 { return vec4(p.y); }
`;

const READS = `"use typeshade";
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
`;

const TWO_VERTICES = `"use typeshade";
@vertex
export function a(): builtin<"position"> { return vec4(0.); }
@vertex
export function b(): builtin<"position"> { return vec4(1.); }
@fragment
export function fs(): vec4 { return vec4(1.); }
`;

const VERTEX_ALONE = `"use typeshade";
@vertex
export function vs(): builtin<"position"> { return vec4(0.); }
`;

const COMPUTE = `"use typeshade";
declare const xs: storage<f32[], "read_write">;
@compute([64])
export function cs(id: builtin<"global_invocation_id">): void { xs[id.x] = 1.; }
`;

const BAD = `"use typeshade";\nexport function f(): f32 { return colr; }\n`;

const ASK = ['explain', '--driver', 'fxc', 'a.shade.ts'];
const JSON_ASK = ['explain', '--driver=fxc', '--format', 'json', 'a.shade.ts'];
const run = (source: string, argv: readonly string[] = ASK, answers = {}) =>
  standIn(argv, { '/p/a.shade.ts': source }, answers);

const driverOf = (out: string) =>
  (JSON.parse(out) as { files: { entries: { driver?: object }[] }[] }).files[0]!.entries.map(
    (e) => e.driver,
  );

describe('explain --driver fxc on a system that cannot run it', () => {
  it('names Windows and exits with 2 before any output', () => {
    const ran = run(SCENE, ASK, { platform: 'linux' });
    expect(ran.status).toBe(2);
    expect(ran.out).toBe('');
    expect(ran.runs).toEqual([]);
    expect(ran.err).toBe(
      "typeshade explain: --driver fxc needs Windows: FXC is Microsoft's compiler, and this " +
        'system is linux. Run it on Windows, or leave out --driver.\n',
    );
  });

  it('names Edge and exits with 2 before any output', () => {
    const ran = run(BAD, ASK, { noEdge: true });
    expect(ran.status).toBe(2);
    expect(ran.out).toBe('');
    expect(ran.err).toContain('needs Microsoft Edge, and msedge.exe is not under');
  });

  it('refuses another driver and the option on another command', () => {
    expect(run(SCENE, ['explain', '--driver', 'dxc', 'a.shade.ts']).err).toContain(
      '--driver takes fxc; got "dxc".',
    );
    expect(run(SCENE, ['explain', 'a.shade.ts', '--driver']).err).toContain('got nothing.');
    expect(run(SCENE, ['check', '--driver', 'fxc', 'a.shade.ts']).err).toBe(
      'typeshade: --driver belongs to typeshade explain.\n',
    );
  });
});

describe('the report with --driver fxc', () => {
  it('gives the link time and the count, with the tool and version of each', () => {
    const ran = run(SCENE);
    expect(ran.status).toBe(0);
    expect(ran.err).toBe('');
    expect(ran.out).toContain(
      `fs, @fragment, line 7

  driver compiler: FXC, linked with the vertex entry "vs"
    link time on this machine      41.8 s   (Edge 159.0.4402.78, NVIDIA GeForce RTX 2080, Direct3D 11)
    instruction slots              14900   (d3dcompiler_47.dll 10.0.28000.2270, ps_5_0)
`,
    );
    expect(ran.temporary).toEqual([]);
    const [version, edge, count] = ran.runs;
    expect(version!.env).toEqual({ TYPESHADE_EDGE: EDGE, PSModulePath: '' });
    expect(edge).toMatchObject({ file: EDGE, limitMs: LIMIT_MS });
    expect(edge!.args).toContain(String.raw`--user-data-dir=\temp\1\profile`);
    expect(count!.env).toEqual({
      TYPESHADE_DLL: EDGE.replace('msedge.exe', '159.0.4402.78/d3dcompiler_47.dll'),
      TYPESHADE_HLSL: '/temp/1/fragment.hlsl',
      TYPESHADE_PROFILE: 'ps_5_0',
      PSModulePath: '',
    });
  });

  it('holds the same in the JSON, in the record of the fragment entry only', () => {
    expect(driverOf(run(SCENE, JSON_ASK).out)).toEqual([
      undefined,
      {
        compiler: 'd3dcompiler_47.dll 10.0.28000.2270, ps_5_0',
        browser: 'Edge 159.0.4402.78',
        renderer: expect.stringContaining('RTX 2080') as unknown as string,
        linkedWith: 'the vertex entry "vs"',
        linkMilliseconds: 41800,
        instructionSlots: 14900,
      },
    ]);
  });

  it('adds only its own lines to the report without it', () => {
    const plain = run(SCENE, ['explain', 'a.shade.ts']);
    expect(plain.runs).toEqual([]);
    expect(plain.out).not.toContain('driver');
    const block = /  driver compiler:.*\n(    .*\n)*\n/g;
    expect(run(SCENE).out.replace(block, '')).toBe(plain.out);
    expect(run(SCENE, ['explain', '--format', 'json', 'a.shade.ts']).out).not.toContain('"driver"');
  });

  it('links each fragment entry of a file alone, with a full-screen vertex shader', () => {
    const ran = run(ONLY_FRAGMENTS);
    expect(ran.out.match(/linked with a full-screen vertex shader/g)).toHaveLength(2);
    expect(ran.pages).toHaveLength(2);
    expect(ran.pages[0]).not.toBe(ran.pages[1]);
  });

  it('says not reported yet for the three cases it does not cover', () => {
    const several = run(TWO_VERTICES);
    expect(several.out).toContain(
      'driver compiler: FXC, not reported yet: a fragment entry in a file with more than one @vertex entry',
    );
    const alone = run(VERTEX_ALONE);
    expect(alone.out).toContain(
      'driver compiler: FXC, not reported yet: a @vertex entry with no @fragment entry in its file',
    );
    const compute = run(COMPUTE);
    expect(compute.out).toContain(
      'driver compiler: FXC, not reported yet: the WebGL2 pass program of a @compute entry',
    );
    for (const ran of [several, alone, compute]) {
      expect(ran.status).toBe(0);
      expect(ran.runs).toEqual([]);
    }
  });

  it('runs nothing for a file with an error, which gives 1', () => {
    const ran = run(BAD);
    expect(ran.status).toBe(1);
    expect(ran.runs).toEqual([]);
  });
});

describe('a driver that gives no answer is a line of the report', () => {
  const lineOf = (answers: object, source = SCENE) => {
    const ran = run(source, ASK, answers);
    expect(ran.status).toBe(0);
    expect(ran.temporary).toEqual([]);
    return ran.out;
  };

  it('names a renderer that is not Direct3D 11 and gives no number', () => {
    const out = lineOf({
      renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader)',
    });
    expect(out).toContain('FXC, no number: FXC did not run: Edge drew with "ANGLE (Google');
    expect(out).not.toContain('instruction slots');
  });

  it('prints no text of the log for a refused link', () => {
    expect(lineOf({ linked: false })).toContain(
      'FXC, no number: the link was refused on this machine; a browser console shows the log',
    );
    expect(lineOf({ linked: false }, READS)).toContain(
      'the entry reads "uv", and the full-screen vertex shader writes only the position. Add a @vertex entry',
    );
  });

  it('gives the passed limit and a silent Edge', () => {
    expect(lineOf({ edge: 'limit' })).toContain('the link passed the limit of 5 minutes');
    expect(lineOf({ edge: 'failed' })).toContain('Edge gave no result.');
    expect(lineOf({ edge: 'not-started' })).toContain(`Edge could not be started from ${EDGE}`);
  });

  it('keeps the link time when the count is not read', () => {
    const cases = [
      [{ outcome: 'failed', stdout: '' }, 'Windows did not let PowerShell load'],
      [{ outcome: 'limit', stdout: '' }, 'the count passed the limit of 5 minutes'],
      [{ outcome: 'ok', stdout: 'version: 1.0.0.0\nrefused\n' }, 'FXC did not compile the HLSL'],
    ] as const;
    for (const [slots, why] of cases) {
      const out = lineOf({ slots });
      expect(out).toContain('link time on this machine      41.8 s');
      expect(out).toContain(`instruction slots              not read: ${why}`);
    }
    const json = run(SCENE, JSON_ASK, {
      slots: { outcome: 'failed', stdout: '' },
    });
    expect(driverOf(json.out)[1]).toMatchObject({
      compiler: null,
      instructionSlots: null,
      linkMilliseconds: 41800,
      notReported: expect.stringContaining('PowerShell') as unknown as string,
    });
  });

  it('says that a policy replaced the profile folder', () => {
    expect(run(SCENE, ASK, { profileUnused: true }).err).toContain('(UserDataDir)');
  });
});
