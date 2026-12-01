import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { proposalStatuses } from './bake-capability-coverage.js';
import { parseProposal } from './changes.js';
import { semantic } from './reqs-sync.js';

const FILE = ['changes', '0007-x'].join('/') + '.md';
const LF = "---\nid: '0007'\ntitle: T\nstatus: draft\nrules:\n  - '1.1'\n---\n\n# T\n";
const CRLF = LF.replace(/\n/g, '\r\n');

describe('front matter with CRLF line endings, as git checks out on Windows with core.autocrlf', () => {
  it('parseProposal reads a CRLF proposal as it reads the LF one', () => {
    expect(parseProposal(FILE, CRLF)).toEqual(
      parseProposal(FILE, LF),
    );
  });

  it('proposalStatuses reads the status of a CRLF proposal', () => {
    const root = mkdtempSync(join(tmpdir(), 'crlf-'));
    try {
      mkdirSync(join(root, 'changes'));
      writeFileSync(join(root, 'changes', '0007-x' + '.md'), CRLF);
      expect(proposalStatuses(root)).toEqual(new Map([['0007', 'draft']]));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('semantic reads a CRLF Doorstop item as it reads the LF one', () => {
    const item = '---\nlevel: 1.0\nreviewed: abc\n---\n\nText.\n';
    expect(semantic(item.replace(/\n/g, '\r\n'))).toEqual(semantic(item));
  });
});
