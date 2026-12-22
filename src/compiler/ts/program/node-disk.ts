import type { FileSystemCallbacks } from 'typescript/fs';
import type { CompilerHost } from './compiler-host.js';
import {
  caseSensitiveFileNames,
  diskFileSystem,
  type DiskFs,
  type NodeUtil,
} from './disk-file-system.js';

export interface DiskAccess {
  readonly callbacks: FileSystemCallbacks;
  readonly useCaseSensitiveFileNames: boolean;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

interface NodeProcessInfo {
  readonly platform: string;
}

const here = (): string => (import.meta as unknown as { readonly url: string }).url;

const opened = new WeakMap<CompilerHost, DiskAccess | undefined>();

function openDisk(host: CompilerHost): DiskAccess | undefined {
  if (host.cwd === undefined) return undefined;
  const fs = host.nodeModule<DiskFs>('node:fs');
  const url = host.nodeModule<NodeUrl>('node:url');
  const process = host.nodeModule<NodeProcessInfo>('node:process');
  const util = host.nodeModule<NodeUtil>('node:util');
  if (fs === undefined || url === undefined || process === undefined || util === undefined)
    return undefined;
  return {
    callbacks: diskFileSystem(fs, util.TextDecoder),
    useCaseSensitiveFileNames: caseSensitiveFileNames(
      fs,
      process.platform,
      url.fileURLToPath(here()),
    ),
  };
}

export function diskAccessOf(host: CompilerHost): DiskAccess | undefined {
  if (!opened.has(host)) opened.set(host, openDisk(host));
  return opened.get(host);
}
