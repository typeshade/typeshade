import { describe, expect, it } from 'bun:test';
import { heldIntegrity, planOf, type Candidate } from './publish-plan.js';

const candidate = (name: string): Candidate => ({
  tarball: `/t/${name}.tgz`,
  name,
  version: '1.0.0',
  integrity: `sha512-${name}`,
});

describe('what a publish run uploads', () => {
  const all = [candidate('a'), candidate('b'), candidate('c')];

  it('publishes what npm lacks and skips what npm holds with the same content', () => {
    const plan = planOf(all, (c) => (c.name === 'b' ? c.integrity : undefined));
    expect(plan.publish.map((c) => c.name)).toEqual(['a', 'c']);
    expect(plan.skipped.map((c) => c.name)).toEqual(['b']);
    expect(plan.conflicts).toEqual([]);
  });

  it('reports a version that npm holds with other content', () => {
    const plan = planOf(all, (c) => (c.name === 'c' ? 'sha512-other' : undefined));
    expect(plan.conflicts.map((c) => c.name)).toEqual(['c']);
  });
});

describe('what npm view says', () => {
  it('reads the integrity of a version that npm holds', () => {
    expect(heldIntegrity('a@1', { status: 0, stdout: '"sha512-x"\n', stderr: '' })).toBe(
      'sha512-x',
    );
    expect(heldIntegrity('a@1', { status: 0, stdout: '', stderr: '' })).toBeUndefined();
  });

  it('takes a 404 as a version that npm lacks', () => {
    const view = { status: 1, stdout: '{"error":{"code":"E404"}}', stderr: 'npm error code E404' };
    expect(heldIntegrity('a@1', view)).toBeUndefined();
  });

  it('stops on any other failure, so no comparison is assumed', () => {
    const view = { status: 1, stdout: '', stderr: 'npm error code ECONNRESET' };
    expect(() => heldIntegrity('a@1', view)).toThrow('ECONNRESET');
  });
});
