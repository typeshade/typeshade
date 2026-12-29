import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { loadIssueCases, type IssueForm } from './issue-cases.js';
import { issueFailure, observe, typescriptWant } from './issue-observation.js';

const ISSUES = await loadIssueCases();

const FORMS = ISSUES.flatMap((issue) =>
  Object.entries(issue.forms).map(([name, form]) => ({
    id: `#${issue.number} ${name}`,
    issue,
    form,
  })),
);

describe('the issue cases (src/testing/issue-cases/)', () => {
  it('loads a non-empty set', () => {
    expect(ISSUES.length).toBeGreaterThan(0);
  });

  describe.each(FORMS)('$id', ({ issue, form }) => {
    if (typeof form.want === 'number' && form.wantByReading === undefined) {
      it('wants what TypeScript gives', () => {
        expect(typescriptWant(form)).toBe(form.want as number);
      });
    }

    it(form.now === undefined ? 'gives the wanted result' : 'still gives `now`', () => {
      expect(issueFailure(issue, form, observe(form))).toBeUndefined();
    });
  });
});

describe('the issue case checker fails a known failure', () => {
  const issue = { number: 1, path: 'src/testing/issue-cases/1.ts' };
  const source = '"use typeshade";\nexport function t(x: f32): f32 { return x * 2.; }\n';
  const form: IssueForm = { source, call: { fn: 't', args: [3] }, want: 6 };
  const check = (changed: Partial<IssueForm>) => {
    const next = { ...form, ...changed };
    return issueFailure(issue, next, observe(next));
  };

  it('passes a fixed form without `now`, and an open form with the right `now`', () => {
    expect(check({})).toBeUndefined();
    expect(check({ want: 7, now: { value: [6] } })).toBeUndefined();
  });

  it('fails a fixed form that still has `now`', () => {
    expect(check({ now: { value: [5] } })).toBe(
      '#1 gives the wanted result now: remove `now` in src/testing/issue-cases/1.ts, ' +
        'and close #1 when no form of it has `now`.',
    );
  });

  it('fails a regressed form', () => {
    expect(check({ want: 7 })).toStartWith('regression of #1: got {"value":[6]}, want 7.');
    expect(
      check({ source: '"use typeshade";\nexport function t(x: f32): f32 { return y; }\n' }),
    ).toStartWith('regression of #1: got {"compiler":["typeshade TS8022"]');
  });

  it('takes any refusal for an open form, and asks for its codes after the fix', () => {
    const refusal = { want: { refused: 'any' } } as const;
    const unknown = source.replace('x * 2.', 'y');
    expect(check({ ...refusal, now: { value: [6] } })).toBeUndefined();
    expect(check({ ...refusal, now: { value: [6] }, source: unknown })).toStartWith(
      '#1 gives the wanted result now',
    );
    expect(check({ ...refusal, source: unknown })).toStartWith('#1: state the codes');
  });

  it('takes a refusal whose codes differ between the halves', () => {
    const mistyped = '"use typeshade";\nexport function t(x: f32): vec2 { return vec2(x).zz.w; }\n';
    const codes = observe({ ...form, source: mistyped });
    if (!('compiler' in codes)) throw new Error('the program is taken');
    expect(check({ source: mistyped, want: codes })).toBeUndefined();
    expect(check({ source: mistyped, want: { ...codes, editor: [] } })).toStartWith('regression');
  });

  it('observes a throw as a result', () => {
    const missing = { call: { fn: 'absent', args: [] } };
    const now = observe({ ...form, ...missing });
    expect(now).toHaveProperty('throws');
    expect(check({ ...missing, now })).toBeUndefined();
    expect(check(missing)).toStartWith('regression of #1');
  });

  it('fails a changed wrong result', () => {
    expect(check({ want: 7, now: { value: [5] } })).toStartWith('#1 gives a different wrong');
  });
});

describe('the issue case loader', () => {
  let directory = '';
  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'issue-cases-'));
  });
  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  const load = async (name: string, text: string) => {
    const nested = mkdtempSync(join(directory, 'case-'));
    writeFileSync(join(nested, name), text);
    return loadIssueCases(nested);
  };

  it('refuses a file whose name is not a number', async () => {
    await expect(load('notes.ts', 'export default { forms: {} };')).rejects.toThrow(
      'the name is not <issue number>.ts',
    );
  });

  it('refuses a case without forms', async () => {
    await expect(load('7.ts', 'export default { forms: {} };')).rejects.toThrow(
      'the case has no forms',
    );
  });
});
