import { describe, expect, it } from 'bun:test';
import { compared, runCommand, savedResults, shader } from '../../testing/results-cli.js';

const BASE = shader(`declare const gain: uniform<f32>;
function toYCoCg(c: vec3): vec3 {
  return vec3(c.r * 0.25 + c.g * 0.5 + c.b * 0.25, c.r * 0.5 - c.b * 0.5, c.g * 0.5 - c.r * 0.25 - c.b * 0.25);
}
function curve(x: f32): f32 {
  return x * 0.3 + x * 0.7;
}
function lit(x: f32): f32 {
  return curve(x) * gain;
}
`);

const REFACTORED = BASE.replace(
  'return curve(x) * gain;',
  'const y = curve(x);\n  return y * gain;',
);

const WRONG = BASE.replace('c.r * 0.25 + c.g', 'c.r * 0.5 + c.g');

const ROUNDED = BASE.replace('return x * 0.3 + x * 0.7;', 'return x * (0.3 + 0.7);');

describe('typeshade results --against (change 0229)', () => {
  it('says that all is the same after an edit that keeps each result', () => {
    const { status, stdout, stderr } = compared(BASE, REFACTORED);
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      3 functions, 64 runs each
         3  the same

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('names the function, the inputs and both results after a wrong edit', () => {
    const { status, stdout, stderr } = compared(BASE, WRONG);
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      3 functions, 64 runs each
         2  the same
         1  differs

        function  where         runs that differ  largest difference
        toYCoCg   a.shade.ts:3          62 of 64                 55%

        toYCoCg, the run with the largest difference
          c       vec3(0.938769, 0.284769, 0.18737)
          before  vec3(0.423919, 0.3757, -0.13915)
          after   vec3(0.658612, 0.3757, -0.13915)

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('gives the size of a difference of rounding and never calls it harmless', () => {
    const { stdout } = compared(BASE, ROUNDED);
    expect(stdout).toMatchInlineSnapshot(`
      "a.shade.ts, against before.json

      3 functions, 64 runs each
         1  the same
         2  differs

        function  where         runs that differ  largest difference
        lit       a.shade.ts:9           4 of 64            0.00001%
        curve     a.shade.ts:6           4 of 64           0.000008%

        lit, the run with the largest difference
          x       0.895075
          before  2.118130683898926
          after   2.1181304454803467

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
    expect(stdout).not.toContain('harmless');
  });

  it('prints a short summary without --against', () => {
    const { status, stdout } = runCommand(['results', 'a.shade.ts'], {
      '/p/a.shade.ts': BASE,
    });
    expect(status).toBe(0);
    expect(stdout).toMatchInlineSnapshot(`
      "a.shade.ts

      3 functions, 64 runs each
         3  run

      Write the results with --format json before an edit, and compare after it with --against.

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });
});

describe('the saved file of typeshade results (rules 1, 2, 11 and 13 of change 0228)', () => {
  const run = (saved: string) =>
    runCommand(['results', '--against', 'before.json', 'a.shade.ts'], {
      '/p/a.shade.ts': BASE,
      '/p/before.json': saved,
    });

  it('reads a file with a byte order mark as without one', () => {
    const saved = savedResults(BASE);
    expect(run(`\uFEFF${saved}`).stdout).toBe(run(saved).stdout);
  });

  it('names the reason of each file that it cannot use, with status 2', () => {
    const saved = savedResults(BASE);
    const said = [
      '{',
      '{"version":1,"files":[]}',
      saved.replace('"version":1', '"version":2'),
      saved.replace('"runs":', '"ran":'),
      [...saved].join('\0'),
    ].map((text) => run(text));
    expect(said.map((r) => r.status)).toEqual([2, 2, 2, 2, 2]);
    expect(said.map((r) => r.stderr).join('')).toMatchInlineSnapshot(`
      "typeshade results: --against: before.json is no saved results. Write them with typeshade results --format json.
      typeshade results: --against: before.json is no saved results. Write them with typeshade results --format json.
      typeshade results: --against: before.json has version 2 of the results, and this command reads version 1. Write it again with this command.
      typeshade results: --against: before.json lacks a value that the comparison needs. Write it again with this command.
      typeshade results: --against: before.json is not UTF-8. The ">" of Windows PowerShell 5.1 writes UTF-16: write the results in cmd or PowerShell 7, or with | Out-File -Encoding utf8 before.json.
      "
    `);
    expect(
      runCommand(['results', '--against', 'none.json', 'a.shade.ts'], {
        '/p/a.shade.ts': BASE,
      }),
    ).toMatchObject({ status: 2, stdout: '' });
  });

  it('refuses a call that the command does not take', () => {
    const files = {
      '/p/a.shade.ts': BASE,
      '/p/i.json': '{}',
      '/p/before.json': '',
    };
    const said = [
      ['results'],
      ['results', '--against', 'before.json', '--format', 'json', 'a.shade.ts'],
      ['results', '--against', 'before.json', '--inputs', 'i.json', 'a.shade.ts'],
      ['results', '--check', 'a.shade.ts'],
      ['explain', '--inputs', 'i.json', 'a.shade.ts'],
      ['check', '--against', 'before.json', 'a.shade.ts'],
    ].map((argv) => runCommand(argv, files));
    expect(said.map((r) => r.status)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(said.map((r) => r.stderr).join('')).toMatchInlineSnapshot(`
      "typeshade results: name at least one file or directory.
      typeshade results: --against prints text, with no --format json.
      typeshade results: --against takes the inputs of the saved results, with no --inputs.
      typeshade results: use paths and optional --format <text|json>, --against and --inputs.
      typeshade: --inputs belongs to typeshade results.
      typeshade: --against belongs to typeshade explain and typeshade results.
      "
    `);
  });

  it('has status 1 when a file has an error, and compares the others', () => {
    const bad = shader('function f(): f32 { return true; }\n');
    const { status, stdout } = runCommand(
      ['results', '--against', 'before.json', 'a.shade.ts', 'b.shade.ts'],
      {
        '/p/a.shade.ts': BASE,
        '/p/b.shade.ts': bad,
        '/p/before.json': savedResults(BASE),
      },
    );
    expect(status).toBe(1);
    expect(stdout).toContain(
      'b.shade.ts: not compared, it or a file that it imports has an error now',
    );
    expect(stdout).toContain('3  the same');
  });

  it('compares each file with its own record when two files share their names', () => {
    const other = BASE.replace('x * 0.3 + x * 0.7', 'x * 2.');
    const files = { '/p/a.shade.ts': BASE, '/p/b.shade.ts': other };
    const saved = runCommand(
      ['results', '--format', 'json', 'a.shade.ts', 'b.shade.ts'],
      files,
    ).stdout;
    const { stdout } = runCommand(
      ['results', '--against', 'before.json', 'a.shade.ts', 'b.shade.ts'],
      { ...files, '/p/before.json': saved },
    );
    expect(stdout.match(/3 {2}the same/g)).toHaveLength(2);
    expect(stdout).not.toContain('differs');
  });

  it('says that the compiler can be the cause when the versions differ', () => {
    const files = { '/p/a.shade.ts': BASE };
    const saved = runCommand(['results', '--format', 'json', 'a.shade.ts'], files, '1.0.0').stdout;
    const { stdout } = runCommand(['results', '--against', 'before.json', 'a.shade.ts'], {
      ...files,
      '/p/before.json': saved,
    });
    expect(stdout).toContain(
      'before.json is of typeshade 1.0.0, and this is 9.9.9: the compiler can be the cause of a change',
    );
  });
});
