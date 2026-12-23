// The checks that CI runs only on a pull request, run here before the push. The steps come from
// `.github/workflows/ci.yml`, so this command and CI cannot differ.
//   bun run pr:checks --title "<title>" --body-file <file>
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { YAML } = (globalThis as unknown as { Bun: { YAML: { parse(text: string): unknown } } }).Bun;

export interface PullRequestStep {
  readonly name: string;
  readonly command: string;
}

interface Workflow {
  readonly jobs: Record<
    string,
    { readonly steps?: readonly { name?: string; if?: string; run?: string }[] }
  >;
}

export function pullRequestSteps(workflow: string, baseBranch: string): PullRequestStep[] {
  const { jobs } = YAML.parse(workflow) as Workflow;
  return Object.values(jobs)
    .flatMap((job) => job.steps ?? [])
    .filter((step) => step.if === "github.event_name == 'pull_request'")
    .map((step) => {
      const name = step.name ?? '(no name)';
      if (!step.run) throw new Error(`The step "${name}" has no command to run here.`);
      const command = step.run.replaceAll('${{ github.base_ref }}', baseBranch);
      if (command.includes('${{')) throw new Error(`The step "${name}" needs a value of GitHub.`);
      return { name, command };
    });
}

function runStep(
  step: PullRequestStep,
  env: NodeJS.ProcessEnv,
): Promise<{ name: string; code: number; output: string }> {
  return new Promise((done, fail) => {
    const child = spawn('bash', ['-eo', 'pipefail', '-c', step.command], {
      env,
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', fail);
    child.on('close', (code) => done({ name: step.name, code: code ?? 1, output }));
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const valueOf = (flag: string): string => {
    const value = args[args.indexOf(flag) + 1];
    if (!args.includes(flag) || !value) {
      console.error('Usage: bun run pr:checks --title "<title>" --body-file <file>');
      process.exit(2);
    }
    return value;
  };
  const env = {
    ...process.env,
    PR_TITLE: valueOf('--title'),
    PR_BODY: readFileSync(valueOf('--body-file'), 'utf8'),
    GITHUB_STEP_SUMMARY: '/dev/null',
  };
  const workflow = readFileSync(
    resolve(import.meta.dirname, '../.github/workflows/ci.yml'),
    'utf8',
  );
  const steps = pullRequestSteps(workflow, 'main');
  const results = await Promise.all(steps.map((step) => runStep(step, env)));
  for (const { name, code, output } of results) {
    if (code !== 0) console.log(output);
    console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name}`);
  }
  process.exit(results.length > 0 && results.every(({ code }) => code === 0) ? 0 : 1);
}
