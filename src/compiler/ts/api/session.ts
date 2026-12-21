import { API } from 'typescript/sync';

let shared: API | undefined;
let exitHookInstalled = false;

function installExitHook(): void {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  const host = globalThis as { process?: { once?: (event: 'exit', listener: () => void) => void } };
  host.process?.once?.('exit', closeSharedApi);
}

export function sharedApi(): API {
  if (shared === undefined) {
    shared = new API();
    installExitHook();
  }
  return shared;
}

export function closeSharedApi(): void {
  const closing = shared;
  shared = undefined;
  closing?.close();
}

export function sharedApiIsOpen(): boolean {
  return shared !== undefined;
}
