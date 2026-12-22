import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pullRequestSteps } from './pr-checks.js';

const workflow = readFileSync(resolve(import.meta.dirname, '../.github/workflows/ci.yml'), 'utf8');

const oneStep = (run: string): string =>
  `jobs:\n  a:\n    steps:\n      - name: only\n        if: github.event_name == 'pull_request'\n        run: ${run}\n`;

describe('pullRequestSteps', () => {
  it('finds each step of CI that a push and a manual run skip', () => {
    expect(pullRequestSteps(workflow, 'main').map(({ name }) => name)).toEqual([
      'documentation impact',
      'LINT.IfChange pairs',
      'change proposal',
      'move purity',
      'rule citation (Rule 13.1)',
    ]);
  });

  it('puts the base branch in each command', () => {
    for (const { command } of pullRequestSteps(workflow, 'main'))
      expect(command).toContain('--base "origin/main"');
  });

  it('refuses a step that needs another value of GitHub', () => {
    expect(() => pullRequestSteps(oneStep('echo ${{ github.sha }}'), 'main')).toThrow(
      'The step "only" needs a value of GitHub.',
    );
  });
});
