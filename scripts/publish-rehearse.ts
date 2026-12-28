// Rehearses every upload of a publish run before the first one (change 0212, D5): npm runs each
// `publish --dry-run`, which refuses a version that cannot take `latest` and a prerelease with no
// tag, and which tries the OIDC exchange. Only `typeshade` has a token, so for every other package an
// exchange that did not succeed stops an upload there.
// Usage: node scripts/publish-rehearse.ts <tarball>... ; DRY_RUN=true only warns about the exchange.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

// The line of `lib/utils/oidc.js` of npm 11.17.0, the npm of the Node in `.node-version`.
export const EXCHANGED = 'verbose oidc Successfully retrieved and set token';

export const NO_TOKEN: ReadonlySet<string> = new Set([
  '@typeshade/cli',
  '@typeshade/mcp',
  '@typeshade/prettier-plugin',
]);

export interface Rehearsal {
  readonly name: string;
  readonly status: number | null;
  readonly log: string;
}

export interface Verdict {
  readonly level: 'error' | 'warning';
  readonly message: string;
}

export function verdictOf(rehearsal: Rehearsal, dryRun: boolean): Verdict | undefined {
  const { name, status, log } = rehearsal;
  if (status !== 0) {
    return { level: 'error', message: `npm refused the dry run of ${name}.` };
  }
  if (!NO_TOKEN.has(name) || log.includes(EXCHANGED)) return undefined;
  return {
    level: dryRun ? 'warning' : 'error',
    message:
      `trusted publishing did not authenticate ${name}, which has no token. Check its trusted ` +
      'publisher (RELEASING.md, section 0).',
  };
}

export function summaryOf(rehearsal: Rehearsal): string {
  const oidc = rehearsal.log.split('\n').filter((line) => /oidc/i.test(line));
  const lines = oidc.length > 0 ? oidc : ['npm logged no oidc line: no exchange was attempted.'];
  return `Package: ${rehearsal.name}\n\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n\n`;
}

function rehearse(tarball: string): Rehearsal {
  const manifest = execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], {
    encoding: 'utf8',
  });
  const { name } = JSON.parse(manifest) as { name: string };
  const flags = ['--provenance', '--access', 'public', '--dry-run', '--loglevel', 'verbose'];
  const run = spawnSync('npm', ['publish', tarball, ...flags], { encoding: 'utf8' });
  if (run.error !== undefined) throw run.error;
  return { name, status: run.status, log: `${run.stdout}${run.stderr}` };
}

function main(tarballs: readonly string[], env: NodeJS.ProcessEnv): void {
  if (tarballs.length === 0) return;
  const summary = env['GITHUB_STEP_SUMMARY'];
  let failed = false;
  if (summary !== undefined) appendFileSync(summary, '### Upload rehearsal\n\n');
  for (const tarball of tarballs) {
    const rehearsal = rehearse(tarball);
    console.log(`--- ${basename(tarball)}\n${rehearsal.log}`);
    if (summary !== undefined) appendFileSync(summary, summaryOf(rehearsal));
    const verdict = verdictOf(rehearsal, env['DRY_RUN'] === 'true');
    if (verdict === undefined) continue;
    console.log(`::${verdict.level}::${verdict.message}`);
    failed ||= verdict.level === 'error';
  }
  if (!failed) return;
  console.log('::error::Nothing was published.');
  process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2), process.env);
