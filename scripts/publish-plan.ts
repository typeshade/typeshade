// Compares every tarball of a release with npm before the first upload (change 0212, D5). npm
// refuses a version that it has, so a run after half a release skips a tarball that npm holds with
// the same content, and one with other content stops the run with nothing uploaded.
// Usage: node scripts/publish-plan.ts <tarball>... ; prints the tarballs to publish, in order.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Candidate {
  readonly tarball: string;
  readonly name: string;
  readonly version: string;
  readonly integrity: string;
}

export interface Plan {
  readonly publish: readonly Candidate[];
  readonly skipped: readonly Candidate[];
  readonly conflicts: readonly Candidate[];
}

export function planOf(
  candidates: readonly Candidate[],
  held: (candidate: Candidate) => string | undefined,
): Plan {
  const publish: Candidate[] = [];
  const skipped: Candidate[] = [];
  const conflicts: Candidate[] = [];
  for (const candidate of candidates) {
    const integrity = held(candidate);
    if (integrity === undefined) publish.push(candidate);
    else if (integrity === candidate.integrity) skipped.push(candidate);
    else conflicts.push(candidate);
  }
  return { publish, skipped, conflicts };
}

export interface ViewResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export function heldIntegrity(spec: string, view: ViewResult): string | undefined {
  if (view.status === 0) {
    const text = view.stdout.trim();
    return text === '' ? undefined : (JSON.parse(text) as string);
  }
  if (/\bE404\b/.test(`${view.stdout}${view.stderr}`)) return undefined;
  throw new Error(`npm view ${spec} failed, so what npm holds is unknown:\n${view.stderr}`);
}

function candidateOf(tarball: string): Candidate {
  const manifest = execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], {
    encoding: 'utf8',
  });
  const { name, version } = JSON.parse(manifest) as { name: string; version: string };
  const digest = createHash('sha512').update(readFileSync(tarball)).digest('base64');
  return { tarball, name, version, integrity: `sha512-${digest}` };
}

function onNpm({ name, version }: Candidate): string | undefined {
  const spec = `${name}@${version}`;
  const view = spawnSync('npm', ['view', spec, 'dist.integrity', '--json'], { encoding: 'utf8' });
  if (view.error !== undefined) throw view.error;
  return heldIntegrity(spec, view);
}

function main(tarballs: readonly string[]): void {
  if (tarballs.length === 0) throw new Error('no tarball to compare');
  const plan = planOf(tarballs.map(candidateOf), onNpm);
  for (const { name, version } of plan.skipped) {
    console.error(`${name}@${version} is on npm with this content; skipped.`);
  }
  for (const { name, version } of plan.conflicts) {
    console.error(
      `::error::${name}@${version} is on npm with other content. Nothing was published; ` +
        'release a new version (RELEASING.md).',
    );
  }
  if (plan.conflicts.length > 0) process.exit(1);
  for (const { tarball } of plan.publish) console.log(tarball);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
