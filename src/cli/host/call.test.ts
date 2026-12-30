import { describe, expect, it } from 'bun:test';
import { HOST, LINE, at, results } from '../../testing/host-cli.js';
import { runCommand } from '../../testing/results-cli.js';

const files = { 'line.shade.ts': LINE, 'host.shade.ts': HOST };

describe('which commands take --host (change 0231, rules 10 and 14)', () => {
  it.each(['check', 'sync', 'migrate'])('%s refuses it', (command) => {
    expect(runCommand([command, '--host', 'host.shade.ts', 'line.shade.ts'], at(files))).toEqual({
      status: 2,
      stdout: '',
      stderr: 'typeshade: --host belongs to typeshade results and typeshade explain.\n',
    });
  });

  it('explain takes it only with --driver fxc and says why', () => {
    expect(runCommand(['explain', '--host', 'host.shade.ts', 'line.shade.ts'], at(files))).toEqual({
      status: 2,
      stdout: '',
      stderr:
        'typeshade explain: --host needs --driver fxc: explain counts the shader alone, and a body of --host changes no count.\n',
    });
  });

  it('asks for a path', () => {
    const run = results(files, 'line.shade.ts', '--host');
    expect(run.status).toBe(2);
    expect(run.stderr).toContain(
      '--host needs the path of a "use typeshade" file of host functions.',
    );
  });
});
