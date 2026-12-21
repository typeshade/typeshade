const TRANSPORT_ERROR_CODES: ReadonlySet<string> = new Set(['EPIPE', 'EBADF', 'ECONNRESET']);
const CHILD_ENDED_PREFIX = 'Unexpected EOF while reading from child process';
const CHANNEL_CLOSED = 'SyncRpcChannel is closed';
const CALLBACK_FAILED = /^Error calling callback |^no callback named /;
const WASM_TRANSPORT_LOST =
  /^The TypeScript WASM transport is closed$|^The TypeScript WASM server stopped$|^TypeScript WASM transport failed: |^Failed to (create|start) TypeScript WASM session: /;
const WASM_CALLBACK_FAILED =
  /No callback is registered for |^TypeScript WASM request ".*" is waiting for an asynchronous callback$/;

export class TypeScriptProcessLost extends Error {
  override readonly name = 'TypeScriptProcessLost';

  constructor(cause: unknown) {
    super('The TypeScript process was lost.', { cause });
  }
}

// Why: a pipe error that a host raises inside a callback (a write to a closed stdout) carries the same code; only a write of the API's own channel proves the child is gone.
function failedOnChannel(error: Error): boolean {
  return error.stack?.includes('SyncRpcChannel') === true;
}

export function isTransportFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message.startsWith(CHILD_ENDED_PREFIX) || error.message === CHANNEL_CLOSED) return true;
  if (WASM_TRANSPORT_LOST.test(error.message)) return true;
  return (
    'code' in error &&
    typeof error.code === 'string' &&
    TRANSPORT_ERROR_CODES.has(error.code) &&
    failedOnChannel(error)
  );
}

export function isCallbackFailure(error: unknown): boolean {
  return (
    error instanceof Error &&
    (CALLBACK_FAILED.test(error.message) || WASM_CALLBACK_FAILED.test(error.message))
  );
}
