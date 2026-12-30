import { describe, expect, it } from 'bun:test';
import { standIn } from '../explain/driver-fixtures.js';
import { HOST, LINE, hosted } from '../../testing/host-cli.js';

describe('the notes and the file list of --host (change 0231, rules 6 and 13)', () => {
  it('notes a definition that no shader declares and one that is not exported', () => {
    const run = hosted(
      `export function hostZ(x: f32): f32 { return x; }
function hostB(x: f32): f32 { return x; }
`,
      `declare function hostB(x: f32): f32;
export function g(x: f32): f32 { return hostB(x); }
`,
    );
    expect(run.status).toBe(0);
    expect(run.stderr).toBe(
      'typeshade results: no shader of this call declares "hostZ" of host.shade.ts.\n' +
        'typeshade results: "hostB" of host.shade.ts is not exported, so it defines nothing.\n',
    );
    expect(run.stdout).toContain('it calls the host function hostB: give its body with --host');
  });

  it('leaves the host file out of a directory search', () => {
    const run = standIn(['results', '--host', 'host.shade.ts', '.'], {
      '/p/line.shade.ts': LINE,
      '/p/host.shade.ts': HOST,
    });
    expect({ status: run.status, err: run.err }).toEqual({ status: 0, err: '' });
    expect(run.out.split('\n').filter((l) => l.endsWith('.shade.ts'))).toEqual(['line.shade.ts']);
  });
});
