import { execFileSync } from 'node:child_process';
import { loadIssueCases, type TrackedIssue } from '../src/testing/issue-cases.js';

export type IssueState = 'open' | 'closed';

export interface Comparison {
  readonly closable: readonly number[];
  readonly closedButWrong: readonly number[];
  readonly openAndWrong: number;
  readonly closedAndRight: number;
}

export function compareIssues(
  issues: readonly Pick<TrackedIssue, 'number' | 'forms'>[],
  stateOf: (number: number) => IssueState,
): Comparison {
  const rows = issues.map(({ number, forms }) => ({
    number,
    wrong: Object.values(forms).some((form) => form.now !== undefined),
    open: stateOf(number) === 'open',
  }));
  return {
    closable: rows.filter((r) => r.open && !r.wrong).map((r) => r.number),
    closedButWrong: rows.filter((r) => !r.open && r.wrong).map((r) => r.number),
    openAndWrong: rows.filter((r) => r.open && r.wrong).length,
    closedAndRight: rows.filter((r) => !r.open && !r.wrong).length,
  };
}

export function formatComparison(c: Comparison): string {
  const list = (numbers: readonly number[]): string =>
    numbers.length === 0 ? '  none' : numbers.map((n) => `  #${n}`).join('\n');
  return [
    'Open on GitHub, and every form gives the wanted result.',
    'Read the whole issue, then close it if nothing else is left:',
    list(c.closable),
    'Closed on GitHub, and a form is still wrong:',
    list(c.closedButWrong),
    `Open and still wrong: ${c.openAndWrong}`,
    `Closed and right: ${c.closedAndRight}`,
    '',
  ].join('\n');
}

export function stateFromReply(number: number, reply: string): IssueState {
  const { state } = JSON.parse(reply) as { state?: unknown };
  if (state !== 'open' && state !== 'closed') {
    throw new Error(`issue ${number}: the reply has no state`);
  }
  return state;
}

function readState(number: number): IssueState {
  const reply = execFileSync('gh', ['api', `repos/typeshade/typeshade/issues/${number}`], {
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return stateFromReply(number, reply);
}

if (import.meta.main) {
  process.stdout.write(formatComparison(compareIssues(await loadIssueCases(), readState)));
}
