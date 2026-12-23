import type { ProgramFile } from './types.js';

export function hasImportCycle(files: readonly ProgramFile[]): boolean {
  const open = new Set<ProgramFile>();
  const closed = new Set<ProgramFile>();
  const reachesItself = (file: ProgramFile): boolean => {
    if (closed.has(file)) return false;
    if (open.has(file)) return true;
    open.add(file);
    if (file.imports.some(reachesItself)) return true;
    open.delete(file);
    closed.add(file);
    return false;
  };
  return files.some(reachesItself);
}
