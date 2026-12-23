// Holds a run of .github/workflows/publish.yml to the version that its path publishes (change 0212,
// D5). Run by node, which strips the types, with the run in the environment.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type ReleasePath = 'release' | 'mcp';

export interface Run {
  readonly path: ReleasePath;
  readonly event: string;
  readonly ref: string;
  readonly releaseTag: string;
  readonly dryRun: boolean;
  readonly versions: { readonly root: string; readonly cli: string; readonly mcp: string };
}

export function refusal(run: Run): string | undefined {
  const { path, event, ref, releaseTag, dryRun, versions } = run;
  if (path === 'release') {
    if (versions.cli !== versions.root) {
      return (
        `packages/cli/package.json is '${versions.cli}' and package.json is '${versions.root}'. ` +
        'The two have one version.'
      );
    }
    if (event === 'release' && releaseTag !== `v${versions.root}`) {
      return (
        `release tag '${releaseTag}' does not match package.json version '${versions.root}'. ` +
        `Expected the tag 'v${versions.root}'. Fix the version or the tag and cut the release ` +
        'again. See RELEASING.md.'
      );
    }
  }
  const tag = path === 'release' ? `v${versions.root}` : `mcp-v${versions.mcp}`;
  const uploadsFromRef = event !== 'release' && !dryRun;
  if (uploadsFromRef && ref !== `refs/tags/${tag}`) {
    return (
      `this run would upload from '${ref}'. The ${path} path uploads from the tag '${tag}' only. ` +
      'See RELEASING.md.'
    );
  }
  return undefined;
}

function versionOf(file: string): string {
  return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
}

function main(env: NodeJS.ProcessEnv): void {
  const path = env['RELEASE_PATH'];
  if (path !== 'release' && path !== 'mcp') throw new Error(`unknown release path: ${path}`);
  const problem = refusal({
    path,
    event: env['GITHUB_EVENT_NAME'] ?? '',
    ref: env['GITHUB_REF'] ?? '',
    releaseTag: env['RELEASE_TAG'] ?? '',
    dryRun: env['DRY_RUN'] === 'true',
    versions: {
      root: versionOf('package.json'),
      cli: versionOf('packages/cli/package.json'),
      mcp: versionOf('packages/mcp/package.json'),
    },
  });
  if (problem === undefined) return;
  console.log(`::error::${problem} Nothing was published.`);
  process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.env);
