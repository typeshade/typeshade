import type { FileSystemCallbacks } from 'typescript/fs';
import { API } from 'typescript/sync';

export function withFileSystemApi<T>(
  cwd: string,
  fs: FileSystemCallbacks,
  use: (api: API) => T,
): T {
  const api = new API({ cwd, fs });
  try {
    return use(api);
  } finally {
    api.close();
  }
}
