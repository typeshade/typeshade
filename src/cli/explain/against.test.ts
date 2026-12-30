import { describe, expect, it } from 'bun:test';
import { runCli, type CliHost } from '../run.js';

type Files = Readonly<Record<string, string>>;

function run(argv: readonly string[], files: Files) {
  const out: string[] = [];
  const err: string[] = [];
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: () => {
      throw new Error('typeshade explain writes no file');
    },
    isSymbolicLink: () => false,
    realPath: (path) => path,
    kind: (path) => (files[path] === undefined ? undefined : 'file'),
    list: () => [],
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
  };
  const status = runCli(argv, host, { version: '9.9.9' });
  return { status, stdout: out.join(''), stderr: err.join('') };
}

const json = (names: readonly string[], files: Files): string =>
  run(['explain', '--format', 'json', ...names], files).stdout;

function against(before: string, after: string) {
  const report = json(['a.shade.ts'], { '/p/a.shade.ts': before });
  return run(['explain', '--against', 'before.json', 'a.shade.ts'], {
    '/p/a.shade.ts': after,
    '/p/before.json': report,
  });
}

const FBM = `"use typeshade";
function hash(p: vec2): f32 { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
function noise(p: vec2): f32 {
  const i = floor(p), f = fract(p);
  const u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
function fbm(p: vec2): f32 {
  let s = 0., a = 0.5, q = p;
  for (let i = 0; i < 6; i++) { s += a * noise(q); q = q * 2.; a *= 0.5; }
  return s;
}
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const h = fbm(uv * 8.), dx = fbm(uv * 8. + vec2(0.01, 0.)) - h, dy = fbm(uv * 8. + vec2(0., 0.01)) - h;
  return vec4(normalize(vec3(dx, dy, 0.02)), 1.);
}
`;

const LOOPS = `"use typeshade";
declare const n: uniform<i32>;
function costly(v: vec3): vec3 { return cos(sin(v)) / (1. + exp(v)); }
function soft(v: vec3): vec3 { let s = v; for (let i = 0; i < n; i++) { s = costly(s); } return s; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(soft(vec3(uv, 1.)), 1.); }
@fragment export function same(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
@fragment export function old(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
`;

const LOOPS_AFTER = `"use typeshade";
declare const n: uniform<i32>;
function cheap(v: vec3): vec3 { return abs(v) * 0.5; }
function soft(v: vec3): vec3 {
  let s = v;
  for (let i = 0; i < 40; i++) { s = cheap(s) + s * f32(i) * sin(s); }
  for (let i = 0; i < n; i++) { s = cheap(s); }
  return s;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(soft(vec3(uv, 1.)), 1.); }
@fragment export function same(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
@fragment export function more(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
`;

const PLAIN = `"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
`;

describe('typeshade explain --against (change 0228)', () => {
  it('prints only the numbers that an edit changed', () => {
    const { status, stdout, stderr } = against(FBM, FBM.replace('i < 6', 'i < 4'));
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      fs, @fragment, line 14

                                        WGSL before  after  change  GLSL before  after  change
        math calls in one run, at most          307    205    -33%          307    205    -33%
        arithmetic in one run, at most          314    212    -32%          314    212    -32%

        loops, WGSL, line  in    turns  at most in one run  math calls in one turn  arithmetic in one turn  in the text
        10                 fbm  6 -> 4            18 -> 12                      17                      17       1 loop

        functions, WGSL  line  at most in one run  math calls  arithmetic  characters
        hash                2            72 -> 48  216 -> 144    72 -> 48         104
        noise               3            18 -> 12    90 -> 60   126 -> 84         361
        fbm                 8                   3           0   111 -> 75         216

      A smaller number is not a shorter time on a GPU: measure both versions there. The compiler can share or merge code, so the numbers of a function can move with no edit to it.

      "
    `);
  });

  it('shows a loop, a function and an entry that came or went, and gives a number with + no percentage', () => {
    expect(against(LOOPS, LOOPS_AFTER).stdout).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      fs, @fragment, line 10

                                                WGSL before  after  change  GLSL before  after  change
        math calls, unknown loops once                   3+    81+                   3+    81+
        arithmetic, unknown loops once                   4+   244+                   4+   244+
        characters in the functions it reaches          289    385    +33%          197    290    +47%

        loops, WGSL, line  in      turns  at most in one run  math calls in one turn  arithmetic in one turn  in the text
        4, before          soft  unknown             unknown                       3                       4       1 loop
        6, after           soft       40                  40                       2                       6       1 loop
        7, after           soft  unknown             unknown                       1                       3       1 loop

        functions, WGSL  line  at most in one run   math calls   arithmetic  characters
        soft                4                   1      0 -> 40   2+ -> 203+  137 -> 235
        cheap               3     none -> unknown  none -> 41+  none -> 41+  none -> 26
        costly                    unknown -> none   3+ -> none   2+ -> none  28 -> none

      new entry: more, @fragment
      entry that is gone: old, @fragment
      no number of WGSL or GLSL changed: same

      + after a number: a loop whose turns are unknown, or a recursion, counts as one turn, so the number is neither a maximum nor a minimum

      A smaller number is not a shorter time on a GPU: measure both versions there. The compiler can share or merge code, so the numbers of a function can move with no edit to it.

      "
    `);
  });

  it('pairs the loops of a function in their order when the lines moved', () => {
    const moved = FBM.replace('function fbm', '\n\nfunction fbm').replace('i < 6', 'i < 5');
    expect(against(FBM, moved).stdout).toMatch(/^ {2}12 +fbm +6 -> 5 /m);
  });

  it('says that no number changed for a report compared with itself', () => {
    const { status, stdout } = against(LOOPS, LOOPS);
    expect(status).toBe(0);
    expect(stdout).toContain('no number of WGSL or GLSL changed: fs, same, old');
    expect(stdout).not.toContain('->');
  });

  it('names a file with no earlier record, and a file that only the earlier report holds', () => {
    const files = { '/p/a.shade.ts': FBM, '/p/b.shade.ts': PLAIN, '/p/c.shade.ts': PLAIN };
    const before = json(['a.shade.ts', 'b.shade.ts'], files);
    const { stdout } = run(['explain', '--against=before.json', 'a.shade.ts', 'c.shade.ts'], {
      ...files,
      '/p/before.json': before,
    });
    expect(stdout).toContain('c.shade.ts: not compared, before.json does not hold it\n');
    expect(stdout).toContain('not compared, only in before.json: b.shade.ts\n');
  });

  it('compares two files of different names when each side holds one', () => {
    const { stdout } = run(['explain', '--against', 'before.json', 'new.shade.ts'], {
      '/p/new.shade.ts': FBM.replace('i < 6', 'i < 4'),
      '/p/before.json': json(['old.shade.ts'], { '/p/old.shade.ts': FBM }),
    });
    expect(stdout).toContain('new.shade.ts, against old.shade.ts in before.json\n');
    expect(stdout).toContain('6 -> 4');
  });

  it('keeps the status 1 of a file with an error, and names the side that had it', () => {
    const wrong = PLAIN.replace('uv, 0.', 'colr, 0.');
    const now = against(PLAIN, wrong);
    expect(now.status).toBe(1);
    expect(now.stdout).toContain(
      'a.shade.ts: not compared, it or a file that it imports has an error now\n',
    );
    const earlier = against(wrong, PLAIN);
    expect(earlier).toEqual({
      status: 0,
      stdout: 'a.shade.ts: not compared, it had an error in before.json\n\n',
      stderr: '',
    });
  });

  const body = (inside: string, above = ''): string => `"use typeshade";
${above}@fragment export function fs(uv: location<0, vec2>): vec4 {
  let s = uv.x;
${inside}
  return vec4(s, 0., 0., 1.);
}
`;
  const SIN = '  for (let i = 0; i < 60; i++) { s = sin(s); }';
  const ADD = '  for (let i = 0; i < 100; i++) { s = s * 0.5 + 1. / (s + 2.); }';

  it('finds no change in two loops that changed places', () => {
    const { stdout } = against(body(`${SIN}\n${ADD}`), body(`${ADD}\n${SIN}`));
    expect(stdout).not.toContain('loops, WGSL');
  });

  it('pairs an outer loop with an outer loop', () => {
    const nested = (turns: number) =>
      body(
        `  for (let i = 0; i < ${String(turns)}; i++) {\n    for (let k = 0; k < 90; k++) { s = sin(s); }\n  }`,
      );
    const { stdout } = against(nested(60), nested(50));
    expect(stdout).toMatch(/^ {2}4 +fs +60 -> 50 +60 -> 50 /m);
    expect(stdout).toMatch(/^ {2}5 +fs +90 +5400 -> 4500 /m);
  });

  it('pairs no loops when it cannot tell which is which', () => {
    const two = (a: number, b: number) =>
      body(
        `  for (let i = 0; i < ${String(a)}; i++) { s = sin(s); }\n  for (let i = 0; i < ${String(b)}; i++) { s = sin(s); }`,
      );
    const { stdout } = against(two(60, 70), two(80, 90));
    expect(stdout).toMatch(/^ {2}4, before +fs +60 /m);
    expect(stdout).toMatch(/^ {2}5, before +fs +70 /m);
    expect(stdout).toMatch(/^ {2}4, after +fs +80 /m);
    expect(stdout).toMatch(/^ {2}5, after +fs +90 /m);
  });

  it('names the function that holds a loop, also after a function inside it', () => {
    const local = (turns: number) =>
      body(`  const f = (x: f32) => sin(x) * x;\n${SIN.replace('60', String(turns))}\n  s = f(s);`);
    expect(against(local(60), local(70)).stdout).toMatch(/^ {2}5 +fs +60 -> 70 /m);
  });

  it('keeps the function that did not change when another of its name is gone', () => {
    const holder = (name: string, inside: string) =>
      `function ${name}(v: f32): f32 { const h = (x: f32): f32 => { let r = x; for (let i = 0; i < 40; i++) { r = ${inside}; } return r; }; return h(v) + h(v * 2.); }\n`;
    const [a, b] = [holder('a', 'sin(r) * r + cos(r)'), holder('b', 'r * 0.5')];
    const { stdout } = against(body('  s = a(s) + b(s);', a + b), body('  s = b(s);', b));
    expect(stdout).toMatch(/^ {2}h +\d+ -> none /m);
    expect(stdout.match(/^ {2}h /gm)).toHaveLength(1);
  });

  it('pairs a function with no name when its line moved', () => {
    const mapped = (gap: string) =>
      body(
        `  const xs: array<f32, 4> = [1., 2., 3., 4.];${gap}\n  const ys = xs.map((x) => sin(x * s) + x);\n  s = ys[0] + ys[3];`,
      );
    const { stdout } = against(mapped(''), mapped('\n\n'));
    expect(stdout).toContain('no number of WGSL or GLSL changed: fs\n');
    expect(against(mapped(''), mapped('').replace('+ x)', '+ x + x)')).stdout).toMatch(
      /^ {2}\(arrow function, line 5\) +5 /m,
    );
  });

  it('says that GLSL changed in another way than the table of WGSL shows', () => {
    const bits = (inside: string) =>
      body(
        `  s = low(s);`,
        `function low(x: f32): f32 { let r = u32(x); for (let i = 0; i < 90; i++) { r = ${inside}; } return f32(r); }\n`,
      );
    expect(against(bits('r + 1'), bits('insertBits(r, 5, 3, 7)')).stdout).toContain(
      '  the loops and the functions changed in another way in GLSL: --format json gives both\n',
    );
  });

  const loopOf = (turns: number | string, inside: string): string =>
    `  for (let i = 0; i < ${String(turns)}; i++) { ${inside} }`;

  it('finds no change in two outer loops with equal inner loops that changed places', () => {
    const outer = (turns: number) => loopOf(turns, `s += 1.; ${loopOf(90, 's = sin(s);')}`);
    const { stdout } = against(
      body(`${outer(60)}\n${outer(100)}`),
      body(`${outer(100)}\n${outer(60)}`),
    );
    expect(stdout).not.toContain('loops, WGSL');
  });

  it('tells two functions of one name and one length apart by their numbers', () => {
    const holder = (name: string, turns: number, call: string) =>
      `function ${name}(v: f32): f32 { const h = (x: f32): f32 => { let r = x; for (let i = 0; i < ${String(turns)}; i++) { r = ${call}(r); } return r; }; return h(v) + h(v * 2.); }\n`;
    const [a, b] = [holder('a', 90, 'sin'), holder('b', 71, 'cos')];
    const { stdout } = against(body('  s = a(s) + b(s);', a + b), body('  s = b(s);', b));
    expect(stdout.match(/^ {2}h /gm)).toHaveLength(1);
    expect(stdout).toMatch(/^ {2}h .*180 -> none/m);
    expect(stdout).toMatch(/^ {2}\d+, before +h +90 /m);
    expect(stdout).not.toMatch(/^ {2}\d+(, after)? +h +/m);
  });

  it('does not take two unknown bounds for one loop', () => {
    const uniform = 'declare const n: uniform<i32>;\n';
    const { stdout } = against(
      body(loopOf('n', 's = sin(s) * 2.;'), uniform),
      body(`${loopOf(100, 's = sin(s) * 2.;')}\n${loopOf('n', 's += 1.;')}`, uniform),
    );
    expect(stdout).toMatch(/^ {2}5 +fs +unknown -> 100 /m);
    expect(stdout).toMatch(/^ {2}6, after +fs +unknown /m);
  });

  it('names the function and the depth of a loop in a recursion and in a generic function', () => {
    const source = `"use typeshade";
function down(n: i32): f32 {
  if (n <= 0) { return 0.; }
  let s = 0.;
  for (let i = 0; i < 60; i++) { s += sin(f32(i)); }
  return s + down(n - 1);
}
function twice<T extends f32 | vec2>(v: T): T {
  let s = v;
  for (let i = 0; i < 70; i++) { s = sin(s); }
  return s;
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(twice(uv), twice(uv.x), down(i32(uv.x)));
}
`;
    const { files } = JSON.parse(json(['a.shade.ts'], { '/p/a.shade.ts': source }));
    const { wgsl } = files[0].entries[0];
    const nameOf = new Map(wgsl.functions.map((f: { id: number; name: string }) => [f.id, f.name]));
    const loops = wgsl.loops.map((l: { line: number; inFunction: number; depth: number }) => [
      l.line,
      nameOf.get(l.inFunction),
      l.depth,
    ]);
    expect(loops.sort()).toEqual(
      expect.arrayContaining([
        [10, 'twice', 1],
        [5, 'down', 1],
      ]),
    );
    expect(loops.every(([, name]: [number, unknown]) => name !== undefined)).toBe(true);
  });

  it('compares no other file in the place of one that had an error', () => {
    const wrong = PLAIN.replace('uv, 0.', 'colr, 0.');
    const earlier = json(['a.shade.ts', 'b.shade.ts'], {
      '/p/a.shade.ts': wrong,
      '/p/b.shade.ts': FBM,
    });
    const files = { '/p/a.shade.ts': PLAIN, '/p/c.shade.ts': PLAIN, '/p/before.json': earlier };
    const { stdout } = run(
      ['explain', '--against', 'before.json', 'a.shade.ts', 'c.shade.ts'],
      files,
    );
    expect(stdout).toBe(
      'a.shade.ts: not compared, it had an error in before.json\n\n' +
        'c.shade.ts: not compared, before.json has no record of it, and it has errors of a.shade.ts\n\n' +
        'not compared, only in before.json: b.shade.ts\n\n',
    );
    const alone = run(['explain', '--against', 'before.json', 'a.shade.ts'], files).stdout;
    expect(alone).toStartWith('a.shade.ts: not compared, it had an error in before.json\n');
    expect(against(wrong, wrong).stdout).toStartWith(
      'a.shade.ts: not compared, it or a file that it imports has an error now\n',
    );
  });

  const LIB = (turns: number) =>
    `"use typeshade";\nexport function blur(x: f32): f32 { let r = x; for (let i = 0; i < ${String(turns)}; i++) { r = sin(r); } return r; }\n`;
  const MAIN = body('  s = blur(s);', 'import { blur } from "./lib.shade.ts";\n');

  it('pairs the functions of an import when the two shaders stand in two directories', () => {
    const files = {
      '/p/v1/main.shade.ts': MAIN,
      '/p/v1/lib.shade.ts': LIB(70),
      '/p/v2/main.shade.ts': MAIN,
      '/p/v2/lib.shade.ts': LIB(70),
    };
    const report = json(['v1/main.shade.ts'], files);
    const compare = (more: Files) =>
      run(['explain', '--against', 'b.json', 'v2/main.shade.ts'], {
        ...files,
        ...more,
        '/p/b.json': report,
      }).stdout;
    expect(compare({})).toContain('no number of WGSL or GLSL changed: fs\n');
    expect(compare({ '/p/v2/lib.shade.ts': LIB(80) })).toMatch(
      /^ {2}2 of v2\/lib\.shade\.ts +blur +70 -> 80 /m,
    );
  });

  it('tells a function of the file from one of its name in an import', () => {
    const lib = LIB(70)
      .replace('blur', 'other')
      .replace(
        '{ let',
        '{ const h = (v: f32): f32 => { let q = v; for (let k = 0; k < 90; k++) { q = cos(q); } return q; }; let',
      )
      .replace('sin(r)', 'h(r)');
    const main = (turns: number) =>
      body(
        '  s = h(s) + other(s);',
        `import { other } from "./lib.shade.ts";\nfunction h(v: f32): f32 { let q = v; for (let k = 0; k < ${String(turns)}; k++) { q = cos(q); } return q; }\n`,
      );
    const files = { '/p/a.shade.ts': main(90), '/p/lib.shade.ts': lib };
    const { stdout } = run(['explain', '--against', 'b.json', 'a.shade.ts'], {
      ...files,
      '/p/a.shade.ts': main(80),
      '/p/b.json': json(['a.shade.ts'], files),
    });
    expect(stdout.match(/^ {2}h /gm)).toHaveLength(1);
    expect(stdout).toMatch(/^ {2}3 +h +90 -> 80 /m);
  });

  it('keeps the ids of the functions in the order of their rows', () => {
    const two = body(
      '  s = few(s) + many(s);',
      'function few(x: f32): f32 { return sin(x) * cos(x) + exp(x) * tan(x) + sqrt(abs(x)); }\nfunction many(x: f32): f32 { let r = x; for (let i = 0; i < 99; i++) { r = sin(r); } return r; }\n',
    );
    const { functions } = JSON.parse(json(['a.shade.ts'], { '/p/a.shade.ts': two })).files[0]
      .entries[0].wgsl;
    const others = functions.map((f: { id: number }) => f.id).filter((id: number) => id !== 1);
    expect(others).toEqual([2, 3]);
  });

  it('compares two files of different names only when each side holds one', () => {
    const { stdout } = run(['explain', '--against', 'b.json', 'x.shade.ts', 'y.shade.ts'], {
      '/p/x.shade.ts': PLAIN,
      '/p/y.shade.ts': PLAIN,
      '/p/b.json': json(['a.shade.ts'], { '/p/a.shade.ts': PLAIN }),
    });
    expect(stdout).not.toContain('against');
  });

  it('pairs no entry with an entry of another stage', () => {
    const vertex =
      '"use typeshade";\n@vertex export function e(): builtin<"position"> { return vec4(0.); }\n';
    const { stdout } = against(vertex, PLAIN.replace('function fs', 'function e'));
    expect(stdout).toContain('new entry: e, @fragment\nentry that is gone: e, @vertex\n');
  });

  it('pairs loops that kept their turns when their bodies changed', () => {
    const two = (call: string) =>
      body(`${loopOf(60, `s = ${call}(s);`)}\n${loopOf(70, `s = ${call}(s) * 2.;`)}`);
    const { stdout } = against(two('sin'), two('abs'));
    expect(stdout).not.toMatch(/, (before|after) +fs/);
    const three = against(two('s * sin'), two('s * s * sin')).stdout;
    expect(three).toMatch(/^ {2}4 +fs +60 +60 +1 +3 -> 4 /m);
    expect(three).toMatch(/^ {2}5 +fs +70 +70 +1 +4 -> 5 /m);
  });

  it('pairs equal inner loops when the turns of the outer loop changed', () => {
    const outer = (turns: number) =>
      body(loopOf(turns, `s += 1.; ${loopOf(90, 's = sin(s);')} ${loopOf(90, 's = sin(s);')}`));
    const { stdout } = against(outer(60), outer(50));
    expect(stdout).not.toMatch(/, (before|after) +fs/);
    expect(stdout.match(/ 5400 -> 4500 /g)).toHaveLength(2);
  });

  it('compares the texture reads, and gives no percentage of 0', () => {
    const textures = 'declare const t: texture_2d<f32>;\ndeclare const m: sampler;\n';
    const { stdout } = against(
      body('  s = s + 1.;', textures),
      body('  s = sin(s) + textureSample(t, m, uv).x;', textures),
    );
    expect(stdout).toMatch(/texture reads in one run, at least +0 +1 +0 +1$/m);
    expect(stdout).toMatch(/texture reads in one run, at most +0 +1 +0 +1$/m);
    expect(stdout).toMatch(/math calls in one run, at most +0 +1 +0 +1$/m);
  });

  it('shows a target that both sides refuse in an entry that changed', () => {
    const noGlsl = (value: string) =>
      body(`  s = ${value};`, 'declare const scale: uniform<array<array<vec4, 2>, 2>>;\n').replace(
        'vec4(s, 0., 0., 1.)',
        'scale[0][0] * s',
      );
    expect(against(noGlsl('s + 1.'), noGlsl('sin(s)')).stdout).toMatch(
      /^ {2}GLSL, before and after: refused \(/m,
    );
  });

  it('says that GLSL did not change when only WGSL did', () => {
    const report = JSON.parse(json(['a.shade.ts'], { '/p/a.shade.ts': body(SIN) }));
    report.files[0].entries[0].wgsl.loops[0].atMostInOneRun = 61;
    const { stdout } = run(['explain', '--against', 'b.json', 'a.shade.ts'], {
      '/p/a.shade.ts': body(SIN),
      '/p/b.json': JSON.stringify(report),
    });
    expect(stdout).toContain('  the loops and the functions did not change in GLSL\n');
  });

  it('never rounds a change to 0% or to all of it', () => {
    const change = (a: number, b: number) =>
      against(body(loopOf(a, 's = sin(s);')), body(loopOf(b, 's = sin(s);'))).stdout;
    expect(change(9999, 9998)).toMatch(/math calls in one run, at most +9999 +9998 +-<0\.1% /);
    expect(change(9999, 9)).toMatch(/math calls in one run, at most +9999 +9 +-99\.9% /);
  });

  it('says not comparable when a bound became unknown', () => {
    const uniform = 'declare const n: uniform<i32>;\n';
    const { stdout } = against(body(SIN, uniform), body(SIN.replace('60', 'n'), uniform));
    expect(stdout).toMatch(/math calls, unknown loops once +60 +1\+ +not comparable/);
  });

  it('names a target that it did not compare', () => {
    const noGlsl = `"use typeshade";
declare const scale: uniform<array<array<vec4, 2>, 2>>;
@fragment
export function a(): vec4 { return scale[0][0]; }
`;
    expect(against(noGlsl, noGlsl).stdout).toContain(
      'no number of WGSL or GLSL changed: a (GLSL not compared)\n',
    );
    const both = noGlsl.replace('scale[0][0]', 'vec4(1.)');
    expect(against(noGlsl, both).stdout).toMatch(
      /^ {2}GLSL, before: refused .*; after: a program$/m,
    );
  });

  it('says that another version of the compiler can be the cause', () => {
    const files = { '/p/a.shade.ts': PLAIN };
    const report = json(['a.shade.ts'], files).replace(
      '"typeshade": "9.9.9"',
      '"typeshade": "9.9.8"',
    );
    const { stdout } = run(['explain', '--against', 'b.json', 'a.shade.ts'], {
      ...files,
      '/p/b.json': `\ufeff${report}`,
    });
    expect(stdout).toContain(
      'b.json is of typeshade 9.9.8, and this is 9.9.9: the compiler can be the cause of a change\n',
    );
  });

  it('refuses a file that is no report it can compare, with status 2', () => {
    const good = JSON.parse(json(['a.shade.ts'], { '/p/a.shade.ts': PLAIN }));
    const older = structuredClone(good);
    delete older.files[0].entries[0].wgsl.operations;
    const said = (text: string | undefined) => {
      const files = { '/p/a.shade.ts': PLAIN, ...(text !== undefined && { '/p/b.json': text }) };
      const { status, stdout, stderr } = run(
        ['explain', '--against', 'b.json', 'a.shade.ts'],
        files,
      );
      expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
      return stderr;
    };
    expect(said(undefined)).toBe('typeshade explain: --against: cannot read b.json.\n');
    const none =
      'typeshade explain: --against: b.json is no report. Write one with typeshade explain --format json.\n';
    for (const text of ['{', '[]', 'null', '{"version":1}', '{"version":1,"files":[]}'])
      expect(said(text)).toBe(none);
    expect(said(JSON.stringify({ ...good, version: 2 }))).toBe(
      'typeshade explain: --against: b.json has version 2 of the report, and this command reads version 1. Write it again with this command.\n',
    );
    for (const partial of [older, { ...good, files: [{ file: 'x', entries: [{ name: 'fs' }] }] }])
      expect(said(JSON.stringify(partial))).toBe(
        'typeshade explain: --against: b.json lacks a value that the comparison needs. Write it again with this command.\n',
      );
    expect(said([...JSON.stringify(good)].join('\0'))).toMatch(
      /b\.json is not UTF-8\..*PowerShell/,
    );
  });

  it('refuses --format json, --driver, another command and a missing path, with status 2', () => {
    const files = { '/p/a.shade.ts': PLAIN, '/p/b.json': '{}' };
    const text =
      'typeshade explain: --against prints text, with no --format json and no --driver.\n';
    for (const more of [
      ['--format', 'json'],
      ['--driver', 'fxc'],
    ])
      expect(run(['explain', '--against', 'b.json', ...more, 'a.shade.ts'], files)).toEqual({
        status: 2,
        stdout: '',
        stderr: text,
      });
    expect(run(['check', '--against', 'b.json', 'a.shade.ts'], files)).toEqual({
      status: 2,
      stdout: '',
      stderr: 'typeshade: --against belongs to typeshade explain and typeshade results.\n',
    });
    expect(run(['explain', 'a.shade.ts', '--against'], files)).toMatchObject({ status: 2 });
  });
});
