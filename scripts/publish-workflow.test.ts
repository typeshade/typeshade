// The properties of .github/workflows/publish.yml that change 0212 (D5) relies on. No CI run of a
// pull request executes that file, so they are read here.
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NO_TOKEN } from './publish-rehearse.js';

interface Step {
  readonly uses?: string;
  readonly run?: string;
  readonly with?: Readonly<Record<string, unknown>>;
}

interface Job {
  readonly if?: string;
  readonly needs?: string;
  readonly permissions?: Readonly<Record<string, string>>;
  readonly steps?: readonly Step[];
}

interface Workflow {
  readonly on: {
    readonly push: { readonly tags: readonly string[] };
    readonly workflow_dispatch: { readonly inputs: Readonly<Record<string, unknown>> };
  };
  readonly jobs: Readonly<Record<string, Job>>;
}

const yaml = (globalThis as unknown as { Bun: { YAML: { parse(text: string): unknown } } }).Bun
  .YAML;
const workflow = yaml.parse(
  readFileSync(fileURLToPath(new URL('../.github/workflows/publish.yml', import.meta.url)), 'utf8'),
) as Workflow;

const commands = (job: Job): string => (job.steps ?? []).map((s) => s.run ?? '').join('\n');

describe('publish.yml', () => {
  it('starts on an mcp tag, and on a manual run that names its path', () => {
    expect(workflow.on.push.tags).toEqual(['mcp-v*']);
    expect(Object.keys(workflow.on.workflow_dispatch.inputs).sort()).toEqual(['dry_run', 'path']);
  });

  it('runs nothing for a release that is tagged mcp-', () => {
    for (const [name, job] of Object.entries(workflow.jobs)) {
      expect([name, job.if]).toEqual([
        name,
        "github.event_name != 'release' || !startsWith(github.event.release.tag_name, 'mcp-')",
      ]);
    }
  });

  it('gives the credential to one job, which installs and builds nothing', () => {
    const privileged = Object.entries(workflow.jobs).filter(
      ([, job]) => job.permissions?.['id-token'] === 'write',
    );
    expect(privileged.map(([name]) => name)).toEqual(['publish']);
    const [[, publish]] = privileged as [[string, Job]];
    expect(commands(publish)).not.toMatch(/\b(npm (ci|install|i)\b|bun |npx )/);
    expect((publish.steps ?? []).some((s) => s.uses?.startsWith('oven-sh/'))).toBe(false);
  });

  it('checks out in each job the commit that verify tested', () => {
    for (const name of ['pack', 'publish']) {
      const checkout = (workflow.jobs[name]!.steps ?? []).find((s) =>
        s.uses?.startsWith('actions/checkout'),
      );
      expect([name, checkout?.with?.['ref']]).toEqual([name, '${{ github.sha }}']);
    }
  });

  it('rehearses every upload, and checks the tag again, before the first upload', () => {
    const run = commands(workflow.jobs['publish']!);
    const upload = run.indexOf('--access public < /dev/null');
    expect(upload).toBeGreaterThan(-1);
    for (const earlier of ['publish-plan.ts', 'publish-rehearse.ts', 'refs/tags/$TAG^{commit}']) {
      expect([earlier, run.indexOf(earlier)]).not.toEqual([earlier, -1]);
      expect(run.indexOf(earlier)).toBeLessThan(upload);
    }
  });

  it('asks npm for every package without a token, and uploads one tarball for each package', () => {
    const pack = commands(workflow.jobs['pack']!);
    const asked = /for package in (.*); do/.exec(pack)?.[1]?.split(' ');
    expect(asked).toEqual([...NO_TOKEN]);
    const summed = /for tarball in (.*); do/.exec(pack)?.[1]?.split(' ');
    const expected = /then expected=(\d+); fi/.exec(commands(workflow.jobs['publish']!))?.[1];
    expect([summed?.length, Number(expected)]).toEqual([NO_TOKEN.size + 1, NO_TOKEN.size + 1]);
  });

  it('checks out the whole history where it asks whether main holds the commit', () => {
    const pack = workflow.jobs['pack']!;
    const checkout = (pack.steps ?? []).find((s) => s.uses?.startsWith('actions/checkout'));
    expect(checkout?.with?.['fetch-depth']).toBe(0);
    expect(commands(pack)).toContain('merge-base --is-ancestor HEAD origin/main');
  });
});
