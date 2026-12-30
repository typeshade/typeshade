import { describe, expect, it } from 'bun:test';
import { EDGE, programsIn, standIn } from './driver-fixtures.js';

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
export function fs(p: builtin<"position">, uv: location<0, vec2>): vec4 { return vec4(uv, p.x, 1.); }
`;

const ONE_REFUSED = `"use typeshade";
declare const t: texture_multisampled_2d<f32>;
@fragment
export function good(p: builtin<"position">): vec4 { return vec4(p.x); }
@fragment
export function bad(p: builtin<"position">): vec4 { return textureLoad(t, vec2i(p.xy), 0); }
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
        'system is Linux. Run it on Windows, or leave out --driver.\n',
    );
  });

  it('names macOS', () => {
    expect(run(SCENE, ASK, { platform: 'darwin' }).err).toContain('this system is macOS.');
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
    expect(ran.err).toBe(
      `typeshade explain: starting Edge once for 1 program
typeshade explain: counting the instructions of "vs" (1 of 2)
typeshade explain: counting the instructions of "fs" (2 of 2)
`,
    );
    expect(ran.out).toContain(
      `vs, @vertex, line 3

  driver compiler: FXC, linked with the fragment entry "fs"
    instruction slots              620   (d3dcompiler_47.dll 10.0.28000.2270, vs_5_0)

`,
    );
    expect(ran.out).toContain(
      `fs, @fragment, line 7

  driver compiler: FXC, linked with the vertex entry "vs"
    link time on this machine      41.8 s   (Edge 159.0.4402.78, NVIDIA GeForce RTX 2080, Direct3D 11)
    instruction slots              14900   (d3dcompiler_47.dll 10.0.28000.2270, ps_5_0)
`,
    );
    expect(ran.temporary).toEqual([]);
    const [version, edge, vertex, count] = ran.runs;
    expect(version!.env).toStrictEqual({ TYPESHADE_BROWSER: EDGE, PSModulePath: undefined });
    expect(edge).toMatchObject({ file: EDGE, limitMs: 300_000 });
    expect(count!.limitMs).toBe(300_000);
    expect(vertex!.env).toMatchObject({
      TYPESHADE_HLSL: '/temp/2/vertex.hlsl',
      TYPESHADE_PROFILE: 'vs_5_0',
    });
    expect(edge!.args).toEqual([
      '--headless',
      '--no-first-run',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-gpu-shader-disk-cache',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--disable-gpu-watchdog',
      '--do-not-de-elevate',
      String.raw`--user-data-dir=\temp\1\profile`,
      '--dump-dom',
      'file:///temp/1/link.html',
    ]);
    expect(count!.env).toEqual({
      TYPESHADE_DLL: EDGE.replace('msedge.exe', '159.0.4402.78/d3dcompiler_47.dll'),
      TYPESHADE_HLSL: '/temp/3/fragment.hlsl',
      TYPESHADE_PROFILE: 'ps_5_0',
      TYPESHADE_FLAGS: '49152',
      PSModulePath: undefined,
    });
  });

  it('holds the same in the JSON, in the record of both entries', () => {
    expect(driverOf(run(SCENE, JSON_ASK).out)).toEqual([
      {
        compiler: 'd3dcompiler_47.dll 10.0.28000.2270, vs_5_0',
        browser: 'Edge 159.0.4402.78',
        renderer: expect.stringContaining('RTX 2080') as unknown as string,
        linkedWith: 'the fragment entry "fs"',
        linkMilliseconds: 41800,
        instructionSlots: 620,
      },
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

  it('counts the HLSL of each stage, and not one of them twice', () => {
    expect(run(SCENE).hlsl.map((text) => text.split('\n')[1])).toEqual([
      '// vertex 0',
      '// fragment 0',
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
    expect(ran.pages).toHaveLength(1);
    const [first, second] = programsIn(ran.pages[0]!);
    expect(first!.vertex).toBe(second!.vertex);
    expect(first!.fragment).not.toBe(second!.fragment);
  });

  it('tells each launch that the sign-in with a blank password was already tried', () => {
    const launch = (n: number) => (n === 1 ? { outcome: 'limit' as const } : {});
    const { seeds } = run(ONLY_FRAGMENTS, ASK, { launch });
    expect(seeds).toHaveLength(3);
    for (const seed of seeds)
      expect(JSON.parse(seed!)).toEqual({
        password_manager: {
          os_password_blank: false,
          os_password_last_changed: '9223372036854775807',
        },
      });
  });

  it('keeps the numbers of an entry beside one that GLSL cannot hold', () => {
    const ran = run(ONE_REFUSED);
    expect(ran.status).toBe(0);
    expect(ran.out).toMatch(/good, @fragment.*\n\n  driver compiler: FXC, linked with/);
    expect(ran.out).toMatch(
      /bad, @fragment.*\n\n  driver compiler: FXC, no number: GLSL cannot hold this entry\n/,
    );
    expect(ran.pages).toHaveLength(1);
    const [good, bad] = driverOf(run(ONE_REFUSED, JSON_ASK).out);
    expect(good).toMatchObject({ instructionSlots: 14900 });
    expect(bad).toEqual({
      notReported: expect.stringMatching(
        /^GLSL cannot hold this entry: .*msaaTextureLoad/,
      ) as unknown as string,
    });
  });

  it('says not reported yet for a compute entry, and starts nothing', () => {
    const compute = run(COMPUTE);
    expect(compute.out).toContain(
      'driver compiler: FXC, not reported yet: the WebGL2 pass program of a @compute entry',
    );
    expect(compute.status).toBe(0);
    expect(compute.runs).toEqual([]);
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

  it('separates three answers, and prints the log of each', () => {
    const answers = [
      ['vertex', 'the vertex shader did not compile in the browser'],
      ['fragment', 'the fragment shader did not compile in the browser'],
      ['program', 'the link was refused on this machine'],
    ] as const;
    for (const [part, why] of answers) {
      const logs = { [part]: "ERROR: 0:10: '_ts_ret_4' : \u001b[2Jundeclared\n" };
      const lines = `  driver compiler: FXC, no number: ${why}
    log of the driver, with the lines and names of the emitted GLSL:
      ERROR: 0:10: '_ts_ret_4' : \\u{1b}[2Jundeclared

`;
      expect(lineOf({ logs }).split(lines)).toHaveLength(3);
      const json = run(SCENE, JSON_ASK, { logs }).out;
      expect(driverOf(json)[1]).toEqual({
        notReported: why,
        log: "ERROR: 0:10: '_ts_ret_4' : \u001b[2Jundeclared\n",
        linkedWith: 'the vertex entry "vs"',
      });
    }
  });

  it('holds the whole log in the JSON', () => {
    const log = `</script>${'x'.repeat(400)}\u202e\n`.repeat(1000);
    const json = run(SCENE, JSON_ASK, { logs: { program: log } }).out;
    expect((driverOf(json)[1] as { log: string }).log).toBe(log);
    expect(json).not.toContain('\u202e');
  });

  it('gives the log of its own shader when neither compiles', () => {
    const logs = { vertex: 'V is wrong', fragment: 'F is wrong' };
    const [vertex, fragment] = driverOf(run(SCENE, JSON_ASK, { logs }).out);
    expect(vertex).toMatchObject({ log: 'V is wrong' });
    expect(fragment).toMatchObject({ log: 'F is wrong' });
  });

  it('names the inputs that a full-screen vertex shader does not write', () => {
    expect(lineOf({ logs: { program: 'varying uv' } }, READS)).toContain(
      'The entry takes "uv", and the full-screen vertex shader writes only the position. If that',
    );
  });

  it('does not call a lost graphics process a refusal, nor blame the inputs', () => {
    const out = lineOf({ launch: () => ({ lostAt: 0 }) }, READS);
    expect(out).toContain("FXC, no number: Edge's graphics process stopped during the link\n");
    expect(out).not.toContain('full-screen');
  });

  it('gives a reason when the command itself fails to ask', () => {
    expect(lineOf({ noTemporary: true })).toContain(
      'FXC, no number: the command could not ask FXC: ENOSPC: no space left on device',
    );
  });

  it('gives a missing context, and a reason of two lines in one', () => {
    expect(lineOf({ renderer: '' })).toContain('FXC, no number: Edge gave no WebGL2 context');
    expect(lineOf({ renderer: 'Soft\nWare' })).toContain('Edge drew with "Soft Ware", which');
  });

  it('gives the passed limit and a silent Edge', () => {
    expect(lineOf({ edge: 'limit' })).toContain('the link passed the limit of 5 minutes');
    expect(lineOf({ edge: 'failed' })).toContain('Edge gave no result.');
    expect(lineOf({ edge: 'not-started' })).toContain(`Edge could not be started from ${EDGE}`);
  });

  it('keeps the link time when the count is not read', () => {
    const cases = [
      [{ outcome: 'failed', stdout: '' }, 'PowerShell gave no count; Windows may forbid it'],
      [{ outcome: 'ok', stdout: 'Approximately 3 instruction slots used' }, 'PowerShell gave no'],
      [{ outcome: 'not-started', stdout: '' }, 'Windows PowerShell could not be started'],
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

  it('gives the link time when Edge gave no HLSL', () => {
    const out = lineOf({ translated: '' });
    expect(out).toContain('not read: Edge gave no HLSL for the fragment shader');
    expect(out).toContain('not read: Edge gave no HLSL for the vertex shader');
  });

  it('says once that a policy replaced the profile folder', () => {
    const ran = run(ONLY_FRAGMENTS, ASK, { profileUnused: true });
    expect(ran.err.match(/\(UserDataDir\)/g)).toHaveLength(1);
    expect(ran.err.match(/of "[ab]" \(\d of \d\)/g)).toEqual([
      'of "a" (1 of 2)',
      'of "b" (2 of 2)',
    ]);
  });

  it('says that the temporary folder stays, and keeps the report', () => {
    for (const remove of ['leaves', 'throws'] as const) {
      const ran = run(SCENE, ASK, { remove });
      expect(ran.status).toBe(0);
      expect(ran.err).toContain(
        'could not remove the temporary folder /temp/1. Delete it by hand.',
      );
      expect(ran.out).toContain('instruction slots              14900');
    }
  });
});

describe('what a run of Windows can give', () => {
  it('compiles for the pixel shader profile of the renderer', () => {
    const renderer = 'ANGLE (Intel, Intel HD Direct3D11 vs_4_1 ps_4_1, D3D11)';
    const ran = run(SCENE, ASK, { renderer });
    expect(ran.runs.at(-1)!.env).toMatchObject({ TYPESHADE_PROFILE: 'ps_4_1' });
    expect(ran.out).toContain(', ps_4_1)');
  });

  it('gives no version of Edge that PowerShell did not give', () => {
    const ran = run(SCENE, ASK, { version: 'no version here' });
    expect(ran.out).toContain('(msedge.exe, NVIDIA GeForce RTX 2080, Direct3D 11)');
    expect(driverOf(run(SCENE, JSON_ASK, { version: '' }).out)[1]).toMatchObject({
      browser: 'msedge.exe',
    });
  });

  it('takes the DLL of the running version, and not of the newest folder', () => {
    const dll = (version: string) =>
      run(SCENE, ASK, { version }).runs.at(-1)!.env!['TYPESHADE_DLL'];
    expect(dll('159.0.4402.78')).toContain('/159.0.4402.78/');
    expect(dll('158.0.1.2')).toBe('C:/Windows/System32/d3dcompiler_47.dll');
    expect(dll('no version here')).toContain('/160.0.0.1/');
  });

  it('writes the HLSL of an answer with CRLF as it is', () => {
    const translated =
      '// COMPILER INPUT HLSL BEGIN\r\nfloat4 a;\r\n// COMPILER INPUT HLSL END\r\n';
    expect(run(SCENE, ASK, { translated }).hlsl).toEqual([
      '#define ANGLE_ENABLE_LOOP_FLATTEN 1\nfloat4 a;\r\n',
      '#define ANGLE_ENABLE_LOOP_FLATTEN 1\nfloat4 a;\r\n',
    ]);
  });
});
