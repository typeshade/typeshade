import { describe, expect, it } from 'bun:test';
import { HOST, LINE, at, results } from '../../testing/host-cli.js';
import { runCommand } from '../../testing/results-cli.js';

const FILES = { 'line.shade.ts': LINE, 'host.shade.ts': HOST };
const EDITED = LINE.replace('hostProject(corner)', 'hostProject(corner * 1.5)');

const saved = results(FILES, '--host', 'host.shade.ts', '--format', 'json', 'line.shade.ts').stdout;

const against = (files: Readonly<Record<string, string>>, ...more: readonly string[]) =>
  runCommand(
    ['results', '--against', 'before.json', ...more, 'line.shade.ts'],
    at({ ...files, 'before.json': saved }),
  );

describe('the issue of change 0231 with its host function given (rules 2 and 8)', () => {
  it('runs vs before the edit', () => {
    const run = results(FILES, '--host', 'host.shade.ts', 'line.shade.ts');
    expect({ status: run.status, stderr: run.stderr }).toEqual({ status: 0, stderr: '' });
    expect(run.stdout).toMatchInlineSnapshot(`
      "line.shade.ts
      host functions from host.shade.ts: hostProject

      2 functions, 64 runs each
         2  run

      Write the results with --format json before an edit, and compare after it with --against.

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('names vs, the inputs and both results after the edit', () => {
    const run = against({ ...FILES, 'line.shade.ts': EDITED });
    expect({ status: run.status, stderr: run.stderr }).toEqual({ status: 0, stderr: '' });
    expect(run.stdout).toMatchInlineSnapshot(`
      "line.shade.ts, against before.json
      host functions from host.shade.ts: hostProject

      2 functions, 64 runs each
         1  the same
         1  differs

        function  where            runs that differ  largest difference
        vs        line.shade.ts:8          64 of 64                 50%

        vs, the run with the largest difference
          corner  vec2(-121.217, 239.34)
          before  { position: vec4(-1.21217, 2.3934, 0, 1), uv: vec2(-121.217, 239.34) }
          after   { position: vec4(-1.81826, 3.59011, 0, 1), uv: vec2(-121.217, 239.34) }

      The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.

      "
    `);
  });

  it('keeps the name and the text of the host file in the saved results', () => {
    expect(JSON.parse(saved).host).toEqual({ name: 'host.shade.ts', text: HOST });
    expect(JSON.parse(saved).version).toBe(1);
    const without = results({ 'line.shade.ts': LINE }, '--format', 'json', 'line.shade.ts').stdout;
    expect(Object.keys(JSON.parse(without))).not.toContain('host');
  });

  it('uses the saved text when the file on disk changed or is gone, and says so', () => {
    const changed = against({ ...FILES, 'host.shade.ts': HOST.replace('0.01', '0.02') });
    expect(changed.status).toBe(0);
    expect(changed.stdout).toStartWith(
      'host.shade.ts has another text now: this comparison uses the text saved in before.json\n\n',
    );
    expect(changed.stdout).toContain('2  the same');
    const gone = against({ 'line.shade.ts': LINE });
    expect(gone.stdout).toStartWith(
      'host.shade.ts is not on disk now: this comparison uses the text saved in before.json\n\n',
    );
    expect(gone.stdout).toContain('2  the same');
  });

  it('refuses --host with --against', () => {
    expect(against(FILES, '--host', 'host.shade.ts')).toEqual({
      status: 2,
      stdout: '',
      stderr:
        'typeshade results: --against takes the host file of the saved results, with no --host.\n',
    });
  });

  it('names the saved results when the shader no longer fits the saved host file', () => {
    const run = against({
      ...FILES,
      'line.shade.ts': LINE.replace('(position: vec2): vec4', '(position: vec3): vec4').replace(
        'hostProject(corner)',
        'hostProject(vec3(corner, 0))',
      ),
    });
    expect(run).toEqual({
      status: 2,
      stdout: '',
      stderr:
        'typeshade results: --against before.json: its host file host.shade.ts:2 does not fit "hostProject" of line.shade.ts:2. ' +
        'Declared: hostProject(position: vec3): vec4. Given: hostProject(position: vec2): vec4.\n',
    });
  });
});
