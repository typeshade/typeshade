import { describe, expect, it } from 'bun:test';
import { withSharedApi } from '../../compiler/ts/program/session.js';
import { heldSnapshots } from '../../testing/typescript-api-handles.js';
import { createSessionResources, LanguageSession } from './language-session.js';
import { request } from './request.js';

const LIB = '"use typeshade";\nexport function twice(x: f32): f32 { return x * 2.; }\n';
const MAIN = (call: string): string =>
  `"use typeshade";\nimport { twice } from "./lib.js"\nexport function f(): f32 { return ${call}; }\n`;

const heldNow = (): number => withSharedApi((api) => heldSnapshots(api));
const semanticErrors = (session: LanguageSession, uri: string): number[] =>
  request(session, (view) =>
    view.program.getSemanticDiagnostics(view.paths.programPathOf(uri)).map((d) => d.code),
  );

describe('the snapshot of a program session', () => {
  it('type-checks an import the session resolved itself', () => {
    const session = new LanguageSession({}, createSessionResources());
    session.openDocument('/w/lib.ts', LIB, 1);
    session.openDocument('/w/main.ts', MAIN('twice(1.)'), 1);
    expect(semanticErrors(session, '/w/main.ts')).toEqual([]);
    session.openDocument('/w/main.ts', MAIN('twice(true)'), 2);
    expect(semanticErrors(session, '/w/main.ts')).toEqual([2345]);
    session.closeDocument('/w/main.ts');
    session.closeDocument('/w/lib.ts');
  });

  it('keeps the source file of an unchanged document when another one changes', () => {
    const session = new LanguageSession({}, createSessionResources());
    session.openDocument('/w/lib.ts', LIB, 1);
    session.openDocument('/w/main.ts', MAIN('twice(1.)'), 1);
    const before = request(session, (view) => view.sourceFile('/w/lib.ts'));
    session.openDocument('/w/main.ts', MAIN('twice(2.)'), 2);
    const after = request(session, (view) => view.sourceFile('/w/lib.ts'));
    expect(after).toBeDefined();
    expect(after).toBe(before);
    session.closeDocument('/w/main.ts');
    session.closeDocument('/w/lib.ts');
  });

  it('gives a new source file to a changed document, and never serves the old text', () => {
    const session = new LanguageSession({}, createSessionResources());
    session.openDocument('/w/lib.ts', LIB, 1);
    const first = request(session, (view) => view.sourceFile('/w/lib.ts')!.text);
    session.openDocument('/w/lib.ts', `${LIB}// edited\n`, 2);
    const second = request(session, (view) => view.sourceFile('/w/lib.ts')!.text);
    expect(second).toBe(`${LIB}// edited\n`);
    expect(second).not.toBe(first);
    session.closeDocument('/w/lib.ts');
  });

  it('answers again for a document opened after the last one closed', () => {
    const session = new LanguageSession({}, createSessionResources());
    session.openDocument('/w/lib.ts', LIB, 1);
    expect(semanticErrors(session, '/w/lib.ts')).toEqual([]);
    session.closeDocument('/w/lib.ts');
    session.openDocument('/w/lib.ts', LIB, 1);
    expect(semanticErrors(session, '/w/lib.ts')).toEqual([]);
    session.closeDocument('/w/lib.ts');
  });

  it('disposes its snapshot when the last document closes', () => {
    const session = new LanguageSession({}, createSessionResources(16));
    session.openDocument('/w/lib.ts', LIB, 1);
    semanticErrors(session, '/w/lib.ts');
    const open = heldNow();
    session.closeDocument('/w/lib.ts');
    expect(heldNow()).toBe(open - 1);
  });

  it('holds one snapshot after many updates', () => {
    const session = new LanguageSession({}, createSessionResources(16));
    session.openDocument('/w/lib.ts', LIB, 1);
    semanticErrors(session, '/w/lib.ts');
    const open = heldNow();
    for (let version = 2; version < 12; version++) {
      session.openDocument('/w/lib.ts', `${LIB}// ${String(version)}\n`, version);
      semanticErrors(session, '/w/lib.ts');
    }
    expect(heldNow()).toBe(open);
    session.closeDocument('/w/lib.ts');
  });

  it('keeps the live snapshots of many sessions under the pool limit, and rebuilds an evicted one', () => {
    const resources = createSessionResources(3);
    const sessions = Array.from({ length: 6 }, () => new LanguageSession({}, resources));
    const baseline = heldNow();
    sessions.forEach((session, index) => {
      session.openDocument('/w/lib.ts', `${LIB}// ${String(index)}\n`, 1);
      semanticErrors(session, '/w/lib.ts');
    });
    expect(resources.pool.size).toBeLessThanOrEqual(3);
    expect(heldNow() - baseline).toBeLessThanOrEqual(3);
    expect(semanticErrors(sessions[0]!, '/w/lib.ts')).toEqual([]);
    expect(resources.pool.size).toBeLessThanOrEqual(3);
    for (const session of sessions) session.closeDocument('/w/lib.ts');
  });

  it('keeps the snapshot of the request in flight when other sessions fill the pool', () => {
    const resources = createSessionResources(2);
    const held = new LanguageSession({}, resources);
    held.openDocument('/w/lib.ts', LIB, 1);
    const others = Array.from({ length: 4 }, () => new LanguageSession({}, resources));
    const errors = request(held, (view) => {
      others.forEach((session, index) => {
        session.openDocument('/w/lib.ts', `${LIB}// ${String(index)}\n`, 1);
        semanticErrors(session, '/w/lib.ts');
      });
      return view.program.getSemanticDiagnostics(view.paths.programPathOf('/w/lib.ts')).length;
    });
    expect(errors).toBe(0);
    for (const session of [held, ...others]) session.closeDocument('/w/lib.ts');
  });
});
