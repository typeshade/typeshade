import { describe, expect, it } from 'bun:test';
import { EXCHANGED, summaryOf, verdictOf, type Rehearsal } from './publish-rehearse.js';

const rehearsal = (name: string, log = '', status = 0): Rehearsal => ({ name, log, status });
const refused = 'npm verbose oidc Failed token exchange request with body message: no publisher';

describe('the rehearsal of an upload', () => {
  it('stops on a dry run that npm refuses, in a dry run too', () => {
    for (const dryRun of [true, false]) {
      expect(verdictOf(rehearsal('typeshade', `npm ${EXCHANGED}`, 1), dryRun)?.level).toBe('error');
    }
  });

  it('stops an upload of a package with no token that the exchange did not authenticate', () => {
    for (const name of ['@typeshade/cli', '@typeshade/mcp', '@typeshade/prettier-plugin']) {
      expect(verdictOf(rehearsal(name, refused), false)?.level).toBe('error');
      expect(verdictOf(rehearsal(name, refused), true)?.level).toBe('warning');
      expect(verdictOf(rehearsal(name), false)?.level).toBe('error');
      expect(verdictOf(rehearsal(name, `npm ${EXCHANGED}`), false)).toBeUndefined();
    }
  });

  it('lets typeshade go on with its token', () => {
    expect(verdictOf(rehearsal('typeshade', refused), false)).toBeUndefined();
  });

  it('copies the oidc lines of the log into the summary', () => {
    expect(summaryOf(rehearsal('a', `npm notice x\n${refused}\n`))).toContain(refused);
    expect(summaryOf(rehearsal('a', 'npm notice x'))).toContain('no exchange was attempted');
  });
});
