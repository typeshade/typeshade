const TRANSPORT_ERROR_CODES: ReadonlySet<string> = new Set(['EPIPE', 'EBADF', 'ECONNRESET']);
const CHILD_ENDED_PREFIX = 'Unexpected EOF while reading from child process';
const CHANNEL_CLOSED = 'SyncRpcChannel is closed';

export class TypeScriptProcessLost extends Error {
  override readonly name = 'TypeScriptProcessLost';

  constructor(cause: unknown) {
    super('The TypeScript process was lost.', { cause });
  }
}

export function isTransportFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('code' in error && typeof error.code === 'string' && TRANSPORT_ERROR_CODES.has(error.code)) {
    return true;
  }
  return error.message.startsWith(CHILD_ENDED_PREFIX) || error.message === CHANNEL_CLOSED;
}
