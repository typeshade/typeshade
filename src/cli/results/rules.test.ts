import { describe, expect, it } from 'bun:test';
import { compared, runCommand, savedResults, shader } from '../../testing/results-cli.js';

const said = (before: string, after: string): string => {
  const ran = compared(before, after);
  expect(ran.stderr).toBe('');
  return ran.stdout;
};

const edited = (body: string, from: string, to: string): string => {
  const source = shader(body);
  expect(source).toContain(from);
  return said(source, source.replace(from, to));
};

const records = (body: string) => {
  const saved = JSON.parse(savedResults(shader(body)));
  return saved.files[0].functions as {
    name: string;
    runs: ({ r: unknown[] } | null)[];
  }[];
};

describe('rules 1 to 3 of change 0229: what runs, and with which inputs', () => {
  it('runs a function that no entry calls, and a method of an imported class', () => {
    const files = {
      '/p/lib.shade.ts': shader(`export class Box {
  k: f32;
  twice(): f32 { return this.k * 2.; }
}
`),
    };
    const source = shader(`import { Box } from './lib.shade';
function unused(b: Box): f32 { return b.twice(); }
`);
    const ran = runCommand(['results', '--format', 'json', 'a.shade.ts'], {
      ...files,
      '/p/a.shade.ts': source,
    });
    const names = JSON.parse(ran.stdout).files[0].functions.map((f: { name: string }) => f.name);
    expect(names.sort()).toEqual(['Box.twice', 'unused']);
  });

  it('gives a function the same inputs after the file got a function, a binding and another order', () => {
    const before = shader(`declare const k: uniform<f32>;
function a(x: vec3, n: u32): vec3 { return x * k + f32(n); }
`);
    const after = shader(`declare const other: uniform<vec4>;
declare const k: uniform<f32>;
function added(x: f32): f32 { return x + other.x; }
function a(x: vec3, n: u32): vec3 { return x * k + f32(n); }
`);
    const out = said(before, after);
    expect(out).toContain('   1  the same');
    expect(out).toContain('   1  new');
  });

  it('uses the inputs of --inputs for both runs, and keeps the trial value of what is left out', () => {
    const source = shader(`interface Post { size: vec4; gain: f32; }
declare const post: uniform<Post>;
function half(x: f32): f32 { return x * post.gain; }
function wide(): f32 { return post.size.x; }
@fragment export function blend(position: builtin<"position">): vec4 { return vec4(position.x, post.size.y, 0., 1.); }
`);
    const inputs = JSON.stringify({
      bindings: { post: { size: [1920, 1080, 0.5, 0.25] } },
      invocations: { blend: [{ position: [100.5, 50.5, 0, 1] }] },
      args: { half: [[3]] },
    });
    const files = { '/p/a.shade.ts': source, '/p/i.json': inputs };
    const ran = runCommand(
      ['results', '--format', 'json', '--inputs', 'i.json', 'a.shade.ts'],
      files,
    );
    expect(ran.stderr).toBe('');
    const saved = JSON.parse(ran.stdout);
    const runs = (name: string) =>
      saved.files[0].functions.find((f: { name: string }) => f.name === name).runs;
    expect(new Set(runs('wide').map((r: { r: number[] }) => r.r[0]))).toEqual(new Set([1920]));
    expect(runs('blend')[5].r).toEqual([100.5, 1080, 0, 1]);
    const gains = new Set(runs('half').map((r: { r: number[] }) => r.r[0]));
    expect(gains.size).toBeGreaterThan(30);
    const after = source.replace('return x * post.gain;', 'return x + post.gain;');
    const out = runCommand(['results', '--against', 'before.json', 'a.shade.ts'], {
      '/p/a.shade.ts': after,
      '/p/before.json': ran.stdout,
    }).stdout;
    expect(out).toContain('    x       3\n');
  });

  it('takes a named input, a builtin and a dispatch for an entry', () => {
    const source = shader(`declare const out: storage<array<u32>, "read_write">;
interface V { tint: location<0, f32>; }
@compute([4]) export function main(
  id: builtin<"global_invocation_id">,
  n: builtin<"num_workgroups">,
) { out[0] = id.x + n.x * 100; }
@fragment export function fs(v: V): vec4 { return vec4(v.tint); }
`);
    const ran = runCommand(['results', '--format', 'json', '--inputs', 'i.json', 'a.shade.ts'], {
      '/p/a.shade.ts': source,
      '/p/i.json': JSON.stringify({
        invocations: {
          main: [{ global_invocation_id: [6, 0, 0], dispatch: [5, 1, 1] }],
          fs: [{ inputs: { 'v.tint': 0.25 } }],
        },
      }),
    });
    expect(ran.stderr).toBe('');
    const [main, fs] = JSON.parse(ran.stdout).files[0].functions;
    expect(main.runs[3].w).toEqual({ 'out[0]': 506 });
    expect(fs.runs[3].r).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it('names each input that does not fit, with status 2', () => {
    const source = shader(`declare const k: uniform<vec2>;
function f(x: f32): f32 { return x * k.x; }
@fragment export function fs(position: builtin<"position">): vec4 { return vec4(position.x); }
`);
    const bad = [
      '{"bindings":{"nope":1}}',
      '{"bindings":{"k":[1,2,3]}}',
      '{"args":{"fs":[[1]]}}',
      '{"args":{"f":[[1,2]]}}',
      '{"invocations":{"f":[{}]}}',
      '{"invocations":{"fs":[{"vertex_index":1}]}}',
      '{"other":1}',
      '[1]',
    ].map((inputs) =>
      runCommand(['results', '--inputs', 'i.json', 'a.shade.ts'], {
        '/p/a.shade.ts': source,
        '/p/i.json': inputs,
      }),
    );
    expect(bad.map((r) => r.status)).toEqual(bad.map(() => 2));
    expect(bad.map((r) => r.stderr).join('')).toMatchInlineSnapshot(`
      "typeshade results: --inputs i.json: "bindings": "nope" is no binding of these files.
      typeshade results: --inputs i.json: "bindings".k: expected vec2<f32> as an array of 2 numbers, got [1,2,3].
      typeshade results: --inputs i.json: "args": "fs" is an entry; give it under "invocations".
      typeshade results: --inputs i.json: "args".f: f takes 1 argument in each list.
      typeshade results: --inputs i.json: "invocations": "f" is not an entry; give its arguments under "args".
      typeshade results: --inputs i.json: "invocations".fs: "vertex_index" is not a builtin fs declares.
      typeshade results: --inputs: i.json has the key "other"; it takes bindings, invocations, args.
      typeshade results: --inputs: i.json is no JSON object of inputs.
      "
    `);
  });
});

describe('rule 5 of change 0229: what a result is', () => {
  const BODY = `interface P { a: f32; b: f32; }
declare const out: storage<array<f32>, "read_write">;
declare const img: texture_storage_2d<"rgba8unorm", "write">;
let count: f32 = 0.;
function param(p: P, x: f32) { p.a = x; }
function buffer(i: u32) { out[i % 4] = 1.; }
function texel(x: f32) { textureStore(img, vec2i(0, 0), vec4(x, 0., 0., 1.)); }
function module_(x: f32) { count += x; }
@fragment export function fs(uv: location<0, vec2>): vec4 { if (uv.x > 0.5) { discard; } return vec4(1.); }
`;

  it('compares a written parameter, a buffer, a stored texel, a module variable and discard', () => {
    const source = shader(BODY);
    const after = source
      .replace('p.a = x;', 'p.b = x;')
      .replace('out[i % 4] = 1.;', 'out[i % 4] = 2.;')
      .replace('vec4(x, 0., 0., 1.)', 'vec4(x, 0.5, 0., 1.)')
      .replace('count += x;', 'count -= x;')
      .replace('uv.x > 0.5', 'uv.x > 0.4');
    const out = said(source, after);
    expect(out).toContain('   5  differs');
  });

  it('sees an edit of the initial value of a module variable', () => {
    const out = edited(
      `let k: f32 = 2.;
function f(x: f32): f32 { return x * k; }
`,
      'k: f32 = 2.',
      'k: f32 = 3.',
    );
    expect(out).toContain('   1  differs');
  });

  it('gives each run a fresh workgroup variable and buffer', () => {
    const functions = records(`let seen: workgroup<f32>;
declare const out: storage<array<f32>, "read_write">;
function f(): f32 { seen += 1.; out[0] += 1.; return seen; }
`);
    const firstRuns = functions[0]!.runs.slice(0, 6).map((r) => r!.r[0]);
    expect(new Set(firstRuns)).toEqual(new Set([1]));
  });
});

describe('rule 6 of change 0229: the difference', () => {
  it('gives a percentage for a float, the absolute difference from 0, and another value for the rest', () => {
    const before = shader(`function pct(x: f32): f32 { return 4.; }
function zero(x: f32): f32 { return 0.; }
function int(x: f32): i32 { return 1; }
function flag(x: f32): bool { return true; }
function nan(x: f32): f32 { return 1.; }
`);
    const after = before
      .replace('return 4.;', 'return 5.;')
      .replace('return 0.;', 'return 0.25;')
      .replace('return 1;', 'return 2;')
      .replace('return true;', 'return false;')
      .replace('nan(x: f32): f32 { return 1.; }', 'nan(x: f32): f32 { return sqrt(x - x - 1.); }');
    const out = said(before, after);
    expect(out).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      5 functions, 64 runs each
         5  differs

        function  where         runs that differ  largest difference
        int       a.shade.ts:4          64 of 64       another value
        flag      a.shade.ts:5          64 of 64       another value
        nan       a.shade.ts:6          64 of 64       another value
        zero      a.shade.ts:3          64 of 64         0.25 from 0
        pct       a.shade.ts:2          64 of 64                 25%

        int, the run with the largest difference
          x       0.841213
          before  1
          after   2

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('compares a component with the largest component of its own vector', () => {
    const out = edited(
      `function f(x: f32): vec2 { return vec2(100., 0.); }
`,
      'vec2(100., 0.)',
      'vec2(100., 1.)',
    );
    expect(out).toContain('1%');
    expect(out).not.toContain('from 0');
  });
});

describe('rule 7 of change 0229: stand-ins', () => {
  const BODY = `declare const a: texture_2d<f32>;
declare const b: texture_2d<f32>;
declare const s: sampler;
function read(uv: vec2f): vec4 { return textureSampleLevel(a, s, uv, 0.); }
function slope(x: f32): f32 { return dpdx(x); }
`;

  it('shows a read of another texture as a difference', () => {
    const out = edited(BODY, 'textureSampleLevel(a,', 'textureSampleLevel(b,');
    expect(out).toContain('   1  differs');
  });

  it('gives a small difference for a place that moved by a rounding', () => {
    const out = edited(BODY, 's, uv, 0.)', 's, uv * (1. / 3.) * 3., 0.)');
    expect(out).toMatch(/read +a\.shade\.ts:5 +\d+ of 64 +0\.0*[1-9]%/);
  });

  it('counts the functions with a stand-in apart, a derivative too', () => {
    const out = said(shader(BODY), shader(BODY));
    expect(out).toContain(
      '   2  the same, with stand-ins for textures or derivatives:\n      read, slope',
    );
  });
});

describe('rule 8 of change 0229: what no run reached', () => {
  it('names the line of each branch that no run reached', () => {
    const source = shader(`function f(x: f32, n: u32): f32 {
  if (x > 1e9) {
    return 0.;
  }
  switch (n) {
    case 3000000000:
      return 1.;
    default:
      break;
  }
  const a = x > 1e9 ?
    2. : 3.;
  const b = x > 1e9
    && x < 0.;
  for (let i = 0; i < 0; i++) {
    return 4.;
  }
  if (x < 1e9) {
    return a;
  }
  return 5.;
}
`);
    const ran = runCommand(['results', 'a.shade.ts'], {
      '/p/a.shade.ts': source,
    });
    expect(ran.stdout).toMatchInlineSnapshot(`
      "a.shade.ts

      1 function, 64 runs each
         1  run

        not checked, because no run came here
        a.shade.ts:4, 8, 12, 14, 17, 22  f

      Write the results with --format json before an edit, and compare after it with --against.

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('does not name an argument of select(), which each run evaluates', () => {
    const ran = runCommand(['results', 'a.shade.ts'], {
      '/p/a.shade.ts': shader(`function f(x: f32): f32 { return select(0., 1., x > 1e9); }
`),
    });
    expect(ran.stdout).not.toContain('no run came here');
  });

  it('does not name an argument of select() in a method, and still names an arm of ?: there', () => {
    const lines = (body: string): string =>
      runCommand(['results', 'a.shade.ts'], {
        '/p/a.shade.ts': shader(`class Tone {
  k: f32 = 2.;
  of(x: f32): f32 {
    return ${body};
  }
}
function f(x: f32): f32 { const t = new Tone(); return t.of(x); }
`),
      }).stdout;
    expect(lines('select(0., this.k, x > 1e9)')).not.toContain('no run came here');
    expect(lines('x > 1e9 ? this.k : 0.')).toContain('no run came here\n  a.shade.ts:5  ');
  });
});

describe('rules 9 to 11 of change 0229: what was not checked, and the limits', () => {
  it('lists a barrier, a host function, failed runs and NaN, and never counts them as the same', () => {
    const source = shader(`declare function now(): f32;
declare const out: storage<array<f32>, "read_write">;
function host(): f32 { return now(); }
function waits() { workgroupBarrier(); out[0] = 1.; }
function forever(x: f32): f32 { let s = x; while (s == s) { s += 1.; } return s; }
function nothing(x: f32): f32 { return sqrt(-1. - x * x); }
`);
    const out = said(source, source);
    expect(out).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      4 functions, 64 runs each
         4  not checked

        not checked
        a.shade.ts:4  host     it calls the host function now: give its body with --host
        a.shade.ts:5  waits    it waits at a barrier for the other invocations of its workgroup
        a.shade.ts:6  forever  each of its runs failed: it did not end within 100000 turns of loops and branches
        a.shade.ts:7  nothing  each of its results is NaN

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
    expect(out).not.toContain('the same');
  });

  it('counts a run that fails on one side alone as a difference', () => {
    const out = edited(
      `function f(x: f32): f32 { let s = 0.; for (let i = 0; i < 4; i++) { s += x; } return s; }
`,
      'i < 4',
      'i < 200000',
    );
    expect(out).toContain('the run failed');
    expect(out).toContain('   1  differs');
  });

  it('names a function on one side alone, and does not compare a changed input', () => {
    const before = shader(`interface P { a: f32; b: f32; }
declare const p: uniform<P>;
function gone(x: f32): f32 { return x; }
function param(x: f32): f32 { return x; }
function field(): f32 { return p.a; }
function other(): f32 { return p.b; }
`);
    const after = shader(`interface P { a: vec2; b: f32; }
declare const p: uniform<P>;
function added(x: f32): f32 { return x; }
function param(x: u32): f32 { return f32(x); }
function field(): f32 { return p.a.x; }
function other(): f32 { return p.b; }
`);
    expect(said(before, after)).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      4 functions, 64 runs each
         1  the same
         2  not compared, an input changed
         1  new
         1  gone

        not compared
        a.shade.ts:5  param  its parameters changed
        a.shade.ts:6  field  the type or the name of p.a changed

        new
        a.shade.ts:4  added

        gone
        a.shade.ts:4  gone

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('gives the number of runs when the work of one function is at the limit', () => {
    const source = shader(`function slow(x: f32): f32 {
  let s = x;
  for (let i = 0; i < 50000; i++) { s += 1.; }
  return s;
}
`);
    const out = said(source, source);
    expect(out).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      1 function, 64 runs each
         1  the same

        fewer than 64 runs compared: a run failed on both sides, or one side stopped at the limit of its work
        a.shade.ts:2  slow  20 runs

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });
});
