import { describe, expect, it } from 'bun:test';
import { refusal, type Run } from './publish-target.js';

const versions = { root: '0.1.0', cli: '0.1.0', mcp: '0.3.0' };

const run = (over: Partial<Run>): Run => ({
  path: 'release',
  event: 'release',
  ref: 'refs/tags/v0.1.0',
  releaseTag: 'v0.1.0',
  dryRun: false,
  versions,
  ...over,
});

const mcp = (over: Partial<Run>): Run =>
  run({ path: 'mcp', event: 'push', ref: 'refs/tags/mcp-v0.3.0', releaseTag: '', ...over });

describe('the tag and version of a publish run', () => {
  it('takes the release tag and the mcp tag of the versions in the tree', () => {
    expect(refusal(run({}))).toBeUndefined();
    expect(refusal(mcp({}))).toBeUndefined();
  });

  it('refuses a release tag or a cli version that differs', () => {
    expect(refusal(run({ releaseTag: 'v0.2.0' }))).toContain("Expected the tag 'v0.1.0'");
    expect(refusal(run({ versions: { ...versions, cli: '0.0.9' } }))).toContain('one version');
  });

  it('refuses a mcp tag that is not mcp-v and the version of packages/mcp', () => {
    expect(refusal(mcp({ ref: 'refs/tags/mcp-v0.3.1' }))).toContain("the tag 'mcp-v0.3.0'");
  });

  it('lets a dry run start from a branch', () => {
    const dry = { event: 'workflow_dispatch', ref: 'refs/heads/main', dryRun: true };
    expect(refusal(run({ ...dry, releaseTag: '' }))).toBeUndefined();
    expect(refusal(mcp(dry))).toBeUndefined();
  });

  it('refuses an upload of a manual run from anything but the tag of its path', () => {
    const upload = { event: 'workflow_dispatch', ref: 'refs/heads/main', releaseTag: '' };
    expect(refusal(run(upload))).toContain("from the tag 'v0.1.0' only");
    expect(refusal(mcp(upload))).toContain("from the tag 'mcp-v0.3.0' only");
    expect(refusal(mcp({ ...upload, ref: 'refs/tags/v0.1.0' }))).toContain('mcp-v0.3.0');
    expect(refusal(mcp({ ...upload, ref: 'refs/tags/mcp-v0.3.0' }))).toBeUndefined();
  });
});
