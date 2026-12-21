import { describe, expect, it } from 'vitest';
import { compile } from '../../compiler/ts/compile.js';
import {
  apiChildProcesses,
  killApiChildProcesses,
} from '../../compiler/ts/program/api-child-processes.js';
import { TypeScriptProcessLost } from '../../compiler/ts/program/transport-failure.js';
import { createTypeshadeLanguageService } from '../service.js';
import { LanguageSession } from './language-session.js';
import { request } from './request.js';

const SHADER = '"use typeshade";\nexport function f(): f32 { return 1.; }\n';
const WRONG = '"use typeshade";\nexport function f(): f32 { return true; }\n';

const codesOf = (session: LanguageSession, uri: string): number[] =>
  request(session, (view) =>
    view.program.getSemanticDiagnostics(view.paths.programPathOf(uri)).map((d) => d.code),
  );

describe('a request that loses the TypeScript process', () => {
  it('answers the same after the child process is killed, from a session that built nothing new', () => {
    const session = new LanguageSession({});
    session.openDocument('/w/a.ts', WRONG, 1);
    expect(codesOf(session, '/w/a.ts')).toEqual([2322]);
    killApiChildProcesses();
    expect(codesOf(session, '/w/a.ts')).toEqual([2322]);
    expect(apiChildProcesses()).toHaveLength(1);
    session.closeDocument('/w/a.ts');
  });

  it('answers after the child process is killed and a document changed since the last request', () => {
    const session = new LanguageSession({});
    session.openDocument('/w/a.ts', WRONG, 1);
    expect(codesOf(session, '/w/a.ts')).toEqual([2322]);
    killApiChildProcesses();
    session.openDocument('/w/a.ts', SHADER, 2);
    expect(codesOf(session, '/w/a.ts')).toEqual([]);
    expect(apiChildProcesses()).toHaveLength(1);
    session.closeDocument('/w/a.ts');
  });

  it('answers a service through getDiagnostics after the child process is killed', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/w/a.ts', WRONG);
    const before = service.getDiagnostics('/w/a.ts');
    expect(before.length).toBeGreaterThan(0);
    killApiChildProcesses();
    service.updateDocument('/w/a.ts', `${WRONG}\n`);
    expect(service.getDiagnostics('/w/a.ts').map((d) => d.code)).toEqual(before.map((d) => d.code));
    expect(apiChildProcesses()).toHaveLength(1);
    service.closeDocument('/w/a.ts');
  });

  it('answers after a compile() lost the process and made a new one', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/w/a.ts', WRONG);
    const before = service.getDiagnostics('/w/a.ts').map((d) => d.code);
    killApiChildProcesses();
    expect(compile(SHADER).diagnostics).toEqual([]);
    service.updateDocument('/w/a.ts', `${WRONG}\n`);
    expect(service.getDiagnostics('/w/a.ts').map((d) => d.code)).toEqual(before);
    expect(apiChildProcesses()).toHaveLength(1);
    service.closeDocument('/w/a.ts');
  });

  it('runs a request again once, and throws the loss when it comes again', () => {
    const session = new LanguageSession({});
    session.openDocument('/w/a.ts', SHADER, 1);
    let runs = 0;
    expect(() =>
      request(session, () => {
        runs++;
        killApiChildProcesses();
        return codesOf(session, '/w/a.ts');
      }),
    ).not.toThrow();
    expect(runs).toBe(1);
    const lost = () =>
      request(session, (view) => {
        killApiChildProcesses();
        return view.program.getSemanticDiagnostics(view.paths.programPathOf('/w/a.ts'));
      });
    expect(lost).toThrow(TypeScriptProcessLost);
    expect(codesOf(session, '/w/a.ts')).toEqual([]);
    session.closeDocument('/w/a.ts');
  });

  it('changes no document of the store when it runs again', () => {
    const session = new LanguageSession({});
    session.openDocument('/w/a.ts', SHADER, 1);
    const generation = session.workspace.store.generation;
    killApiChildProcesses();
    codesOf(session, '/w/a.ts');
    expect(session.workspace.store.generation).toBe(generation);
    expect(session.workspace.store.textOf('/w/a.ts')).toBe(SHADER);
    session.closeDocument('/w/a.ts');
  });
});
