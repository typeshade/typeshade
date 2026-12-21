import { withSharedApi } from '../../compiler/ts/program/session.js';
import { TypeScriptProcessLost } from '../../compiler/ts/program/transport-failure.js';
import type { LanguageSession } from './language-session.js';
import type { ProgramView } from './program-view.js';

function runOnce<T>(session: LanguageSession, use: (view: ProgramView) => T): T {
  return withSharedApi((api) => {
    const view = session.viewOn(api);
    return session.holding(() => use(view));
  });
}

export function request<T>(session: LanguageSession, use: (view: ProgramView) => T): T {
  try {
    return runOnce(session, use);
  } catch (error) {
    if (!(error instanceof TypeScriptProcessLost)) throw error;
    return runOnce(session, use);
  }
}
