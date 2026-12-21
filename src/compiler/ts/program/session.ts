import { API } from 'typescript/sync';

let open: API | undefined;

export function sharedApi(): API {
  if (open === undefined) {
    open = new API();
    closeOnExit();
  }
  return open;
}

export function closeSharedApi(): void {
  const closing = open;
  open = undefined;
  closing?.close();
}

function closeOnExit(): void {
  const host = globalThis as { process?: { once?(event: 'exit', listener: () => void): void } };
  host.process?.once?.('exit', closeSharedApi);
}
